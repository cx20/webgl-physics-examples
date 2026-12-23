import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { loadWasmModuleAsync } from "https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js";

// PlayCanvas + ammo.js — Falling Coins.
//
// The reference scene (babylonjs/havok/coins): gold / silver / copper coins start on the vertices of
// the Duck model (every 12th triangle here, see COIN_INTERVAL) and fall onto a 20 x 20 ground that they overflow. Each
// coin is drawn as a metallic cylinder (PBR metalness + a shared normal map for the minted relief,
// reflecting the papermill HDR environment) but collides as a sphere. A coin that falls far below
// the ground drops again over its centre.

const HDR_URL = "https://cx20.github.io/gltf-test/textures/hdr/papermill_playcanvas_texture-tool.hdr";
const NORMAL_URL = "../../../../assets/textures/rockn.png";
const DUCK_GLTF_URL = "https://cx20.github.io/gltf-test/sampleModels/Duck/glTF/Duck.gltf";

const PHYSICS_SCALE = 0.1;
// The reference places a coin on the first index of every Duck triangle (interval 3, 4212 coins).
// The ammo.js build PlayCanvas ships has a fixed heap and aborts with OOM at roughly 400 bodies, so
// this cell takes every 12th triangle: 351 coins, spread over the same Duck shape.
const COIN_INTERVAL = 36;
const GROUND_Y = -10;           // top of the ground
const RESET_Y = -50;

// sRGB base colours from the three.js sample. With metalness=1 the base colour is the metal's tint;
// gloss = 1 - roughness. Sizes as in the reference.
const COIN_TYPES = [
    { name: "gold",   color: [1.0, 0.765, 0.337], diameter: 1.0, height: 0.10, gloss: 0.80 },
    { name: "silver", color: [0.973, 0.961, 0.918], diameter: 0.8, height: 0.075, gloss: 0.60 },
    { name: "copper", color: [0.953, 0.635, 0.541], diameter: 0.6, height: 0.05, gloss: 0.80 }
];

const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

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

function randomRange(min, max) {
    return Math.random() * (max - min) + min;
}

function drawFloorDebug(app, floor) {
    const h = floor.collision.halfExtents;
    const mat = new pc.Mat4().setTRS(floor.getPosition(), floor.getRotation(), pc.Vec3.ONE);
    _drawWireBox(app, new pc.Vec3(-h.x, -h.y, -h.z), new pc.Vec3(h.x, h.y, h.z), _DBG_COLOR_STATIC, mat);
}

const coinWires = [];   // the outline entity of every coin
let showWireframe = true;

// Registered at start-up rather than in init(), so a W press while Ammo is still loading is not lost.
window.addEventListener("keydown", function (event) {
    const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isWKey || event.repeat) return;
    showWireframe = !showWireframe;
    for (const wire of coinWires) wire.enabled = showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});

loadWasmModuleAsync(
    'Ammo',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.js',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.wasm',
    init
);

async function init() {
    const canvas = document.getElementById("c");
    const app = new pc.Application(canvas);
    app.start();

    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.graphicsDevice.maxPixelRatio = window.devicePixelRatio; // the default, 1, is blurry on a phone
    app.setCanvasResolution(pc.RESOLUTION_AUTO);

    window.addEventListener("resize", function () {
        app.resizeCanvas(canvas.width, canvas.height);
    });

    app.scene.ambientLight = new pc.Color(0.5, 0.5, 0.5);
    app.scene.skyboxIntensity = 1.0;
    // Sharp panorama (mip 1 blurred it to a yellow haze), turned 180 deg so that it faces the
    // camera as in the reference (sunlit bushes on the left).
    app.scene.skyboxMip = 0;
    app.scene.skyboxRotation = new pc.Quat().setFromEulerAngles(0, 180, 0);

    // HDR environment so the metals have something to reflect.
    app.assets.loadFromUrl(HDR_URL, "texture", function (err, asset) {
        if (err) {
            console.error("Failed to load HDR environment:", err);
            return;
        }
        const source = asset.resource;
        const skybox = pc.EnvLighting.generateSkyboxCubemap(source, 256);
        const envAtlas = pc.EnvLighting.generateAtlas(source);
        app.scene.setSkybox([skybox, envAtlas]);
        app.scene.envAtlas = envAtlas;
    });

    const light = new pc.Entity("light");
    light.addComponent("light", {
        type: "directional",
        color: new pc.Color(1, 1, 1),
        intensity: 1.2
    });
    light.setLocalEulerAngles(50, 30, 0);
    app.root.addChild(light);

    const camera = new pc.Entity("camera");
    camera.addComponent("camera", {
        clearColor: new pc.Color(0.13, 0.14, 0.16),
        nearClip: 0.01,
        farClip: 1000,
        fov: 45.84
    });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Reference view: Babylon.js ArcRotateCamera(alpha -30 deg, beta 76 deg, radius 24) about the origin,
    // then setTarget((0, -8, 0)), which keeps the eye where it is: (20.17, 5.81, 11.64) right-handed,
    // 27.07 from the target and 30.66 deg above it.
    cc.reset(new pc.Vec3(0, -8, 0), new pc.Vec3(20.17, 5.81, 11.64));

    // Coin materials: PBR metalness + shared normal map (assigned once the texture arrives).
    const coinMaterials = COIN_TYPES.map(function (t) {
        const m = new pc.StandardMaterial();
        m.useMetalness = true;
        m.metalness = 1.0;
        m.diffuse = new pc.Color(t.color[0], t.color[1], t.color[2]);
        m.gloss = t.gloss;
        m.update();
        return m;
    });

    app.assets.loadFromUrl(NORMAL_URL, "texture", function (err, asset) {
        if (err) {
            console.error("Failed to load coin normal map:", err);
            return;
        }
        const tex = asset.resource;
        tex.addressU = pc.ADDRESS_REPEAT;
        tex.addressV = pc.ADDRESS_REPEAT;
        for (const m of coinMaterials) {
            m.normalMap = tex;
            m.bumpiness = 0.6;
            m.update();
        }
    });

    // Open ground (no walls): a 20 x 1 x 20 slab with its top at y = -10. The reference's ground is a
    // white StandardMaterial under one hemispheric light (1, 1, 0): a flat 218 grey on screen.
    // Drawn unlit in that grey.
    const floorMat = new pc.StandardMaterial();
    floorMat.useLighting = false;
    floorMat.useSkybox = false;
    floorMat.diffuse = new pc.Color(0, 0, 0);
    floorMat.emissive = new pc.Color(218 / 255, 218 / 255, 218 / 255);
    floorMat.update();

    // Materials: the reference gives a coin friction 0.4 / restitution 0.8 (mass 1) and the ground
    // Babylon's default 0.2 / 0.2, with friction combined by minimum and restitution by maximum, so
    // a coin on the ground has 0.2 / 0.8. ammo.js multiplies the two bodies' values: a ground of
    // 0.5 / 1.0 gives the same pair.
    const floor = new pc.Entity("floor");
    floor.setLocalPosition(0, GROUND_Y - 0.5, 0);
    floor.addComponent("collision", { type: "box", halfExtents: [10, 0.5, 10] });
    floor.addComponent("rigidbody", { type: "static", friction: 0.5, restitution: 1.0 });
    const floorModel = new pc.Entity("floorModel");
    floorModel.setLocalScale(20, 1, 20);
    floorModel.addComponent("model", { type: "box", material: floorMat });
    floor.addChild(floorModel);
    app.root.addChild(floor);

    const coinPositions = await loadDuckCoinPositions();
    const wireMesh = createWireSphereMesh(app.graphicsDevice);
    const wireMaterial = createWireMaterial(_DBG_COLOR_DYNAMIC);

    function recycle(entity) {
        const p = getNextPosition();
        entity.setLocalPosition(p[0], p[1], p[2]);
        entity.setLocalEulerAngles(0, 0, 0);
        entity.rigidbody.linearVelocity = pc.Vec3.ZERO;
        entity.rigidbody.angularVelocity = pc.Vec3.ZERO;
        entity.rigidbody.syncEntityToBody();
    }

    // Build the coins: cylinder visual + sphere collider.
    const coins = [];
    for (let i = 0; i < coinPositions.length; i++) {
        const ti = Math.floor(Math.random() * COIN_TYPES.length);
        const t = COIN_TYPES[ti];
        const radius = t.diameter * 0.5;

        const body = new pc.Entity("coin" + i);
        body.addComponent("collision", { type: "sphere", radius: radius });
        body.addComponent("rigidbody", {
            type: "dynamic",
            mass: 1,
            friction: 0.4,
            restitution: 0.8
        });

        const visual = new pc.Entity("coinModel");
        visual.setLocalScale(t.diameter, t.height, t.diameter);
        visual.addComponent("model", { type: "cylinder", material: coinMaterials[ti], castShadows: false });
        body.addChild(visual);

        // 16-gon rings: the extra 1 % keeps their chords outside the round mesh.
        const wire = new pc.Entity("coinWire");
        wire.addComponent("render", { meshInstances: [new pc.MeshInstance(wireMesh, wireMaterial)], castShadows: false });
        wire.setLocalScale(radius * _DBG_OUTSET * 1.01, radius * _DBG_OUTSET * 1.01, radius * _DBG_OUTSET * 1.01);
        wire.enabled = showWireframe;
        body.addChild(wire);
        coinWires.push(wire);

        app.root.addChild(body);

        body.setLocalPosition(coinPositions[i][0], coinPositions[i][1], coinPositions[i][2]);
        body.rigidbody.syncEntityToBody();

        coins.push(body);
    }

    app.on("update", function (dt) {
        if (showWireframe) {
            drawFloorDebug(app, floor);
        }

        for (const coin of coins) {
            if (coin.getPosition().y < RESET_Y) {
                recycle(coin);
            }
        }
    });
}
