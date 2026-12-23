import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import HavokPhysics from '@babylonjs/havok';

// PlayCanvas (rendering) + Havok low-level API (physics).
// A glTF Duck is dropped onto a floor. Its collider is the reference's 1.5 x 1.5 x 1.0 box around
// the centre of the model's bounding box.

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const DUCK_URL = 'https://rawcdn.githack.com/cx20/gltf-test/5465cc37/sampleModels/Duck/glTF/Duck.gltf';
const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

let HK, worldId, app, camera;
let showWireframe = true;
const physicsObjects = [];    // {entity, bodyId, hw:[x,y,z], spawn:[x,y,z]}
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

function drawDebug() {
    for (const s of staticDebugShapes) {
        const mat = new pc.Mat4().setTRS(new pc.Vec3(...s.pos), new pc.Quat(), pc.Vec3.ONE);
        _drawWireBox(app, new pc.Vec3(-s.hw[0], -s.hw[1], -s.hw[2]), new pc.Vec3(s.hw[0], s.hw[1], s.hw[2]), _DBG_COLOR_STATIC, mat);
    }
    for (const obj of physicsObjects) {
        const mat = new pc.Mat4().setTRS(obj.entity.getPosition(), obj.entity.getRotation(), pc.Vec3.ONE);
        _drawWireBox(app, new pc.Vec3(-obj.hw[0], -obj.hw[1], -obj.hw[2]), new pc.Vec3(obj.hw[0], obj.hw[1], obj.hw[2]), _DBG_COLOR_DYNAMIC, mat);
    }
}

function createBoxBody(x, y, z, hw, hh, hd, isDynamic) {
    // HP_Shape_CreateBox takes full side lengths, so pass 2x the half-extents.
    const shapeId = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [hw * 2, hh * 2, hd * 2])[1];
    const bodyId  = HK.HP_Body_Create()[1];
    HK.HP_Body_SetShape(bodyId, shapeId);
    HK.HP_Body_SetPosition(bodyId, [x, y, z]);
    HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
    if (isDynamic) {
        HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
        HK.HP_Shape_SetDensity(shapeId, 1 / (hw * 2 * hh * 2 * hd * 2)); // mass 1, as in the reference
        HK.HP_Body_SetMassProperties(bodyId, HK.HP_Shape_BuildMassProperties(shapeId)[1]);
    } else {
        HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
    }
    HK.HP_World_AddBody(worldId, bodyId, false);
    return bodyId;
}

function initPhysics() {
    worldId = HK.HP_World_Create()[1];
    HK.HP_World_SetGravity(worldId, [0, -9.81, 0]);
    HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP);

    const floorMat = new pc.StandardMaterial();
    floorMat.diffuse = new pc.Color(1, 1, 1); // the reference ground is white, see the lights
    floorMat.update();

    // Floor (static)
    createBoxBody(0, -0.1, 0, 10, 0.1, 10, false);
    const floor = new pc.Entity();
    floor.addComponent('model', { type: 'box', material: floorMat });
    floor.setLocalScale(20, 0.2, 20);
    floor.setPosition(0, -0.1, 0);
    app.root.addChild(floor);
    staticDebugShapes.push({ pos: [0, -0.1, 0], hw: [10, 0.1, 10] });

    // Duck (dynamic) — the reference's 1.5 x 1.5 x 1.0 box collider.
    const filename = DUCK_URL.split('/').pop();
    app.assets.loadFromUrlAndFilename(DUCK_URL, filename, 'container', (err, asset) => {
        if (err) { console.error(err); return; }
        const resource = asset.resource;

        const container = new pc.Entity('duckBody');

        const duckModel = new pc.Entity('duckModel');
        duckModel.addComponent('model', { type: 'asset', asset: resource.model });

        const aabb = duckModel.model.meshInstances[0].aabb;
        const center = aabb.center;
        const half = new pc.Vec3(0.75, 0.75, 0.5);
        // Offset the model so its bounding-box centre sits on the body origin.
        duckModel.setLocalPosition(-center.x, -center.y, -center.z);
        container.addChild(duckModel);

        app.root.addChild(container);

        const spawn = [0, 10, 0];
        const bodyId = createBoxBody(spawn[0], spawn[1], spawn[2], half.x, half.y, half.z, true);
        // Start with a slight tilt (euler 8, 0, 10 deg) and a spin, as in the reference.
        HK.HP_Body_SetOrientation(bodyId, [0.0695, -0.0061, 0.0869, 0.9938]);
        HK.HP_Body_SetAngularVelocity(bodyId, [0, 0, 4.5]);
        physicsObjects.push({ entity: container, bodyId, hw: [half.x, half.y, half.z], spawn });
    });
}

function updatePhysics() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);
    for (const obj of physicsObjects) {
        const [, pos] = HK.HP_Body_GetPosition(obj.bodyId);
        const [, ori] = HK.HP_Body_GetOrientation(obj.bodyId);
        obj.entity.setPosition(pos[0], pos[1], pos[2]);
        obj.entity.setRotation(new pc.Quat(ori[0], ori[1], ori[2], ori[3]));

        if (pos[1] < -10) {
            HK.HP_Body_SetPosition(obj.bodyId, obj.spawn);
            HK.HP_Body_SetOrientation(obj.bodyId, IDENTITY_QUATERNION);
            HK.HP_Body_SetLinearVelocity(obj.bodyId, [0, 0, 0]);
            HK.HP_Body_SetAngularVelocity(obj.bodyId, [0, 0, 0]);
        }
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

    // Lights: the reference has one hemispheric light from straight above (intensity 0.7, black ground
    // colour) on white materials, i.e. 0.7 on a face turned up and 0.35 on a vertical one. PlayCanvas
    // has no hemispheric light: an ambient term and a directional light pointing straight down stand
    // in for it. PlayCanvas adds them up in linear space after converting each from gamma space, so
    // the directional light is 0.626 = (0.7^2.2 - 0.35^2.2)^(1 / 2.2): the ground shows the reference's 180.
    app.scene.ambientLight = new pc.Color(0.35, 0.35, 0.35);

    const light = new pc.Entity('light');
    light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), intensity: 0.626 });
    light.setLocalEulerAngles(0, 0, 0); // shines along -Y
    app.root.addChild(light);

    camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.2, 0.2, 0.3), fov: 45.84, farClip: 100 });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Reference view: radius 18 around (0, 5, 0), 60 deg from the vertical.
    cc.reset(new pc.Vec3(0, 5, 0), new pc.Vec3(0, 14, 15.59));

    initPhysics();
    setInterval(updatePhysics, 1000 / 60);

    app.on('update', () => { if (showWireframe) drawDebug(); });
}

window.addEventListener('keydown', (event) => {
    const isW = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isW || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});

main().catch(console.error);
