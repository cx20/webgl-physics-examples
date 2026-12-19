import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import HavokPhysics from '@babylonjs/havok';

const dataSet = [
    { file: 'Basketball.jpg',  scale: 2.0, restitution: 0.6 },
    { file: 'BeachBall.jpg',   scale: 1.8, restitution: 0.7 },
    { file: 'Football.jpg',    scale: 2.0, restitution: 0.55 },
    { file: 'Softball.jpg',    scale: 0.6, restitution: 0.4 },
    { file: 'TennisBall.jpg',  scale: 0.6, restitution: 0.75 },
];

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const BASE_URL = 'https://cx20.github.io/webgl-physics-examples/assets/textures/';
const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

let HK, worldId, app, camera;
let showWireframe = true;
const physicsObjects = [];
const staticDebugShapes = [];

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

function _drawWireSphere(pos, radius, color) {
    radius *= _DBG_OUTSET * 1.01;  // 16-gon rings: keeps their chords outside the round mesh
    const pts = [], segs = 16;
    for (let axis = 0; axis < 3; axis++) {
        let prev = null;
        for (let i = 0; i <= segs; i++) {
            const t = (i / segs) * Math.PI * 2, c = Math.cos(t) * radius, s = Math.sin(t) * radius;
            let cur;
            if      (axis === 0) cur = new pc.Vec3(pos.x,     pos.y + c, pos.z + s);
            else if (axis === 1) cur = new pc.Vec3(pos.x + c, pos.y,     pos.z + s);
            else                 cur = new pc.Vec3(pos.x + c, pos.y + s, pos.z    );
            if (prev) { pts.push(prev); pts.push(cur); }
            prev = cur;
        }
    }
    app.drawLines(pts, pts.map(() => color), true);
}

function drawDebug() {
    for (const s of staticDebugShapes) {
        const mat = new pc.Mat4().setTRS(new pc.Vec3(...s.pos), new pc.Quat(), pc.Vec3.ONE);
        _drawWireBox(app, new pc.Vec3(-s.hw[0], -s.hw[1], -s.hw[2]), new pc.Vec3(s.hw[0], s.hw[1], s.hw[2]), _DBG_COLOR_STATIC, mat);
    }
    for (const obj of physicsObjects) {
        _drawWireSphere(obj.entity.getPosition(), obj.radius, _DBG_COLOR_DYNAMIC);
    }
}

function createBallMaterial(file) {
    // Load via the asset system so the texture keeps its native (non-square,
    // equirectangular) size/aspect; pre-allocating a square texture and calling
    // setSource() rescaled these 2:1 ball maps to 1:1 and distorted the mapping.
    const m = new pc.StandardMaterial();
    m.update();
    app.assets.loadFromUrl(BASE_URL + file, 'texture', (err, asset) => {
        if (err) { console.error('Failed to load texture', file, err); return; }
        const tex = asset.resource;
        tex.addressU = pc.ADDRESS_CLAMP_TO_EDGE;
        tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
        m.diffuseMap = tex;
        m.update();
    });
    return m;
}

function createStaticBox(hw, pos) {
    // HP_Shape_CreateBox takes full side lengths, so pass 2x the half-extents.
    const shapeId = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [hw[0] * 2, hw[1] * 2, hw[2] * 2])[1];
    const bodyId  = HK.HP_Body_Create()[1];
    HK.HP_Body_SetShape(bodyId, shapeId);
    HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
    HK.HP_Body_SetPosition(bodyId, pos);
    HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
    HK.HP_World_AddBody(worldId, bodyId, false);
    staticDebugShapes.push({ pos, hw });
}

function initPhysics() {
    worldId = HK.HP_World_Create()[1];
    HK.HP_World_SetGravity(worldId, [0, -9.81, 0]);
    HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP);

    // Ground
    createStaticBox([20, 0.2, 20], [0, -1.5, 0]);

    // Walls — half-extents; they form the reference 5 x 5 x 5 open box at the centre.
    createStaticBox([2.5, 2.5, 0.25], [ 0, 1, -2.5]);
    createStaticBox([2.5, 2.5, 0.25], [ 0, 1,  2.5]);
    createStaticBox([0.25, 2.5, 2.5], [-2.5, 1, 0]);
    createStaticBox([0.25, 2.5, 2.5], [ 2.5, 1, 0]);

    const grassMat = createBallMaterial('grass.jpg');

    const transMat = new pc.StandardMaterial();
    transMat.diffuse = new pc.Color(0.5, 0.5, 0.5);
    transMat.opacity = 0.5;
    transMat.blendType = pc.BLEND_NORMAL;
    transMat.update();

    // Ground mesh
    const ge = new pc.Entity();
    ge.addComponent('model', { type: 'box', material: grassMat });
    ge.setLocalScale(40, 0.4, 40);
    ge.setPosition(0, -1.5, 0);
    app.root.addChild(ge);

    // Wall meshes
    const wallDefs = [
        { size: [5, 5, 0.5], pos: [0, 1, -2.5] }, { size: [5, 5, 0.5], pos: [0, 1, 2.5] },
        { size: [0.5, 5, 5], pos: [-2.5, 1, 0] }, { size: [0.5, 5, 5], pos: [2.5, 1, 0] }
    ];
    for (const w of wallDefs) {
        const we = new pc.Entity();
        we.addComponent('model', { type: 'box', material: transMat });
        we.setLocalScale(...w.size);
        we.setPosition(...w.pos);
        app.root.addChild(we);
    }

    // Create one material per ball type, loading each texture via the asset system.
    const materials = dataSet.map(d => createBallMaterial(d.file));

    for (let i = 0; i < 150; i++) {
        const x = -2.5 + Math.random() * 5;
        const y = 5 + Math.random() * 10 + i * 0.02;
        const z = -2.5 + Math.random() * 5;
        const idx = Math.floor(Math.random() * dataSet.length);
        const scale = dataSet[idx].scale * 0.75; // diameter (dataSet scales are 2x the reference ones)
        const radius = scale * 0.5;
        const restitution = dataSet[idx].restitution;

        const shapeId = HK.HP_Shape_CreateSphere([0, 0, 0], radius)[1];
        if (typeof HK.HP_Shape_SetMaterial === 'function') {
            HK.HP_Shape_SetMaterial(shapeId, [0.5, 0.5, restitution, HK.MaterialCombine.MAXIMUM, HK.MaterialCombine.MAXIMUM]);
        }
        const massProps = HK.HP_Shape_BuildMassProperties(shapeId)[1];
        const bodyId = HK.HP_Body_Create()[1];
        HK.HP_Body_SetShape(bodyId, shapeId);
        HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
        HK.HP_Body_SetMassProperties(bodyId, massProps);
        HK.HP_Body_SetPosition(bodyId, [x, y, z]);
        HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
        HK.HP_World_AddBody(worldId, bodyId, false);

        const entity = new pc.Entity();
        entity.addComponent('model', { type: 'sphere', material: materials[idx] });
        entity.setLocalScale(scale, scale, scale);
        app.root.addChild(entity);
        physicsObjects.push({ entity, bodyId, radius });
    }
}

function updatePhysics() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);
    for (const obj of physicsObjects) {
        const [, pos] = HK.HP_Body_GetPosition(obj.bodyId);
        const [, ori] = HK.HP_Body_GetOrientation(obj.bodyId);
        obj.entity.setPosition(pos[0], pos[1], pos[2]);
        obj.entity.setRotation(new pc.Quat(ori[0], ori[1], ori[2], ori[3]));

        if (pos[1] < -10) {
            const x = -2.5 + Math.random() * 5, y = 10 + Math.random() * 10, z = -2.5 + Math.random() * 5;
            HK.HP_Body_SetPosition(obj.bodyId, [x, y, z]);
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
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', () => app.resizeCanvas(canvas.width, canvas.height));

    app.scene.ambientLight = new pc.Color(0.24, 0.25, 0.26);

    const light = new pc.Entity('light');
    light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), castShadows: true, shadowResolution: 2048 });
    // A directional light's direction comes from its rotation, not its position;
    // setPosition() leaves it pointing the default way, so most balls only got the dim
    // ambient light and looked black. Orient it like the other examples instead.
    light.setLocalEulerAngles(45, 45, 45);
    app.root.addChild(light);

    camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.2, 0.2, 0.3), fov: 45.84, farClip: 300 });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 2, 30));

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
