import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import HavokPhysics from '@babylonjs/havok';

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const BASE_URL = 'https://cx20.github.io/webgl-physics-examples/assets/textures/';
const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

let HK, worldId, app, camera;
let showWireframe = true;

const physicsObjects = [];   // {entity, bodyId, hw: [x,y,z]}
const staticDebugShapes = []; // {pos: [x,y,z], hw: [x,y,z]}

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

function getTexture(file, w, h) {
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
    img.src = BASE_URL + file;
    return tex;
}

function createBoxBody(x, y, z, hw, hh, hd, isDynamic, friction, restitution, rotation) {
    // HP_Shape_CreateBox takes full side lengths, so pass 2x the half-extents.
    const shapeId = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [hw * 2, hh * 2, hd * 2])[1];
    // Combine modes of Babylon's HavokPlugin.
    HK.HP_Shape_SetMaterial(shapeId, [friction, friction, restitution, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
    const bodyId  = HK.HP_Body_Create()[1];
    HK.HP_Body_SetShape(bodyId, shapeId);
    HK.HP_Body_SetPosition(bodyId, [x, y, z]);
    HK.HP_Body_SetOrientation(bodyId, rotation);
    if (isDynamic) {
        HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
        HK.HP_Shape_SetDensity(shapeId, 1 / (hw * 2 * hh * 2 * hd * 2)); // mass 1
        HK.HP_Body_SetMassProperties(bodyId, HK.HP_Shape_BuildMassProperties(shapeId)[1]);
    } else {
        HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
    }
    HK.HP_World_AddBody(worldId, bodyId, false);
    return bodyId;
}

// The ground shows the frog as in the Babylon.js reference: head to the left, seen from the
// camera. PlayCanvas' box maps the picture upright on the top face (top edge away from the camera),
// so the ground gets a box mesh of its own with the UVs of the top face (normal +y) turned a
// quarter turn.
function createFrogGroundMesh(device) {
    const geometry = new pc.BoxGeometry();
    const normals = geometry.normals;
    const uvs = geometry.uvs;
    for (let i = 0; i < normals.length / 3; i++) {
        if (normals[i * 3 + 1] < 0.5) continue;
        const u = uvs[i * 2];
        uvs[i * 2] = 1 - uvs[i * 2 + 1];
        uvs[i * 2 + 1] = u;
    }
    return pc.Mesh.fromGeometry(device, geometry);
}

function createBoxEntity(x, y, z, w, h, d, material, mesh) {
    const entity = new pc.Entity();
    if (mesh) {
        entity.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, material)] });
    } else {
        entity.addComponent('model', { type: 'box', material });
    }
    entity.setLocalScale(w, h, d);
    entity.setPosition(x, y, z);
    app.root.addChild(entity);
    return entity;
}

function initPhysics() {
    worldId = HK.HP_World_Create()[1];
    HK.HP_World_SetGravity(worldId, [0, -9.81, 0]);
    HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP);

    const frogMat = new pc.StandardMaterial();
    frogMat.diffuseMap = getTexture('frog.jpg', 256, 256);
    frogMat.update();

    // Floor (static): the reference's 20 x 0.1 x 20 slab centred at y = -2.
    createBoxBody(0, -2, 0, 10, 0.05, 10, false, 0.1, 0.1, IDENTITY_QUATERNION);
    createBoxEntity(0, -2, 0, 20, 0.1, 20, frogMat, createFrogGroundMesh(app.graphicsDevice));
    staticDebugShapes.push({ pos: [0, -2, 0], hw: [10, 0.05, 10] });

    // Cube (dynamic)
    // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
    // this right-handed frame, the angle about x is negative.
    const cubeTilt = [-0.0868241, 0.0075961, 0.0868241, 0.9924039];
    const bodyId = createBoxBody(0, 10, 0, 2.5, 2.5, 2.5, true, 0.2, 0.5, cubeTilt);
    const entity = createBoxEntity(0, 10, 0, 5, 5, 5, frogMat);
    physicsObjects.push({ entity, bodyId, hw: [2.5, 2.5, 2.5] });
}

function updatePhysics() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);
    for (const obj of physicsObjects) {
        const [, pos] = HK.HP_Body_GetPosition(obj.bodyId);
        const [, ori] = HK.HP_Body_GetOrientation(obj.bodyId);
        obj.entity.setPosition(pos[0], pos[1], pos[2]);
        obj.entity.setRotation(new pc.Quat(ori[0], ori[1], ori[2], ori[3]));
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
    camera.addComponent('camera', { clearColor: new pc.Color(1, 1, 1), fov: 45.84, farClip: 1000 });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Fixed reference view: eye (0, 2, 20) looking at the origin.
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 2, 20));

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
