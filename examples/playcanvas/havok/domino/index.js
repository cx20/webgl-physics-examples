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

function getTexture(file, w, h, address = pc.ADDRESS_CLAMP_TO_EDGE) {
    const tex = new pc.Texture(app.graphicsDevice, { width: w, height: h });
    const img = new Image();
    img.onload = () => {
        tex.minFilter = pc.FILTER_LINEAR; tex.magFilter = pc.FILTER_LINEAR;
        tex.addressU = address; tex.addressV = address;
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

// The grass ground and the footballs show their picture as it is: the reference ground is not lit
// and its footballs are emissive white.
function createTextureMaterial(tex, tiling = 1) {
    const mat = new pc.StandardMaterial();
    mat.diffuseMap = tex;
    mat.diffuseMapTiling = new pc.Vec2(tiling, tiling);
    mat.useLighting = false;
    mat.update();
    return mat;
}

function initPhysics() {
    worldId = HK.HP_World_Create()[1];
    HK.HP_World_SetGravity(worldId, [0, -9.81, 0]);
    HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP);

    const grassTex = getTexture('grass.jpg', 512, 512, pc.ADDRESS_REPEAT);
    const ballTex  = getTexture('football.png', 1024, 512);

    // The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
    // y = -2 (2 x 2 tiles), 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, and a football
    // (diameter 1.5) above the first piece of each row. Materials as in the reference: ground friction 1 /
    // restitution 1, the dominoes and the balls Babylon's defaults (0.2 / 0.2); every piece weighs 1.
    // Babylon's HavokPlugin combines friction with MINIMUM and restitution with MAXIMUM, so a piece
    // meets the ground with friction 0.2 / restitution 1 and another piece with 0.2 / 0.2.
    const groundMaterial = [1.0, 1.0, 1.0, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM];
    const pieceMaterial = [0.2, 0.2, 0.2, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM];

    // Ground (static)
    // HP_Shape_CreateBox takes full side lengths.
    const groundId = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [40, 0.4, 40])[1];
    HK.HP_Shape_SetMaterial(groundId, groundMaterial);
    const groundBodyId = HK.HP_Body_Create()[1];
    HK.HP_Body_SetShape(groundBodyId, groundId);
    HK.HP_Body_SetMotionType(groundBodyId, HK.MotionType.STATIC);
    HK.HP_Body_SetPosition(groundBodyId, [0, -2, 0]);
    HK.HP_Body_SetOrientation(groundBodyId, IDENTITY_QUATERNION);
    HK.HP_World_AddBody(worldId, groundBodyId, false);

    const groundEntity = new pc.Entity();
    groundEntity.addComponent('model', { type: 'box', material: createTextureMaterial(grassTex, 2) });
    groundEntity.setLocalScale(40, 0.4, 40);
    groundEntity.setPosition(0, -2, 0);
    app.root.addChild(groundEntity);
    staticDebugShapes.push({ pos: [0, -2, 0], hw: [20, 0.2, 20] });

    // Domino shape (shared), half extents. Every piece weighs 1, as in the reference.
    const DOMINO_W = 0.1, DOMINO_H = 0.9, DOMINO_D = 0.75;
    // HP_Shape_CreateBox takes full side lengths, so pass 2x the half-extents.
    const dominoShapeId  = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [DOMINO_W * 2, DOMINO_H * 2, DOMINO_D * 2])[1];
    HK.HP_Shape_SetMaterial(dominoShapeId, pieceMaterial);
    HK.HP_Shape_SetDensity(dominoShapeId, 1 / (DOMINO_W * DOMINO_H * DOMINO_D * 8));
    const dominoMassProps = HK.HP_Shape_BuildMassProperties(dominoShapeId)[1];

    // Ball shape (shared)
    const ballRadius = 0.75;
    const ballShapeId  = HK.HP_Shape_CreateSphere([0, 0, 0], ballRadius)[1];
    HK.HP_Shape_SetMaterial(ballShapeId, pieceMaterial);
    HK.HP_Shape_SetDensity(ballShapeId, 1 / (4 / 3 * Math.PI * ballRadius * ballRadius * ballRadius));
    const ballMassProps = HK.HP_Shape_BuildMassProperties(ballShapeId)[1];

    // 16x16 dominos
    for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
            const x1 = -10 + col * 1.5;
            const y1 = -1.8 + DOMINO_H;
            const z1 = 15 - row * 1.8;
            const [r, g, b] = colorHash[dataSet[col + (15 - row) * 16]];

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
    for (let row = 0; row < 16; row++) {
        const x1 = -10.5;
        const y1 = 1.0 + Math.random() * 0.1;
        const z1 = 15 - row * 1.8;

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
    app.graphicsDevice.maxPixelRatio = window.devicePixelRatio; // the default, 1, is blurry on a phone
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', () => app.resizeCanvas(canvas.width, canvas.height));

    // Lights: the reference has a hemispheric light from above (black ground colour) and a directional
    // light travelling down and away from the camera ((0, -1, 0.5) in Babylon's left-handed frame), and
    // no shadows. Babylon multiplies the colour by the sum of the two and clamps afterwards, so a face
    // turned up shows the colour x 1.89 (a pale tint), the faces turned to the camera x 0.95 and the
    // sides x 0.5. An ambient light of 0.5 and a light of 0.5 from straight above stand in for the
    // hemispheric one. PlayCanvas takes the ambient colour as sRGB; 0.735 is 0.5 in linear light.
    app.scene.ambientLight = new pc.Color(0.735, 0.735, 0.735);
    const lightUp = new pc.Entity('lightUp');
    lightUp.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), intensity: 0.5, castShadows: false });
    app.root.addChild(lightUp); // a directional light shines along the entity's -Y: straight down
    const light = new pc.Entity('light');
    light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), castShadows: false });
    light.setLocalEulerAngles(Math.atan2(0.5, 1) * 180 / Math.PI, 0, 0); // shines along (0, -1, -0.5)
    app.root.addChild(light);

    camera = new pc.Entity('camera');
    camera.addComponent('camera', { clearColor: new pc.Color(0.2, 0.2, 0.3), fov: 45.84, farClip: 300 });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 10, 30)); // reference view: eye (0, 10, 30) -> origin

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
