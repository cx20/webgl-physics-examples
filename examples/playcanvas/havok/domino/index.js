import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import HavokPhysics from '@babylonjs/havok';

// ‥‥‥‥‥‥‥‥‥‥‥‥‥□□□
// ‥‥‥‥‥‥〓〓〓〓〓‥‥□□□
// ‥‥‥‥‥〓〓〓〓〓〓〓〓〓□□
// ‥‥‥‥‥■■■□□■□‥■■■
// ‥‥‥‥■□■□□□■□□■■■
// ‥‥‥‥■□■■□□□■□□□■
// ‥‥‥‥■■□□□□■■■■■‥
// ‥‥‥‥‥‥□□□□□□□■‥‥
// ‥‥■■■■■〓■■■〓■‥‥‥
// ‥■■■■■■■〓■■■〓‥‥■
// □□■■■■■■〓〓〓〓〓‥‥■
// □□□‥〓〓■〓〓□〓〓□〓■■
// ‥□‥■〓〓〓〓〓〓〓〓〓〓■■
// ‥‥■■■〓〓〓〓〓〓〓〓〓■■
// ‥■■■〓〓〓〓〓〓〓‥‥‥‥‥
// ‥■‥‥〓〓〓〓‥‥‥‥‥‥‥‥
const dataSet = [
    "無","無","無","無","無","無","無","無","無","無","無","無","無","肌","肌","肌",
    "無","無","無","無","無","無","赤","赤","赤","赤","赤","無","無","肌","肌","肌",
    "無","無","無","無","無","赤","赤","赤","赤","赤","赤","赤","赤","赤","肌","肌",
    "無","無","無","無","無","茶","茶","茶","肌","肌","茶","肌","無","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","肌","肌","肌","茶","肌","肌","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","茶","肌","肌","肌","茶","肌","肌","肌","赤",
    "無","無","無","無","茶","茶","肌","肌","肌","肌","茶","茶","茶","茶","赤","無",
    "無","無","無","無","無","無","肌","肌","肌","肌","肌","肌","肌","赤","無","無",
    "無","無","赤","赤","赤","赤","赤","青","赤","赤","赤","青","赤","無","無","無",
    "無","赤","赤","赤","赤","赤","赤","赤","青","赤","赤","赤","青","無","無","茶",
    "肌","肌","赤","赤","赤","赤","赤","赤","青","青","青","青","青","無","無","茶",
    "肌","肌","肌","無","青","青","赤","青","青","黄","青","青","黄","青","茶","茶",
    "無","肌","無","茶","青","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","無","茶","茶","茶","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","茶","茶","茶","青","青","青","青","青","青","青","無","無","無","無","無",
    "無","茶","無","無","青","青","青","青","無","無","無","無","無","無","無","無"
];

const colorHash = {
    "無": [0xDC/0xFF, 0xAA/0xFF, 0x6B/0xFF],
    "白": [1, 1, 1],        "肌": [1, 0.8, 0.8],
    "茶": [0.5, 0, 0],      "赤": [1, 0, 0],
    "黄": [1, 1, 0],        "緑": [0, 1, 0],
    "水": [0, 1, 1],        "青": [0, 0, 1],
    "紫": [0.5, 0, 0.5]
};

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const BASE_URL = 'https://cx20.github.io/webgl-physics-examples/assets/textures/';
const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

let HK, worldId, app, camera;
let showWireframe = true;
const physicsObjects = [];    // {entity, bodyId, type, hw or radius}
const staticDebugShapes = []; // {pos, hw}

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
        if (obj.type === 'box') {
            const mat = new pc.Mat4().setTRS(obj.entity.getPosition(), obj.entity.getRotation(), pc.Vec3.ONE);
            _drawWireBox(app, new pc.Vec3(-obj.hw[0], -obj.hw[1], -obj.hw[2]), new pc.Vec3(obj.hw[0], obj.hw[1], obj.hw[2]), _DBG_COLOR_DYNAMIC, mat);
        } else {
            _drawWireSphere(obj.entity.getPosition(), obj.radius, _DBG_COLOR_DYNAMIC);
        }
    }
}

function getTexture(file, w, h) {
    const tex = new pc.Texture(app.graphicsDevice, { width: w, height: h });
    const img = new Image();
    img.onload = () => {
        tex.minFilter = pc.FILTER_LINEAR; tex.magFilter = pc.FILTER_LINEAR;
        tex.addressU = pc.ADDRESS_CLAMP_TO_EDGE; tex.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
        tex.setSource(img);
    };
    img.crossOrigin = 'anonymous';
    img.src = BASE_URL + file;
    return tex;
}

function createColorMaterial(r, g, b) {
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(r, g, b);
    mat.update();
    return mat;
}

function createTextureMaterial(tex) {
    const mat = new pc.StandardMaterial();
    mat.diffuseMap = tex;
    mat.update();
    return mat;
}

function initPhysics() {
    worldId = HK.HP_World_Create()[1];
    HK.HP_World_SetGravity(worldId, [0, -9.81, 0]);
    HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP);

    const grassTex = getTexture('grass.jpg', 512, 512);
    const ballTex  = getTexture('football.png', 1024, 512);

    // Ground (static)
    const BOX_SIZE = 2;
    // HP_Shape_CreateBox takes full side lengths, so pass 2x the half-extents.
    const groundId = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [100 * 2, 0.2 * 2, 100 * 2])[1];
    const groundBodyId = HK.HP_Body_Create()[1];
    HK.HP_Body_SetShape(groundBodyId, groundId);
    HK.HP_Body_SetMotionType(groundBodyId, HK.MotionType.STATIC);
    HK.HP_Body_SetPosition(groundBodyId, [0, 0, 0]);
    HK.HP_Body_SetOrientation(groundBodyId, IDENTITY_QUATERNION);
    HK.HP_World_AddBody(worldId, groundBodyId, false);

    const groundEntity = new pc.Entity();
    groundEntity.addComponent('model', { type: 'box', material: createTextureMaterial(grassTex) });
    groundEntity.setLocalScale(200, 0.4, 200);
    groundEntity.setPosition(0, 0, 0);
    app.root.addChild(groundEntity);
    staticDebugShapes.push({ pos: [0, 0, 0], hw: [100, 0.2, 100] });

    // Domino shape (shared)
    // Half-extents; full size = 2x. Depth is kept under the z spacing (BOX_SIZE*1.2)
    // so neighbouring dominoes don't overlap and explode at spawn.
    const DOMINO_W = BOX_SIZE * 0.075, DOMINO_H = BOX_SIZE * 0.75, DOMINO_D = BOX_SIZE * 0.5;
    // HP_Shape_CreateBox takes full side lengths, so pass 2x the half-extents.
    const dominoShapeId  = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [DOMINO_W * 2, DOMINO_H * 2, DOMINO_D * 2])[1];
    const dominoMassProps = HK.HP_Shape_BuildMassProperties(dominoShapeId)[1];

    // Ball shape (shared)
    const ballRadius = BOX_SIZE / 2;
    const ballShapeId  = HK.HP_Shape_CreateSphere([0, 0, 0], ballRadius)[1];
    const ballMassProps = HK.HP_Shape_BuildMassProperties(ballShapeId)[1];

    // 16x16 dominos
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const x1 = -8 * BOX_SIZE + x * BOX_SIZE;
            const y1 = DOMINO_H;
            const z1 = -8 * BOX_SIZE + y * BOX_SIZE * 1.2;
            const [r, g, b] = colorHash[dataSet[y * 16 + x]];

            const bodyId = HK.HP_Body_Create()[1];
            HK.HP_Body_SetShape(bodyId, dominoShapeId);
            HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
            HK.HP_Body_SetMassProperties(bodyId, dominoMassProps);
            HK.HP_Body_SetPosition(bodyId, [x1, y1, z1]);
            HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
            HK.HP_World_AddBody(worldId, bodyId, false);

            const entity = new pc.Entity();
            entity.addComponent('model', { type: 'box', material: createColorMaterial(r, g, b) });
            entity.setLocalScale(DOMINO_W * 2, DOMINO_H * 2, DOMINO_D * 2);
            app.root.addChild(entity);
            physicsObjects.push({ entity, bodyId, type: 'box', hw: [DOMINO_W, DOMINO_H, DOMINO_D] });
        }
    }

    // 16 balls
    const ballMat = createTextureMaterial(ballTex);
    for (let y = 0; y < 16; y++) {
        const x1 = -8 * BOX_SIZE - 0.5;
        const y1 = 8;
        const z1 = -8 * BOX_SIZE + (15 - y) * BOX_SIZE * 1.2;

        const bodyId = HK.HP_Body_Create()[1];
        HK.HP_Body_SetShape(bodyId, ballShapeId);
        HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
        HK.HP_Body_SetMassProperties(bodyId, ballMassProps);
        HK.HP_Body_SetPosition(bodyId, [x1, y1, z1]);
        HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
        HK.HP_World_AddBody(worldId, bodyId, false);

        const entity = new pc.Entity();
        entity.addComponent('model', { type: 'sphere', material: ballMat });
        entity.setLocalScale(ballRadius * 2, ballRadius * 2, ballRadius * 2);
        app.root.addChild(entity);
        physicsObjects.push({ entity, bodyId, type: 'sphere', radius: ballRadius });
    }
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
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', () => app.resizeCanvas(canvas.width, canvas.height));

    app.scene.ambientLight = new pc.Color(0.2, 0.2, 0.2);

    const light = new pc.Entity('light');
    light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), castShadows: true, shadowResolution: 2048 });
    light.setLocalEulerAngles(45, 45, 45);
    app.root.addChild(light);

    camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.2, 0.2, 0.3), fov: 45.84, farClip: 300 });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    cc.reset(new pc.Vec3(-2.7, 2.4, 0), new pc.Vec3(-2.7, 15.7, 40));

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
