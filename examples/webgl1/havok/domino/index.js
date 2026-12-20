const HAVOK_WASM_URL = 'https://cx20.github.io/gltf-test/libs/babylonjs/dev/HavokPhysics.wasm';
// forked from gaziya's "Domino  (WebGL2 + Oimo.js)" http://jsdo.it/gaziya/46vq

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

function getRgbColor(c) {
    const colorHash = {
        "無": [0xDC / 0xFF, 0xAA / 0xFF, 0x6B / 0xFF],
        "白": [0xFF / 0xFF, 0xFF / 0xFF, 0xFF / 0xFF],
        "肌": [0xFF / 0xFF, 0xCC / 0xFF, 0xCC / 0xFF],
        "茶": [0x80 / 0xFF, 0x00 / 0xFF, 0x00 / 0xFF],
        "赤": [0xFF / 0xFF, 0x00 / 0xFF, 0x00 / 0xFF],
        "黄": [0xFF / 0xFF, 0xFF / 0xFF, 0x00 / 0xFF],
        "緑": [0x00 / 0xFF, 0xFF / 0xFF, 0x00 / 0xFF],
        "水": [0x00 / 0xFF, 0xFF / 0xFF, 0xFF / 0xFF],
        "青": [0x00 / 0xFF, 0x00 / 0xFF, 0xFF / 0xFF],
        "紫": [0x80 / 0xFF, 0x00 / 0xFF, 0x80 / 0xFF]
    };
    return colorHash[c];
}

const canvas = document.getElementById('c');
const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');

if (!gl) {
    throw new Error('WebGL 1.0 is not supported.');
}

// Scene parameters shared with the reference cell (Babylon.js + Havok domino), mirrored along z for
// this right-handed view.
const ROWS = 16;
const COLS = 16;
const DOMINO_COUNT = ROWS * COLS;
const BALL_COUNT = ROWS;
const DOMINO_SIZE = [0.2, 1.8, 1.5];
const BALL_RADIUS = 0.75;
const GROUND_SIZE = [40, 0.4, 40];
const GROUND_POS = [0, -2, 0];
const GROUND_TOP = GROUND_POS[1] + GROUND_SIZE[1] / 2;
const GROUND_UV_TILES = 2;
const CAMERA_EYE = [0, 10, 30];
const CAMERA_TARGET = [0, 0, 0];
const CAMERA_FOV = 0.8;
// Toward the reference's directional light: its (0, -1, 0.5) reversed and mirrored in z, normalized.
const LIGHT_DIR = [0, 1 / Math.sqrt(1.25), 0.5 / Math.sqrt(1.25)];
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const TEXTURE_DIR = '../../../../assets/textures/';

const dominoColors = [];

let program;
let attribs;
let uniforms;
let lineProgram;
let lineAttribs;
let lineUniforms;
let showWireframe = true;

let boxMesh;
let sphereMesh;
let debugBoxMesh;
let debugSphereMesh;
let whiteTexture;
let grassTexture;
let footballTexture;

const projectionMatrix = mat4.create();
const viewMatrix = mat4.create();
const modelMatrix = mat4.create();
const modelViewMatrix = mat4.create();
const viewProjMatrix = mat4.create();

function createShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
}

function createProgram(vsSource, fsSource) {
    const vertexShader = createShader(gl.VERTEX_SHADER, vsSource);
    const fragmentShader = createShader(gl.FRAGMENT_SHADER, fsSource);
    const shaderProgram = gl.createProgram();
    gl.attachShader(shaderProgram, vertexShader);
    gl.attachShader(shaderProgram, fragmentShader);
    gl.linkProgram(shaderProgram);

    if (!gl.getProgramParameter(shaderProgram, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(shaderProgram));
    }
    return shaderProgram;
}

function createBuffer(target, data) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(target, buffer);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return buffer;
}

function createMesh(positions, normals, uvs, indices) {
    return {
        positionBuffer: createBuffer(gl.ARRAY_BUFFER, positions),
        normalBuffer: createBuffer(gl.ARRAY_BUFFER, normals),
        uvBuffer: createBuffer(gl.ARRAY_BUFFER, uvs),
        indexBuffer: createBuffer(gl.ELEMENT_ARRAY_BUFFER, indices),
        count: indices.length
    };
}

function createLineMesh(positions, indices) {
    return {
        positionBuffer: createBuffer(gl.ARRAY_BUFFER, positions),
        indexBuffer: createBuffer(gl.ELEMENT_ARRAY_BUFFER, indices),
        count: indices.length
    };
}

function bindAttribute(buffer, location, size) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
}

function bindMesh(mesh) {
    bindAttribute(mesh.positionBuffer, attribs.position, 3);
    bindAttribute(mesh.normalBuffer, attribs.normal, 3);
    bindAttribute(mesh.uvBuffer, attribs.uv, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
}

function bindLineMesh(mesh) {
    bindAttribute(mesh.positionBuffer, lineAttribs.position, 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
}

function createBoxGeometry() {
    const positions = new Float32Array([
        // front
        -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5,
        // back
         0.5, -0.5, -0.5,  -0.5, -0.5, -0.5,  -0.5,  0.5, -0.5,   0.5,  0.5, -0.5,
        // left
        -0.5, -0.5, -0.5,  -0.5, -0.5,  0.5,  -0.5,  0.5,  0.5,  -0.5,  0.5, -0.5,
        // right
         0.5, -0.5,  0.5,   0.5, -0.5, -0.5,   0.5,  0.5, -0.5,   0.5,  0.5,  0.5,
        // top
        -0.5,  0.5,  0.5,   0.5,  0.5,  0.5,   0.5,  0.5, -0.5,  -0.5,  0.5, -0.5,
        // bottom
        -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5, -0.5,  0.5,  -0.5, -0.5,  0.5
    ]);

    const normals = new Float32Array([
         0,  0,  1,   0,  0,  1,   0,  0,  1,   0,  0,  1,
         0,  0, -1,   0,  0, -1,   0,  0, -1,   0,  0, -1,
        -1,  0,  0,  -1,  0,  0,  -1,  0,  0,  -1,  0,  0,
         1,  0,  0,   1,  0,  0,   1,  0,  0,   1,  0,  0,
         0,  1,  0,   0,  1,  0,   0,  1,  0,   0,  1,  0,
         0, -1,  0,   0, -1,  0,   0, -1,  0,   0, -1,  0
    ]);

    const uvs = new Float32Array(6 * 8);
    for (let face = 0; face < 6; face++) {
        uvs.set([0, 0, 1, 0, 1, 1, 0, 1], face * 8);
    }

    const indices = new Uint16Array([
         0,  1,  2,   0,  2,  3,
         4,  5,  6,   4,  6,  7,
         8,  9, 10,   8, 10, 11,
        12, 13, 14,  12, 14, 15,
        16, 17, 18,  16, 18, 19,
        20, 21, 22,  20, 22, 23
    ]);

    return createMesh(positions, normals, uvs, indices);
}

function createSphereGeometry(segments, rings) {
    const positions = [];
    const uvs = [];
    const indices = [];

    for (let ring = 0; ring <= rings; ring++) {
        const v = ring / rings;
        const phi = v * Math.PI;
        for (let seg = 0; seg <= segments; seg++) {
            const u = seg / segments;
            const theta = u * Math.PI * 2;
            positions.push(-Math.cos(theta) * Math.sin(phi), Math.cos(phi), Math.sin(theta) * Math.sin(phi));
            uvs.push(u, 1 - v);
        }
    }
    for (let ring = 0; ring < rings; ring++) {
        for (let seg = 0; seg < segments; seg++) {
            const a = ring * (segments + 1) + seg;
            const b = a + segments + 1;
            indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
    }

    // A unit sphere's positions are also its normals.
    const positionArray = new Float32Array(positions);
    return createMesh(positionArray, positionArray, new Float32Array(uvs), new Uint16Array(indices));
}

function createDebugWireframeBoxMesh() {
    const positions = new Float32Array([
        -0.5, -0.5, -0.5,
         0.5, -0.5, -0.5,
         0.5,  0.5, -0.5,
        -0.5,  0.5, -0.5,
        -0.5, -0.5,  0.5,
         0.5, -0.5,  0.5,
         0.5,  0.5,  0.5,
        -0.5,  0.5,  0.5
    ]);
    const indices = new Uint16Array([
        0, 1, 1, 2, 2, 3, 3, 0,
        4, 5, 5, 6, 6, 7, 7, 4,
        0, 4, 1, 5, 2, 6, 3, 7
    ]);
    return createLineMesh(positions, indices);
}

// Three great circles of a unit sphere.
function createDebugWireframeSphereMesh(segments) {
    const positions = [];
    const indices = [];
    for (let axis = 0; axis < 3; axis++) {
        for (let i = 0; i < segments; i++) {
            const angle = i / segments * Math.PI * 2;
            const c = Math.cos(angle);
            const s = Math.sin(angle);
            if (axis === 0) positions.push(0, c, s);
            else if (axis === 1) positions.push(c, 0, s);
            else positions.push(c, s, 0);
            indices.push(axis * segments + i, axis * segments + (i + 1) % segments);
        }
    }
    return createLineMesh(new Float32Array(positions), new Uint16Array(indices));
}

function isPowerOf2(value) {
    return (value & (value - 1)) === 0;
}

function createSolidTexture(r, g, b, a) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, a]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return texture;
}

function loadTexture(url) {
    return new Promise((resolve, reject) => {
        const texture = gl.createTexture();
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => {
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
            if (isPowerOf2(image.width) && isPowerOf2(image.height)) {
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                gl.generateMipmap(gl.TEXTURE_2D);
            } else {
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
            }
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            resolve(texture);
        };
        image.onerror = () => reject(new Error('Failed to load texture: ' + url));
        image.src = url;
    });
}

function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    gl.viewport(0, 0, canvas.width, canvas.height);
}

// Dominoes stand in 16 rows along x; a football waits above the first piece of each row.
function dominoPosition(row, col) {
    return [-10 + col * 1.5, GROUND_TOP + DOMINO_SIZE[1] / 2, 15 - row * 1.8];
}

function ballPosition(row) {
    return [-10.5, 1.0 + Math.random() * 0.1, 15 - row * 1.8];
}

let HK;
let worldId;
const dominoBodyIds = [];
const ballBodyIds = [];

function enumToNumber(value) {
    if (typeof value === 'number') {
        return value;
    }
    if (typeof value === 'bigint') {
        return Number(value);
    }
    if (typeof value === 'string') {
        const parsed = Number(value.trim());
        return Number.isNaN(parsed) ? NaN : parsed;
    }
    if (!value || typeof value !== 'object') {
        return NaN;
    }

    if (typeof value.value === 'number' || typeof value.value === 'bigint') {
        return Number(value.value);
    }
    if (typeof value.m_value === 'number' || typeof value.m_value === 'bigint') {
        return Number(value.m_value);
    }
    if (typeof value.value === 'function') {
        const v = value.value();
        const n = enumToNumber(v);
        if (!Number.isNaN(n)) {
            return n;
        }
    }
    if (typeof value.valueOf === 'function') {
        const v = value.valueOf();
        if (v !== value) {
            const n = enumToNumber(v);
            if (!Number.isNaN(n)) {
                return n;
            }
        }
    }

    return NaN;
}

function checkResult(result, label) {
    if (result === HK.Result.RESULT_OK) {
        return;
    }

    const resultCode = enumToNumber(result);
    const okCode = enumToNumber(HK.Result.RESULT_OK);

    if (!Number.isNaN(resultCode) && !Number.isNaN(okCode) && resultCode === okCode) {
        return;
    }

    if (typeof result === 'object' && typeof HK.Result.RESULT_OK === 'object') {
        try {
            if (JSON.stringify(result) === JSON.stringify(HK.Result.RESULT_OK)) {
                return;
            }
        } catch (_e) {
            // Ignore stringify failures and throw below.
        }
    }

    throw new Error(label + ' failed with code: ' + String(result));
}

function createBody(shapeId, motionType, position, rotation, setMass) {
    const created = HK.HP_Body_Create();
    checkResult(created[0], 'HP_Body_Create');
    const bodyId = created[1];

    checkResult(HK.HP_Body_SetShape(bodyId, shapeId), 'HP_Body_SetShape');
    checkResult(HK.HP_Body_SetMotionType(bodyId, motionType), 'HP_Body_SetMotionType');

    if (setMass) {
        const massResult = HK.HP_Shape_BuildMassProperties(shapeId);
        checkResult(massResult[0], 'HP_Shape_BuildMassProperties');
        checkResult(HK.HP_Body_SetMassProperties(bodyId, massResult[1]), 'HP_Body_SetMassProperties');
    }

    checkResult(HK.HP_Body_SetPosition(bodyId, position), 'HP_Body_SetPosition');
    checkResult(HK.HP_Body_SetOrientation(bodyId, rotation), 'HP_Body_SetOrientation');
    checkResult(HK.HP_World_AddBody(worldId, bodyId, false), 'HP_World_AddBody');

    return bodyId;
}

function initPhysics() {
    const world = HK.HP_World_Create();
    checkResult(world[0], 'HP_World_Create');
    worldId = world[1];

    checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
    checkResult(HK.HP_World_SetIdealStepTime(worldId, 1 / 60), 'HP_World_SetIdealStepTime');

    // Havok box shapes take full extents.
    const groundShapeResult = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, GROUND_SIZE);
    checkResult(groundShapeResult[0], 'HP_Shape_CreateBox (ground)');
    // Materials as in the reference: friction 1 / restitution 1 for the ground and Babylon's default
    // friction 0.2 / restitution 0.2 for a piece, combined like Babylon's HavokPlugin (friction
    // MINIMUM, restitution MAXIMUM).
    checkResult(HK.HP_Shape_SetMaterial(groundShapeResult[1], [1, 1, 1, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]), 'HP_Shape_SetMaterial (ground)');
    const pieceMaterial = [0.2, 0.2, 0.2, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM];
    createBody(groundShapeResult[1], HK.MotionType.STATIC, GROUND_POS, IDENTITY_QUATERNION, false);

    // Every domino and every football weighs 1, as in the reference.
    const dominoShapeResult = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, DOMINO_SIZE);
    checkResult(dominoShapeResult[0], 'HP_Shape_CreateBox (domino)');
    const dominoShapeId = dominoShapeResult[1];
    const dominoVolume = DOMINO_SIZE[0] * DOMINO_SIZE[1] * DOMINO_SIZE[2];
    checkResult(HK.HP_Shape_SetDensity(dominoShapeId, 1 / dominoVolume), 'HP_Shape_SetDensity (domino)');
    checkResult(HK.HP_Shape_SetMaterial(dominoShapeId, pieceMaterial), 'HP_Shape_SetMaterial (domino)');

    const ballShapeResult = HK.HP_Shape_CreateSphere([0, 0, 0], BALL_RADIUS);
    checkResult(ballShapeResult[0], 'HP_Shape_CreateSphere (ball)');
    const ballShapeId = ballShapeResult[1];
    const ballVolume = 4 / 3 * Math.PI * BALL_RADIUS * BALL_RADIUS * BALL_RADIUS;
    checkResult(HK.HP_Shape_SetDensity(ballShapeId, 1 / ballVolume), 'HP_Shape_SetDensity (ball)');
    checkResult(HK.HP_Shape_SetMaterial(ballShapeId, pieceMaterial), 'HP_Shape_SetMaterial (ball)');

    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
            dominoBodyIds.push(createBody(dominoShapeId, HK.MotionType.DYNAMIC, dominoPosition(row, col), IDENTITY_QUATERNION, true));
            dominoColors.push(getRgbColor(dataSet[col + (ROWS - 1 - row) * COLS]));
        }
    }

    for (let row = 0; row < ROWS; row++) {
        ballBodyIds.push(createBody(ballShapeId, HK.MotionType.DYNAMIC, ballPosition(row), IDENTITY_QUATERNION, true));
    }
}

function stepPhysics() {
    checkResult(HK.HP_World_Step(worldId, 1 / 60), 'HP_World_Step');
}

function getBodyTransform(bodyId) {
    const posResult = HK.HP_Body_GetPosition(bodyId);
    checkResult(posResult[0], 'HP_Body_GetPosition');
    const rotResult = HK.HP_Body_GetOrientation(bodyId);
    checkResult(rotResult[0], 'HP_Body_GetOrientation');
    return { position: posResult[1], rotation: rotResult[1] };
}

function getDominoTransform(i) {
    return getBodyTransform(dominoBodyIds[i]);
}

function getBallTransform(i) {
    return getBodyTransform(ballBodyIds[i]);
}

function drawMesh(mesh, texture, uvScale, position, rotation, scale, color, lit) {
    mat4.fromRotationTranslationScale(modelMatrix, rotation, position, scale);
    mat4.multiply(modelViewMatrix, viewMatrix, modelMatrix);

    bindMesh(mesh);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniformMatrix4fv(uniforms.modelView, false, modelViewMatrix);
    gl.uniform2f(uniforms.uvScale, uvScale, uvScale);
    gl.uniform3fv(uniforms.color, color);
    gl.uniform1f(uniforms.lit, lit ? 1 : 0);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
}

// A world-space direction turned into view space (the rotation part of the view matrix).
function toViewDirection(v) {
    const m = viewMatrix;
    return [
        m[0] * v[0] + m[4] * v[1] + m[8] * v[2],
        m[1] * v[0] + m[5] * v[1] + m[9] * v[2],
        m[2] * v[0] + m[6] * v[1] + m[10] * v[2]
    ];
}

function drawLineMesh(mesh, position, rotation, scale) {
    mat4.fromRotationTranslationScale(modelMatrix, rotation, position, scale);
    gl.uniformMatrix4fv(lineUniforms.model, false, modelMatrix);
    gl.drawElements(gl.LINES, mesh.count, gl.UNSIGNED_SHORT, 0);
}

function render() {
    stepPhysics();

    mat4.perspective(projectionMatrix, CAMERA_FOV, canvas.width / canvas.height, 0.1, 300.0);
    mat4.lookAt(viewMatrix, CAMERA_EYE, CAMERA_TARGET, [0, 1, 0]);

    gl.clearColor(0x33 / 255, 0x33 / 255, 0x4b / 255, 1.0); // Babylon's default #33334b
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.projection, false, projectionMatrix);
    gl.uniform3fv(uniforms.up, toViewDirection([0, 1, 0]));
    gl.uniform3fv(uniforms.lightDir, toViewDirection(LIGHT_DIR));
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(uniforms.texture, 0);

    drawMesh(boxMesh, grassTexture, GROUND_UV_TILES, GROUND_POS, IDENTITY_QUATERNION, GROUND_SIZE, [1, 1, 1], false);

    for (let i = 0; i < DOMINO_COUNT; i++) {
        const t = getDominoTransform(i);
        drawMesh(boxMesh, whiteTexture, 1, t.position, t.rotation, DOMINO_SIZE, dominoColors[i], true);
    }

    const ballScale = [BALL_RADIUS, BALL_RADIUS, BALL_RADIUS];
    for (let i = 0; i < BALL_COUNT; i++) {
        const t = getBallTransform(i);
        drawMesh(sphereMesh, footballTexture, 1, t.position, t.rotation, ballScale, [1, 1, 1], false);
    }

    if (showWireframe) {
        mat4.multiply(viewProjMatrix, projectionMatrix, viewMatrix);
        gl.useProgram(lineProgram);
        gl.uniformMatrix4fv(lineUniforms.viewProj, false, viewProjMatrix);

        bindLineMesh(debugBoxMesh);
        gl.uniform4fv(lineUniforms.color, [0.0, 1.0, 0.0, 1.0]);
        drawLineMesh(debugBoxMesh, GROUND_POS, IDENTITY_QUATERNION, GROUND_SIZE);
        gl.uniform4fv(lineUniforms.color, [1.0, 1.0, 0.0, 1.0]);
        for (let i = 0; i < DOMINO_COUNT; i++) {
            const t = getDominoTransform(i);
            drawLineMesh(debugBoxMesh, t.position, t.rotation, DOMINO_SIZE);
        }

        bindLineMesh(debugSphereMesh);
        for (let i = 0; i < BALL_COUNT; i++) {
            const t = getBallTransform(i);
            drawLineMesh(debugSphereMesh, t.position, t.rotation, ballScale);
        }
    }

    requestAnimationFrame(render);
}

async function init() {
    HK = await HavokPhysics({
        locateFile: function (path) {
            if (path && path.endsWith('.wasm')) {
                return HAVOK_WASM_URL;
            }
            return path;
        }
    });

    resize();
    window.addEventListener('resize', resize);

    gl.enable(gl.DEPTH_TEST);

    program = createProgram(
        document.getElementById('vs').textContent,
        document.getElementById('fs').textContent
    );
    attribs = {
        position: gl.getAttribLocation(program, 'position'),
        normal: gl.getAttribLocation(program, 'normal'),
        uv: gl.getAttribLocation(program, 'uv')
    };
    uniforms = {
        projection: gl.getUniformLocation(program, 'pjMatrix'),
        modelView: gl.getUniformLocation(program, 'mvMatrix'),
        uvScale: gl.getUniformLocation(program, 'uUvScale'),
        color: gl.getUniformLocation(program, 'uColor'),
        up: gl.getUniformLocation(program, 'uUp'),
        lightDir: gl.getUniformLocation(program, 'uLightDir'),
        lit: gl.getUniformLocation(program, 'uLit'),
        texture: gl.getUniformLocation(program, 'uTexture')
    };

    lineProgram = createProgram(
        document.getElementById('vs-line').textContent,
        document.getElementById('fs-line').textContent
    );
    lineAttribs = { position: gl.getAttribLocation(lineProgram, 'aPosition') };
    lineUniforms = {
        viewProj: gl.getUniformLocation(lineProgram, 'uViewProj'),
        model: gl.getUniformLocation(lineProgram, 'uModel'),
        color: gl.getUniformLocation(lineProgram, 'uColor')
    };

    window.addEventListener('keydown', event => {
        const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
        if (!isWKey || event.repeat) return;
        showWireframe = !showWireframe;
        const hint = document.getElementById('hint');
        if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
    });

    boxMesh = createBoxGeometry();
    sphereMesh = createSphereGeometry(32, 16);
    debugBoxMesh = createDebugWireframeBoxMesh();
    debugSphereMesh = createDebugWireframeSphereMesh(24);

    whiteTexture = createSolidTexture(255, 255, 255, 255);
    [grassTexture, footballTexture] = await Promise.all([
        loadTexture(TEXTURE_DIR + 'grass.jpg'),
        loadTexture(TEXTURE_DIR + 'football.png')
    ]);

    initPhysics();

    requestAnimationFrame(render);
}

init().catch((err) => {
    console.error(err);
});
