import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import HavokPhysics from '@babylonjs/havok';

// PlayCanvas (rendering) + Havok low-level API (physics).
// The reference scene (babylonjs/havok/coins): gold / silver / copper coins start on the vertices
// of the Duck model, one per triangle (4212), and fall onto a 20 x 20 ground that they overflow.
// Each coin is drawn as a metallic cylinder (PBR metalness + a shared normal map for the minted
// relief) but collides as a sphere. A coin that falls far below the ground drops again over its
// centre.

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const HDR_URL = 'https://cx20.github.io/gltf-test/textures/hdr/papermill_playcanvas_texture-tool.hdr';
const NORMAL_URL = 'https://cx20.github.io/webgl-physics-examples/assets/textures/rockn.png';
const DUCK_GLTF_URL = 'https://cx20.github.io/gltf-test/sampleModels/Duck/glTF/Duck.gltf';

const PHYSICS_SCALE = 0.1;
const COIN_INTERVAL = 3;     // the first index of every Duck triangle
const GROUND_Y = -10;        // top of the ground
const RESET_Y = -50;

// sRGB base colours; with metalness=1 the base colour is the metal's tint. Sizes as in the reference.
const COIN_TYPES = [
    { name: 'gold',   color: [1.0, 0.765, 0.337],   diameter: 1.0, height: 0.10,  gloss: 0.80 },
    { name: 'silver', color: [0.973, 0.961, 0.918], diameter: 0.8, height: 0.075, gloss: 0.60 },
    { name: 'copper', color: [0.953, 0.635, 0.541], diameter: 0.6, height: 0.05,  gloss: 0.80 }
];

const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

let HK, worldId, app, camera;
let showWireframe = true;
const coins = [];             // {entity, bodyId, wire}
const staticDebugShapes = []; // {pos:[x,y,z], hw:[x,y,z]}

// Collider outlines are depth-tested, so a body hides the outlines behind it. They are drawn
// slightly outside the collider (_DBG_OUTSET) so the visible mesh does not swallow them.
const _DBG_OUTSET = 1.02;
const _DBG_BOX_EDGES = [0, 1, 1, 3, 3, 2, 2, 0, 4, 5, 5, 7, 7, 6, 6, 4, 0, 4, 1, 5, 2, 6, 3, 7];
// app.drawWireAlignedBox() is an empty stub in the release build of PlayCanvas, so the box is
// built from line segments.
function _drawWireBox(app, min, max, color, mat) {
    const corners = [];
    for (let i = 0; i < 8; i++) {
        const p = new pc.Vec3(
            (i & 1 ? max.x : min.x) * _DBG_OUTSET,
            (i & 2 ? max.y : min.y) * _DBG_OUTSET,
            (i & 4 ? max.z : min.z) * _DBG_OUTSET);
        corners.push(mat.transformPoint(p, p));
    }
    app.drawLines(_DBG_BOX_EDGES.map((i) => corners[i]), color, true);
}

// Collider outline of a coin: one shared line mesh (three rings of a unit sphere), drawn by a child
// entity of each coin. Building the rings with app.drawLines() would create about 400 000 points
// every frame for the 4212 coins.
function createWireSphereMesh(device) {
    const positions = [], segs = 16;
    for (let axis = 0; axis < 3; axis++) {
        for (let i = 0; i < segs; i++) {
            for (const k of [i, i + 1]) {
                const t = (k / segs) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
                if      (axis === 0) positions.push(0, c, s);
                else if (axis === 1) positions.push(c, 0, s);
                else                 positions.push(c, s, 0);
            }
        }
    }
    const mesh = new pc.Mesh(device);
    mesh.setPositions(positions);
    mesh.update(pc.PRIMITIVE_LINES);
    return mesh;
}

function createWireMaterial(color) {
    const m = new pc.StandardMaterial();
    m.useLighting = false;
    m.diffuse = new pc.Color(0, 0, 0);
    m.emissive = color;
    m.update();
    return m;
}

// The Duck model only supplies the start positions: a coin on the first vertex of every triangle,
// model positions x 0.1, as in the reference.
async function loadDuckCoinPositions() {
    const json = await (await fetch(DUCK_GLTF_URL)).json();
    const bin = await (await fetch(new URL(json.buffers[0].uri, DUCK_GLTF_URL))).arrayBuffer();
    const primitive = json.meshes[0].primitives[0];
    const read = (accessorIndex, TypedArray, components) => {
        const accessor = json.accessors[accessorIndex];
        const view = json.bufferViews[accessor.bufferView];
        const offset = (view.byteOffset || 0) + (accessor.byteOffset || 0);
        const count = accessor.count * components;
        return new TypedArray(bin.slice(offset, offset + count * TypedArray.BYTES_PER_ELEMENT));
    };
    const positions = read(primitive.attributes.POSITION, Float32Array, 3);
    const indexAccessor = json.accessors[primitive.indices];
    const indices = read(primitive.indices, indexAccessor.componentType === 5125 ? Uint32Array : Uint16Array, 1);
    const coinPositions = [];
    for (let i = 0; i < indices.length; i += COIN_INTERVAL) {
        const v = indices[i];
        coinPositions.push([
            positions[v * 3 + 0] * PHYSICS_SCALE,
            positions[v * 3 + 1] * PHYSICS_SCALE + GROUND_Y,
            positions[v * 3 + 2] * PHYSICS_SCALE
        ]);
    }
    return coinPositions;
}

// A coin that fell far below the ground drops again over its centre, as in the reference.
function getNextPosition() {
    return [
        randomRange(-25, 25) * PHYSICS_SCALE,
        (randomRange(0, 10) + 100) * PHYSICS_SCALE,
        randomRange(-25, 25) * PHYSICS_SCALE
    ];
}

function drawDebug() {
    for (const s of staticDebugShapes) {
        const mat = new pc.Mat4().setTRS(new pc.Vec3(...s.pos), new pc.Quat(), pc.Vec3.ONE);
        _drawWireBox(app, new pc.Vec3(-s.hw[0], -s.hw[1], -s.hw[2]), new pc.Vec3(s.hw[0], s.hw[1], s.hw[2]), _DBG_COLOR_STATIC, mat);
    }
}

function randomRange(min, max) { return Math.random() * (max - min) + min; }

function recycle(coin) {
    HK.HP_Body_SetPosition(coin.bodyId, getNextPosition());
    HK.HP_Body_SetOrientation(coin.bodyId, IDENTITY_QUATERNION);
    HK.HP_Body_SetLinearVelocity(coin.bodyId, [0, 0, 0]);
    HK.HP_Body_SetAngularVelocity(coin.bodyId, [0, 0, 0]);
}

function initPhysics(coinPositions) {
    worldId = HK.HP_World_Create()[1];
    HK.HP_World_SetGravity(worldId, [0, -9.81, 0]);
    HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP);

    // Open ground (no walls): a 20 x 1 x 20 slab with its top at y = -10. The reference's ground is a
    // white StandardMaterial under one hemispheric light (1, 1, 0): a flat 218 grey on screen.
    // Drawn unlit in that grey.
    const floorMat = new pc.StandardMaterial();
    floorMat.useLighting = false;
    floorMat.useSkybox = false;
    floorMat.diffuse = new pc.Color(0, 0, 0);
    floorMat.emissive = new pc.Color(218 / 255, 218 / 255, 218 / 255);
    floorMat.update();

    // Materials as in the reference (Babylon's HavokPlugin combines friction with MINIMUM and
    // restitution with MAXIMUM): a coin friction 0.4 / restitution 0.8 and mass 1, the ground
    // Babylon's default 0.2 / 0.2.
    // HP_Shape_CreateBox takes full side lengths.
    const floorShape = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [20, 1, 20])[1];
    HK.HP_Shape_SetMaterial(floorShape, [0.2, 0.2, 0.2, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
    const floorBody  = HK.HP_Body_Create()[1];
    HK.HP_Body_SetShape(floorBody, floorShape);
    HK.HP_Body_SetMotionType(floorBody, HK.MotionType.STATIC);
    HK.HP_Body_SetPosition(floorBody, [0, GROUND_Y - 0.5, 0]);
    HK.HP_Body_SetOrientation(floorBody, IDENTITY_QUATERNION);
    HK.HP_World_AddBody(worldId, floorBody, false);

    const floor = new pc.Entity();
    floor.addComponent('model', { type: 'box', material: floorMat });
    floor.setLocalScale(20, 1, 20);
    floor.setPosition(0, GROUND_Y - 0.5, 0);
    app.root.addChild(floor);
    staticDebugShapes.push({ pos: [0, GROUND_Y - 0.5, 0], hw: [10, 0.5, 10] });

    // Coin materials: PBR metalness + shared normal map (assigned once the texture arrives).
    const coinMaterials = COIN_TYPES.map((t) => {
        const m = new pc.StandardMaterial();
        m.useMetalness = true;
        m.metalness = 1.0;
        m.diffuse = new pc.Color(t.color[0], t.color[1], t.color[2]);
        m.gloss = t.gloss;
        m.update();
        return m;
    });

    app.assets.loadFromUrl(NORMAL_URL, 'texture', (err, asset) => {
        if (err) { console.error('Failed to load coin normal map:', err); return; }
        const tex = asset.resource;
        tex.addressU = pc.ADDRESS_REPEAT;
        tex.addressV = pc.ADDRESS_REPEAT;
        for (const m of coinMaterials) { m.normalMap = tex; m.bumpiness = 0.6; m.update(); }
    });

    // One shared sphere collider + mass per coin type.
    const typeShapes = COIN_TYPES.map((t) => {
        const radius = t.diameter * 0.5;
        const shapeId = HK.HP_Shape_CreateSphere([0, 0, 0], radius)[1];
        HK.HP_Shape_SetMaterial(shapeId, [0.4, 0.4, 0.8, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
        HK.HP_Shape_SetDensity(shapeId, 1 / (4 / 3 * Math.PI * radius ** 3)); // every coin weighs 1
        return { radius, shapeId, mass: HK.HP_Shape_BuildMassProperties(shapeId)[1] };
    });

    const wireMesh = createWireSphereMesh(app.graphicsDevice);
    const wireMaterial = createWireMaterial(_DBG_COLOR_DYNAMIC);

    for (let i = 0; i < coinPositions.length; i++) {
        const ti = Math.floor(Math.random() * COIN_TYPES.length);
        const t = COIN_TYPES[ti];
        const ts = typeShapes[ti];

        const bodyId = HK.HP_Body_Create()[1];
        HK.HP_Body_SetShape(bodyId, ts.shapeId);
        HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
        HK.HP_Body_SetMassProperties(bodyId, ts.mass);
        HK.HP_Body_SetPosition(bodyId, coinPositions[i]);
        HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
        HK.HP_World_AddBody(worldId, bodyId, false);

        const entity = new pc.Entity('coin' + i);
        const visual = new pc.Entity('coinModel');
        visual.addComponent('model', { type: 'cylinder', material: coinMaterials[ti], castShadows: false });
        visual.setLocalScale(t.diameter, t.height, t.diameter);
        entity.addChild(visual);

        // 16-gon rings: the extra 1 % keeps their chords outside the round mesh.
        const wire = new pc.Entity('coinWire');
        wire.addComponent('render', { meshInstances: [new pc.MeshInstance(wireMesh, wireMaterial)], castShadows: false });
        wire.setLocalScale(ts.radius * _DBG_OUTSET * 1.01, ts.radius * _DBG_OUTSET * 1.01, ts.radius * _DBG_OUTSET * 1.01);
        wire.enabled = showWireframe;
        entity.addChild(wire);

        entity.setPosition(coinPositions[i][0], coinPositions[i][1], coinPositions[i][2]);
        app.root.addChild(entity);

        coins.push({ entity, bodyId, wire });
    }
}

const _tmpQuat = new pc.Quat();

function updatePhysics() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);
    for (const coin of coins) {
        const [, pos] = HK.HP_Body_GetPosition(coin.bodyId);
        const [, ori] = HK.HP_Body_GetOrientation(coin.bodyId);
        coin.entity.setPosition(pos[0], pos[1], pos[2]);
        coin.entity.setRotation(_tmpQuat.set(ori[0], ori[1], ori[2], ori[3]));

        if (pos[1] < RESET_Y) recycle(coin);
    }
}

async function main() {
    HK = await HavokPhysics();

    const canvas = document.getElementById('c');
    app = new pc.Application(canvas);
    app.start();
    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.graphicsDevice.maxPixelRatio = window.devicePixelRatio; // the default, 1, is blurry on a phone
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', () => app.resizeCanvas(canvas.width, canvas.height));

    app.scene.ambientLight = new pc.Color(0.5, 0.5, 0.5);
    app.scene.skyboxIntensity = 1.0;
    // Sharp panorama (mip 1 blurred it to a yellow haze), turned 180 deg so that it faces the
    // camera as in the reference (sunlit bushes on the left).
    app.scene.skyboxMip = 0;
    app.scene.skyboxRotation = new pc.Quat().setFromEulerAngles(0, 180, 0);

    // HDR environment so the metals have something to reflect.
    app.assets.loadFromUrl(HDR_URL, 'texture', (err, asset) => {
        if (err) { console.error('Failed to load HDR environment:', err); return; }
        const source = asset.resource;
        const skybox = pc.EnvLighting.generateSkyboxCubemap(source, 256);
        const envAtlas = pc.EnvLighting.generateAtlas(source);
        app.scene.setSkybox([skybox, envAtlas]);
        app.scene.envAtlas = envAtlas;
    });

    const light = new pc.Entity('light');
    light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), intensity: 1.2 });
    light.setLocalEulerAngles(50, 30, 0);
    app.root.addChild(light);

    camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.13, 0.14, 0.16), nearClip: 0.01, farClip: 1000, fov: 45.84 });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Reference view: Babylon.js ArcRotateCamera(alpha -30 deg, beta 76 deg, radius 24) about the origin,
    // then setTarget((0, -8, 0)), which keeps the eye where it is: (20.17, 5.81, 11.64) right-handed,
    // 27.07 from the target and 30.66 deg above it.
    cc.reset(new pc.Vec3(0, -8, 0), new pc.Vec3(20.17, 5.81, 11.64));

    initPhysics(await loadDuckCoinPositions());
    setInterval(updatePhysics, 1000 / 60);

    app.on('update', () => { if (showWireframe) drawDebug(); });
}

window.addEventListener('keydown', (event) => {
    const isW = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isW || event.repeat) return;
    showWireframe = !showWireframe;
    for (const coin of coins) coin.wire.enabled = showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});

main().catch(console.error);
