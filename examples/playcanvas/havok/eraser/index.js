import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import HavokPhysics from '@babylonjs/havok';

// PlayCanvas (rendering) + Havok low-level API (physics).
// Textured erasers rain into a walled basket. The visual is a custom box mesh (same
// vertex/UV layout as the three.js / ammo.js versions so eraser.png maps the same way)
// and the collider is a box matching the eraser's extents.

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const SCALE = 2;
const MAX_ERASERS = 200;
const ERASER_TEX = 'https://cx20.github.io/webgl-physics-examples/assets/textures/eraser_001/eraser.png';
const GRASS_TEX  = 'https://cx20.github.io/webgl-physics-examples/assets/textures/grass.jpg';

// Eraser box mesh (half-extents of the base mesh, before SCALE).
const MESH_W = 1.0, MESH_H = 0.2, MESH_D = 0.5;
const positions = [
    -MESH_W, -MESH_H,  MESH_D,   MESH_W, -MESH_H,  MESH_D,   MESH_W,  MESH_H,  MESH_D,  -MESH_W,  MESH_H,  MESH_D,
    -MESH_W, -MESH_H, -MESH_D,   MESH_W, -MESH_H, -MESH_D,   MESH_W,  MESH_H, -MESH_D,  -MESH_W,  MESH_H, -MESH_D,
     MESH_W,  MESH_H,  MESH_D,  -MESH_W,  MESH_H,  MESH_D,  -MESH_W,  MESH_H, -MESH_D,   MESH_W,  MESH_H, -MESH_D,
    -MESH_W, -MESH_H,  MESH_D,   MESH_W, -MESH_H,  MESH_D,   MESH_W, -MESH_H, -MESH_D,  -MESH_W, -MESH_H, -MESH_D,
     MESH_W, -MESH_H,  MESH_D,   MESH_W,  MESH_H,  MESH_D,   MESH_W,  MESH_H, -MESH_D,   MESH_W, -MESH_H, -MESH_D,
    -MESH_W, -MESH_H,  MESH_D,  -MESH_W,  MESH_H,  MESH_D,  -MESH_W,  MESH_H, -MESH_D,  -MESH_W, -MESH_H, -MESH_D
];
const normals = [
     0, -1,  0,  0, -1,  0,  0, -1,  0,  0, -1,  0,
     0,  1,  0,  0,  1,  0,  0,  1,  0,  0,  1,  0,
     0,  0, -1,  0,  0, -1,  0,  0, -1,  0,  0, -1,
     0,  0,  1,  0,  0,  1,  0,  0,  1,  0,  0,  1,
    -1,  0,  0, -1,  0,  0, -1,  0,  0, -1,  0,  0,
     1,  0,  0,  1,  0,  0,  1,  0,  0,  1,  0,  0
];
const uvs = [
    0.5,  1.0,  0.75, 1.0,  0.75, 0.5,  0.5,  0.5,
    0.25, 1.0,  0.5,  1.0,  0.5,  0.5,  0.25, 0.5,
    0.75, 0.5,  0.5,  0.5,  0.5,  0.0,  0.75, 0.0,
    0.0,  1.0,  0.25, 1.0,  0.25, 0.5,  0.0,  0.5,
    0.0,  0.5,  0.0,  0.0,  0.25, 0.0,  0.25, 0.5,
    0.5,  0.5,  0.5,  0.0,  0.25, 0.0,  0.25, 0.5
];
const indices = [
     0,  2,  1,  0,  3,  2,
     4,  5,  6,  4,  6,  7,
     8,  9, 10,  8, 10, 11,
    12, 15, 14, 12, 14, 13,
    16, 17, 18, 16, 18, 19,
    20, 23, 22, 20, 22, 21
];

// Collider half-extents = scaled mesh half-extents.
const HALF = [MESH_W * SCALE, MESH_H * SCALE, MESH_D * SCALE];

const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

let HK, worldId, app, camera;
let showWireframe = true;
let eraserShapeId = null, eraserMass = null, eraserMesh = null, eraserMat = null;
let spawnTimer = 0;
const erasers = [];           // {entity, bodyId}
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
    for (const e of erasers) {
        const mat = new pc.Mat4().setTRS(e.entity.getPosition(), e.entity.getRotation(), pc.Vec3.ONE);
        _drawWireBox(app, new pc.Vec3(-HALF[0], -HALF[1], -HALF[2]), new pc.Vec3(HALF[0], HALF[1], HALF[2]), _DBG_COLOR_DYNAMIC, mat);
    }
}

function getTexture(url, w, h) {
    const tex = new pc.Texture(app.graphicsDevice, { width: w, height: h });
    const img = new Image();
    img.onload = () => {
        tex.minFilter = pc.FILTER_LINEAR;
        tex.magFilter = pc.FILTER_LINEAR;
        tex.addressU = pc.ADDRESS_CLAMP_TO_EDGE;
        tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
        tex.setSource(img);
    };
    img.crossOrigin = 'anonymous';
    img.src = url;
    return tex;
}

function createStaticBox(x, y, z, hw, hh, hd) {
    // HP_Shape_CreateBox takes full side lengths, so pass 2x the half-extents.
    const shapeId = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [hw * 2, hh * 2, hd * 2])[1];
    const bodyId  = HK.HP_Body_Create()[1];
    HK.HP_Body_SetShape(bodyId, shapeId);
    HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
    HK.HP_Body_SetPosition(bodyId, [x, y, z]);
    HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
    HK.HP_World_AddBody(worldId, bodyId, false);
    staticDebugShapes.push({ pos: [x, y, z], hw: [hw, hh, hd] });
}

function randomRange(min, max) { return Math.random() * (max - min) + min; }

function randomQuaternion() {
    const q = new pc.Quat();
    q.setFromEulerAngles(randomRange(0, 360), randomRange(0, 360), randomRange(0, 360));
    return [q.x, q.y, q.z, q.w];
}

function spawnPosition() {
    return [randomRange(-6, 6), randomRange(14, 28), randomRange(-6, 6)];
}

function spawnEraser() {
    const spawnPos = spawnPosition();
    const bodyId = HK.HP_Body_Create()[1];
    HK.HP_Body_SetShape(bodyId, eraserShapeId);
    HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
    HK.HP_Body_SetMassProperties(bodyId, eraserMass);
    HK.HP_Body_SetPosition(bodyId, spawnPos);
    HK.HP_Body_SetOrientation(bodyId, randomQuaternion());
    HK.HP_World_AddBody(worldId, bodyId, false);

    const entity = new pc.Entity('eraser' + erasers.length);
    entity.addComponent('render', { meshInstances: [new pc.MeshInstance(eraserMesh, eraserMat)] });
    entity.setLocalScale(SCALE, SCALE, SCALE);
    entity.setPosition(spawnPos[0], spawnPos[1], spawnPos[2]);
    app.root.addChild(entity);

    erasers.push({ entity, bodyId });
}

function initPhysics() {
    worldId = HK.HP_World_Create()[1];
    HK.HP_World_SetGravity(worldId, [0, -9.81, 0]);
    HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP);

    const floorMat = new pc.StandardMaterial();
    floorMat.diffuseMap = getTexture(GRASS_TEX, 512, 512);
    floorMat.update();

    // Load the eraser texture via the asset system and re-update the material once it
    // arrives, so the diffuse map is reliably picked up by the mesh material's shader.
    eraserMat = new pc.StandardMaterial();
    eraserMat.cull = pc.CULLFACE_NONE;
    eraserMat.update();
    app.assets.loadFromUrl(ERASER_TEX, 'texture', (err, asset) => {
        if (err) { console.error('Failed to load eraser texture:', err); return; }
        eraserMat.diffuseMap = asset.resource;
        eraserMat.update();
    });

    // Small low floor (no walls), matching the other Havok eraser samples: a 20 x 0.1 x 20 slab
    // at y = -10 that the heap overflows.
    createStaticBox(0, -10, 0, 10, 0.05, 10);
    const floor = new pc.Entity();
    floor.addComponent('model', { type: 'box', material: floorMat });
    floor.setLocalScale(20, 0.1, 20);
    floor.setPosition(0, -10, 0);
    app.root.addChild(floor);

    // Shared eraser mesh + box collider (full side lengths = 2x half-extents).
    eraserMesh = new pc.Mesh(app.graphicsDevice);
    eraserMesh.setPositions(positions);
    eraserMesh.setNormals(normals);
    eraserMesh.setUvs(0, uvs);
    eraserMesh.setIndices(indices);
    eraserMesh.update();

    eraserShapeId = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [HALF[0] * 2, HALF[1] * 2, HALF[2] * 2])[1];
    eraserMass    = HK.HP_Shape_BuildMassProperties(eraserShapeId)[1];
}

function updatePhysics() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);
    for (const e of erasers) {
        const [, pos] = HK.HP_Body_GetPosition(e.bodyId);
        const [, ori] = HK.HP_Body_GetOrientation(e.bodyId);
        e.entity.setPosition(pos[0], pos[1], pos[2]);
        e.entity.setRotation(new pc.Quat(ori[0], ori[1], ori[2], ori[3]));

        if (pos[1] < -15) {
            HK.HP_Body_SetPosition(e.bodyId, spawnPosition());
            HK.HP_Body_SetOrientation(e.bodyId, randomQuaternion());
            HK.HP_Body_SetLinearVelocity(e.bodyId, [0, 0, 0]);
            HK.HP_Body_SetAngularVelocity(e.bodyId, [0, 0, 0]);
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

    app.scene.ambientLight = new pc.Color(0.2, 0.2, 0.2);

    const light = new pc.Entity('light');
    light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), castShadows: true, shadowResolution: 2048 });
    light.setLocalEulerAngles(45, 45, 45);
    app.root.addChild(light);

    camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.5, 0.5, 0.8), nearClip: 0.1, farClip: 1000, fov: 45 });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Head-on view matching the WebGL/WebGPU + Havok eraser samples (eye at (0,0,40), origin).
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 0, 40));

    initPhysics();
    setInterval(updatePhysics, 1000 / 60);

    app.on('update', (dt) => {
        // Drip new erasers in until the basket is full.
        spawnTimer += dt;
        if (spawnTimer > 0.05 && erasers.length < MAX_ERASERS) { spawnEraser(); spawnTimer = 0; }

        if (showWireframe) drawDebug();
    });
}

window.addEventListener('keydown', (event) => {
    const isW = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isW || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});

main().catch(console.error);
