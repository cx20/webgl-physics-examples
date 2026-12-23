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
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const TEXTURE_DIR = '../../../../assets/textures/';


// Uniform buffer layout: viewProjection(64) + model(64) + color(12) + pad(4) + uvScale(8) + pad(8) = 160 bytes
const UNIFORM_BUFFER_SIZE = 160;

const LINE_ALIGN = 256;
const LINE_STRUCT_SIZE = 144;
const NUM_LINE_BOXES = 1 + DOMINO_COUNT;
const NUM_LINE_OBJECTS = NUM_LINE_BOXES + BALL_COUNT;

const vertexShaderWGSL = document.getElementById('vs').textContent;
const fragmentShaderWGSL = document.getElementById('fs').textContent;

const canvas = document.getElementById('c');

const dominoColors = [];

let device;
let context;
let format;
let pipeline;
let depthTexture;
let sampler;

let boxMesh;
let sphereMesh;
let debugBoxMesh;
let debugSphereMesh;

let groundObject;
const dominoObjects = [];
const ballObjects = [];

let linePipeline;
let showWireframe = true;
let lineUniformBuffer;
let lineUniformData;
let lineBindGroup;

const projectionMatrix = mat4.create();
const viewMatrix = mat4.create();
const modelMatrix = mat4.create();
const viewProjectionMatrix = mat4.create();
const uniformData = new Float32Array(UNIFORM_BUFFER_SIZE / 4);

function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';

    context.configure({
        device,
        format,
        alphaMode: 'opaque'
    });

    depthTexture = device.createTexture({
        size: { width: canvas.width, height: canvas.height, depthOrArrayLayers: 1 },
        format: 'depth24plus',
        usage: GPUTextureUsage.RENDER_ATTACHMENT
    });
}

function createGpuBuffer(data, usage) {
    const buffer = device.createBuffer({
        size: Math.ceil(data.byteLength / 4) * 4,
        usage: usage | GPUBufferUsage.COPY_DST,
        mappedAtCreation: true
    });
    new data.constructor(buffer.getMappedRange(), 0, data.length).set(data);
    buffer.unmap();
    return buffer;
}

function createMesh(positions, normals, uvs, indices) {
    return {
        positionBuffer: createGpuBuffer(positions, GPUBufferUsage.VERTEX),
        normalBuffer: createGpuBuffer(normals, GPUBufferUsage.VERTEX),
        uvBuffer: createGpuBuffer(uvs, GPUBufferUsage.VERTEX),
        indexBuffer: createGpuBuffer(indices, GPUBufferUsage.INDEX),
        count: indices.length
    };
}

function createLineMesh(positions, indices) {
    return {
        positionBuffer: createGpuBuffer(positions, GPUBufferUsage.VERTEX),
        indexBuffer: createGpuBuffer(indices, GPUBufferUsage.INDEX),
        count: indices.length
    };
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


async function loadTexture(url) {
    const response = await fetch(url);
    const blob = await response.blob();
    const imageBitmap = await createImageBitmap(blob);
    const texture = device.createTexture({
        size: [imageBitmap.width, imageBitmap.height, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });
    // Flipped so that v = 1 is the top of the image, as the mesh UVs expect.
    device.queue.copyExternalImageToTexture(
        { source: imageBitmap, flipY: true },
        { texture },
        [imageBitmap.width, imageBitmap.height]
    );
    return texture.createView();
}

function createSolidTextureView(r, g, b, a) {
    const texture = device.createTexture({
        size: [1, 1, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });
    device.queue.writeTexture({ texture }, new Uint8Array([r, g, b, a]), { bytesPerRow: 4 }, [1, 1, 1]);
    return texture.createView();
}

// One uniform buffer and bind group per drawn object.
function createObject(textureView) {
    const uniformBuffer = device.createBuffer({
        size: UNIFORM_BUFFER_SIZE,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: uniformBuffer } },
            { binding: 1, resource: sampler },
            { binding: 2, resource: textureView }
        ]
    });
    return { uniformBuffer, bindGroup };
}

function writeObject(object, position, rotation, scale, color, uvScale, lit) {
    mat4.fromRotationTranslationScale(modelMatrix, rotation, position, scale);

    uniformData.set(viewProjectionMatrix, 0);   // offset 0:  16 floats (64 bytes)
    uniformData.set(modelMatrix, 16);           // offset 16: 16 floats (64 bytes)
    uniformData[32] = color[0];
    uniformData[33] = color[1];
    uniformData[34] = color[2];
    uniformData[35] = lit ? 1 : 0;              // offset 35: lit
    uniformData[36] = uvScale;                  // offset 36: uvScale (vec2)
    uniformData[37] = uvScale;
    device.queue.writeBuffer(object.uniformBuffer, 0, uniformData);
}

function setLineSlot(slotIndex, position, rotation, scale, r, g, b, a) {
    mat4.fromRotationTranslationScale(modelMatrix, rotation, position, scale);
    const base = slotIndex * (LINE_ALIGN / 4);
    lineUniformData.set(viewProjectionMatrix, base);
    lineUniformData.set(modelMatrix, base + 16);
    lineUniformData[base + 32] = r;
    lineUniformData[base + 33] = g;
    lineUniformData[base + 34] = b;
    lineUniformData[base + 35] = a;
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

function drawMesh(pass, mesh, object) {
    pass.setBindGroup(0, object.bindGroup);
    pass.drawIndexed(mesh.count, 1, 0, 0, 0);
}

function bindMesh(pass, mesh) {
    pass.setVertexBuffer(0, mesh.positionBuffer);
    pass.setVertexBuffer(1, mesh.normalBuffer);
    pass.setVertexBuffer(2, mesh.uvBuffer);
    pass.setIndexBuffer(mesh.indexBuffer, 'uint16');
}

function render() {
    stepPhysics();

    mat4.perspective(projectionMatrix, CAMERA_FOV, canvas.width / canvas.height, 0.1, 300.0);
    mat4.lookAt(viewMatrix, CAMERA_EYE, CAMERA_TARGET, [0, 1, 0]);
    mat4.multiply(viewProjectionMatrix, projectionMatrix, viewMatrix);

    const ballScale = [BALL_RADIUS, BALL_RADIUS, BALL_RADIUS];

    writeObject(groundObject, GROUND_POS, IDENTITY_QUATERNION, GROUND_SIZE, [1, 1, 1], GROUND_UV_TILES, false);
    setLineSlot(0, GROUND_POS, IDENTITY_QUATERNION, GROUND_SIZE, 0, 1, 0, 1);

    for (let i = 0; i < DOMINO_COUNT; i++) {
        const t = getDominoTransform(i);
        writeObject(dominoObjects[i], t.position, t.rotation, DOMINO_SIZE, dominoColors[i], 1, true);
        setLineSlot(1 + i, t.position, t.rotation, DOMINO_SIZE, 1, 1, 0, 1);
    }

    for (let i = 0; i < BALL_COUNT; i++) {
        const t = getBallTransform(i);
        writeObject(ballObjects[i], t.position, t.rotation, ballScale, [1, 1, 1], 1, false);
        setLineSlot(NUM_LINE_BOXES + i, t.position, t.rotation, ballScale, 1, 1, 0, 1);
    }
    device.queue.writeBuffer(lineUniformBuffer, 0, lineUniformData);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
        colorAttachments: [{
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0x33 / 255, g: 0x33 / 255, b: 0x4b / 255, a: 1 }, // Babylon's default #33334b
            loadOp: 'clear',
            storeOp: 'store'
        }],
        depthStencilAttachment: {
            view: depthTexture.createView(),
            depthClearValue: 1.0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store'
        }
    });

    pass.setPipeline(pipeline);

    bindMesh(pass, boxMesh);
    drawMesh(pass, boxMesh, groundObject);
    for (let i = 0; i < DOMINO_COUNT; i++) {
        drawMesh(pass, boxMesh, dominoObjects[i]);
    }

    bindMesh(pass, sphereMesh);
    for (let i = 0; i < BALL_COUNT; i++) {
        drawMesh(pass, sphereMesh, ballObjects[i]);
    }

    if (showWireframe) {
        pass.setPipeline(linePipeline);

        pass.setVertexBuffer(0, debugBoxMesh.positionBuffer);
        pass.setIndexBuffer(debugBoxMesh.indexBuffer, 'uint16');
        for (let i = 0; i < NUM_LINE_BOXES; i++) {
            pass.setBindGroup(0, lineBindGroup, [i * LINE_ALIGN]);
            pass.drawIndexed(debugBoxMesh.count);
        }

        pass.setVertexBuffer(0, debugSphereMesh.positionBuffer);
        pass.setIndexBuffer(debugSphereMesh.indexBuffer, 'uint16');
        for (let i = NUM_LINE_BOXES; i < NUM_LINE_OBJECTS; i++) {
            pass.setBindGroup(0, lineBindGroup, [i * LINE_ALIGN]);
            pass.drawIndexed(debugSphereMesh.count);
        }
    }

    pass.end();
    device.queue.submit([encoder.finish()]);

    requestAnimationFrame(render);
}

async function init() {
    if (!navigator.gpu) {
        throw new Error('WebGPU is not supported in this browser.');
    }

    HK = await HavokPhysics({
        locateFile: function (path) {
            if (path && path.endsWith('.wasm')) {
                return HAVOK_WASM_URL;
            }
            return path;
        }
    });
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error('Failed to get GPU adapter.');
    }

    device = await adapter.requestDevice();
    context = canvas.getContext('webgpu');
    format = navigator.gpu.getPreferredCanvasFormat();

    const vs = device.createShaderModule({ code: vertexShaderWGSL });
    const fs = device.createShaderModule({ code: fragmentShaderWGSL });

    pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: {
            module: vs,
            entryPoint: 'main',
            buffers: [
                { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
                { arrayStride: 12, attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x3' }] },
                { arrayStride: 8, attributes: [{ shaderLocation: 2, offset: 0, format: 'float32x2' }] }
            ]
        },
        fragment: {
            module: fs,
            entryPoint: 'main',
            targets: [{ format }]
        },
        primitive: {
            topology: 'triangle-list',
            cullMode: 'none'
        },
        depthStencil: {
            format: 'depth24plus',
            depthWriteEnabled: true,
            depthCompare: 'less'
        }
    });

    sampler = device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat'
    });

    boxMesh = createBoxGeometry();
    sphereMesh = createSphereGeometry(32, 16);
    debugBoxMesh = createDebugWireframeBoxMesh();
    debugSphereMesh = createDebugWireframeSphereMesh(24);

    const whiteTextureView = createSolidTextureView(255, 255, 255, 255);
    const [grassTextureView, footballTextureView] = await Promise.all([
        loadTexture(TEXTURE_DIR + 'grass.jpg'),
        loadTexture(TEXTURE_DIR + 'football.png')
    ]);

    groundObject = createObject(grassTextureView);
    for (let i = 0; i < DOMINO_COUNT; i++) {
        dominoObjects.push(createObject(whiteTextureView));
    }
    for (let i = 0; i < BALL_COUNT; i++) {
        ballObjects.push(createObject(footballTextureView));
    }

    const vsLine = device.createShaderModule({ code: document.getElementById('vs-line').textContent });
    const fsLine = device.createShaderModule({ code: document.getElementById('fs-line').textContent });

    const lineBGL = device.createBindGroupLayout({
        entries: [{
            binding: 0,
            visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
            buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: LINE_STRUCT_SIZE }
        }]
    });

    linePipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [lineBGL] }),
        vertex: {
            module: vsLine,
            entryPoint: 'main',
            buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }]
        },
        fragment: { module: fsLine, entryPoint: 'main', targets: [{ format }] },
        primitive: { topology: 'line-list' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' }
    });

    lineUniformBuffer = device.createBuffer({ size: NUM_LINE_OBJECTS * LINE_ALIGN, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    lineUniformData = new Float32Array(NUM_LINE_OBJECTS * LINE_ALIGN / 4);
    lineBindGroup = device.createBindGroup({
        layout: lineBGL,
        entries: [{ binding: 0, resource: { buffer: lineUniformBuffer, size: LINE_STRUCT_SIZE } }]
    });

    resize();
    window.addEventListener('resize', resize);

    window.addEventListener('keydown', event => {
        const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
        if (!isWKey || event.repeat) return;
        showWireframe = !showWireframe;
        const hint = document.getElementById('hint');
        if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
    });

    initPhysics();

    requestAnimationFrame(render);
}

init().catch((err) => {
    console.error(err);
    // No console on a phone: say on the page why nothing is drawn.
    const hint = document.getElementById('hint');
    hint.textContent = err.message;
    hint.style.cssText = 'font: 16px sans-serif; color: #f88; background: #000;';
});
