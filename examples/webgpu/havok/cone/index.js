import HavokPhysics from '@babylonjs/havok';
const { mat4, vec3, quat } = glMatrix;

// Same scene as the other cone cells: a 40 x 4 x 40 slab with an open box container (four
// 10 x 10 x 1 walls) at the centre; 200 cones of radius 1 and height 4 drop into it.
const CONE_COUNT = 200;
const CONE_RADIUS = 1;
const CONE_HEIGHT = 4;
const WALL_RENDER_Y_OFFSET = 0.03;
const CONE_TEXTURE = '../../../../assets/textures/carrot.jpg';
const CONE_HULL_SEGMENTS = 16;
const NUM_WALLS = 4;

const LINE_ALIGN = 256;
const LINE_STRUCT_SIZE = 144;
const NUM_LINE_OBJECTS = 1 + NUM_WALLS + CONE_COUNT;

let canvas;
let device;
let context;
let format;
let pipeline;
let sampler;
let coneTextureView;
let whiteTextureView;
let staticRenderItems = [];
let coneRenderItems = [];
let depthTexture;

let coneMesh;
let cubeMesh;

let linePipeline;
let showWireframe = true;
let debugConeVertexBuffer;
let debugConeIndexBuffer;
let debugConeIndexCount = 0;
let debugBoxVertexBuffer;
let debugBoxIndexBuffer;
let debugBoxIndexCount = 0;
let lineUniformBuffer;
let lineBindGroup;
let lineUniformData;

const IDENTITY_QUATERNION = [0, 0, 0, 1];

let HK;
let worldId;
let cones = [];
let ground;
let basketWalls = [];
const coneShapeCache = new Map();

const viewProj = mat4.create();
const projection = mat4.create();
const view = mat4.create();
const model = mat4.create();
const rotationIdentity = quat.create();

function generateCubeMesh() {
    const p = [
        -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5, 0.5,
        -0.5, -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
        0.5, -0.5, -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5,
        0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5,
        -0.5, -0.5, -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, 0.5,
        -0.5, -0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, -0.5,
        0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5,
        0.5, -0.5, 0.5, 0.5, 0.5, -0.5, 0.5, 0.5, 0.5,
        -0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -0.5,
        -0.5, 0.5, 0.5, 0.5, 0.5, -0.5, -0.5, 0.5, -0.5,
        -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0.5, -0.5, 0.5,
        -0.5, -0.5, -0.5, 0.5, -0.5, 0.5, -0.5, -0.5, 0.5
    ];
    const n = [
        0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1,
        0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
        -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
        1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0,
        0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
        0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0
    ];
    const u = [
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1
    ];
    return {
        positions: new Float32Array(p),
        normals: new Float32Array(n),
        uvs: new Float32Array(u),
        vertexCount: p.length / 3
    };
}

function generateConeMesh(segments) {
    const positions = [];
    const normals = [];
    const uvs = [];

    for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2;
        const a1 = ((i + 1) / segments) * Math.PI * 2;
        const x0 = Math.cos(a0);
        const z0 = Math.sin(a0);
        const x1 = Math.cos(a1);
        const z1 = Math.sin(a1);

        const p0 = [x0, -0.5, z0];
        const p1 = [x1, -0.5, z1];
        const apex = [0, 0.5, 0];

        const e1 = vec3.sub(vec3.create(), p1, p0);
        const e2 = vec3.sub(vec3.create(), apex, p0);
        const sideN = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), e1, e2));

        positions.push(...p0, ...p1, ...apex);
        normals.push(...sideN, ...sideN, ...sideN);
        uvs.push(i / segments, 0, (i + 1) / segments, 0, (i + 0.5) / segments, 1);

        const center = [0, -0.5, 0];
        const baseN = [0, -1, 0];
        positions.push(...center, ...p1, ...p0);
        normals.push(...baseN, ...baseN, ...baseN);
        uvs.push(0.5, 0.5, 0.5 + x1 * 0.5, 0.5 + z1 * 0.5, 0.5 + x0 * 0.5, 0.5 + z0 * 0.5);
    }

    return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        uvs: new Float32Array(uvs),
        vertexCount: positions.length / 3
    };
}

function createVertexBuffer(data) {
    const buffer = device.createBuffer({
        size: data.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
}

function createMesh(data) {
    return {
        positionBuffer: createVertexBuffer(data.positions),
        normalBuffer: createVertexBuffer(data.normals),
        uvBuffer: createVertexBuffer(data.uvs),
        vertexCount: data.vertexCount
    };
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

    device.queue.copyExternalImageToTexture(
        { source: imageBitmap },
        { texture },
        [imageBitmap.width, imageBitmap.height]
    );

    return texture;
}

function createSolidTextureView(r, g, b, a) {
    const texture = device.createTexture({
        size: [1, 1, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });
    device.queue.writeTexture(
        { texture },
        new Uint8Array([r, g, b, a]),
        { bytesPerRow: 4 },
        [1, 1, 1]
    );
    return texture.createView();
}

function enumToNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'bigint') return Number(value);
    if (typeof value === 'string') {
        const parsed = Number(value.trim());
        return Number.isNaN(parsed) ? NaN : parsed;
    }
    if (!value || typeof value !== 'object') return NaN;
    if (typeof value.value === 'number' || typeof value.value === 'bigint') return Number(value.value);
    if (typeof value.m_value === 'number' || typeof value.m_value === 'bigint') return Number(value.m_value);
    if (typeof value.value === 'function') {
        const n = enumToNumber(value.value());
        if (!Number.isNaN(n)) return n;
    }
    if (typeof value.valueOf === 'function') {
        const v = value.valueOf();
        if (v !== value) {
            const n = enumToNumber(v);
            if (!Number.isNaN(n)) return n;
        }
    }
    return NaN;
}

function checkResult(result, label) {
    if (result === HK.Result.RESULT_OK) return;

    const rc = enumToNumber(result);
    const ok = enumToNumber(HK.Result.RESULT_OK);
    if (!Number.isNaN(rc) && !Number.isNaN(ok) && rc === ok) return;

    if (typeof result === 'object' && typeof HK.Result.RESULT_OK === 'object') {
        try {
            if (JSON.stringify(result) === JSON.stringify(HK.Result.RESULT_OK)) return;
        } catch (_e) {
        }
    }

    throw new Error(label + ' failed with code: ' + String(result));
}

function createBody(shapeId, motionType, position, rotation, setMass, options = {}) {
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
    if (options.linearDamping !== undefined) {
        checkResult(HK.HP_Body_SetLinearDamping(bodyId, options.linearDamping), 'HP_Body_SetLinearDamping');
    }
    if (options.angularDamping !== undefined) {
        checkResult(HK.HP_Body_SetAngularDamping(bodyId, options.angularDamping), 'HP_Body_SetAngularDamping');
    }
    checkResult(HK.HP_World_AddBody(worldId, bodyId, false), 'HP_World_AddBody');
    return bodyId;
}

function createConeConvexHullShape(radius, height, segments = CONE_HULL_SEGMENTS) {
    const key = radius.toFixed(3) + ':' + height.toFixed(3) + ':' + segments;
    if (coneShapeCache.has(key)) {
        return coneShapeCache.get(key);
    }

    if (typeof HK.HP_Shape_CreateConvexHull !== 'function' || typeof HK._malloc !== 'function') {
        throw new Error('Havok convex hull API is not available in this runtime.');
    }

    const numVertices = segments + 1;
    const byteSize = numVertices * 3 * 4;
    const ptr = HK._malloc(byteSize);
    const verts = new Float32Array(HK.HEAPF32.buffer, ptr, numVertices * 3);
    const halfHeight = height * 0.5;

    for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        verts[i * 3 + 0] = Math.cos(angle) * radius;
        verts[i * 3 + 1] = -halfHeight;
        verts[i * 3 + 2] = Math.sin(angle) * radius;
    }

    verts[segments * 3 + 0] = 0;
    verts[segments * 3 + 1] = halfHeight;
    verts[segments * 3 + 2] = 0;

    const created = HK.HP_Shape_CreateConvexHull(ptr, numVertices);
    HK._free(ptr);
    checkResult(created[0], 'HP_Shape_CreateConvexHull cone');

    const shapeId = created[1];
    coneShapeCache.set(key, shapeId);
    return shapeId;
}

function randomConePosition(reset) {
    return [
        -3.5 + Math.random() * 7,
        20 + Math.random() * 10,
        -3.5 + Math.random() * 7
    ];
}

function randomConeQuaternion() {
    const q = quat.create();
    quat.fromEuler(q, Math.random() * 20, Math.random() * 360, Math.random() * 20);
    return [q[0], q[1], q[2], q[3]];
}

function initPhysics() {
    const world = HK.HP_World_Create();
    checkResult(world[0], 'HP_World_Create');
    worldId = world[1];
    checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
    checkResult(HK.HP_World_SetIdealStepTime(worldId, 1 / 60), 'HP_World_SetIdealStepTime');

    ground = { size: [40, 4, 40], pos: [0, -2, 0] };
    basketWalls = [
        { size: [10, 10, 1], pos: [0, 5, -5] },
        { size: [10, 10, 1], pos: [0, 5, 5] },
        { size: [1, 10, 10], pos: [-5, 5, 0] },
        { size: [1, 10, 10], pos: [5, 5, 0] }
    ];

    const groundShape = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, ground.size);
    checkResult(groundShape[0], 'HP_Shape_CreateBox ground');
    createBody(groundShape[1], HK.MotionType.STATIC, ground.pos, IDENTITY_QUATERNION, false);

    for (const wall of basketWalls) {
        const wallShape = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, wall.size);
        checkResult(wallShape[0], 'HP_Shape_CreateBox wall');
        createBody(wallShape[1], HK.MotionType.STATIC, wall.pos, IDENTITY_QUATERNION, false);
    }

    cones = [];
    for (let i = 0; i < CONE_COUNT; i++) {
        const radius = CONE_RADIUS;
        const height = CONE_HEIGHT;
        const coneShapeId = createConeConvexHullShape(radius, height);
        checkResult(HK.HP_Shape_SetDensity(coneShapeId, 1), 'HP_Shape_SetDensity cone');
        const body = createBody(
            coneShapeId,
            HK.MotionType.DYNAMIC,
            randomConePosition(false),
            randomConeQuaternion(),
            true,
            { linearDamping: 0.02, angularDamping: 0.02 }
        );
        cones.push({ body, radius, height });
    }
}

function createDepthTexture() {
    depthTexture = device.createTexture({
        size: { width: canvas.width, height: canvas.height, depthOrArrayLayers: 1 },
        format: 'depth24plus',
        usage: GPUTextureUsage.RENDER_ATTACHMENT
    });
}

function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    context.configure({ device, format, alphaMode: 'opaque' });
    createDepthTexture();
}

function createRenderItem(textureView) {
    const uniformBuffer = device.createBuffer({
        size: 144,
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

function initRenderItems() {
    staticRenderItems = [
        createRenderItem(whiteTextureView),
        ...basketWalls.map(() => createRenderItem(whiteTextureView))
    ];
    coneRenderItems = cones.map(() => createRenderItem(coneTextureView));
}

function setLineSlot(slotIndex, vpMatrix, modelMat, r, g, b, a) {
    const base = slotIndex * (LINE_ALIGN / 4);
    lineUniformData.set(vpMatrix, base);
    lineUniformData.set(modelMat, base + 16);
    lineUniformData[base + 32] = r;
    lineUniformData[base + 33] = g;
    lineUniformData[base + 34] = b;
    lineUniformData[base + 35] = a;
}

function writeUniforms(uniformBuffer, tint) {
    device.queue.writeBuffer(uniformBuffer, 0, viewProj);
    device.queue.writeBuffer(uniformBuffer, 64, model);
    device.queue.writeBuffer(uniformBuffer, 128, new Float32Array(tint));
}

function drawMesh(pass, mesh, bindGroup) {
    pass.setVertexBuffer(0, mesh.positionBuffer);
    pass.setVertexBuffer(1, mesh.normalBuffer);
    pass.setVertexBuffer(2, mesh.uvBuffer);
    pass.setBindGroup(0, bindGroup);
    pass.draw(mesh.vertexCount, 1, 0, 0);
}

function render(timeMs) {
    checkResult(HK.HP_World_Step(worldId, 1 / 60), 'HP_World_Step');

    for (const item of cones) {
        const pResult = HK.HP_Body_GetPosition(item.body);
        checkResult(pResult[0], 'HP_Body_GetPosition');
        const p = pResult[1];
        if (p[1] < -10) {
            checkResult(HK.HP_Body_SetPosition(item.body, randomConePosition(true)), 'HP_Body_SetPosition reset');
            checkResult(HK.HP_Body_SetOrientation(item.body, randomConeQuaternion()), 'HP_Body_SetOrientation reset');
            checkResult(HK.HP_Body_SetLinearVelocity(item.body, [0, 0, 0]), 'HP_Body_SetLinearVelocity reset');
            checkResult(HK.HP_Body_SetAngularVelocity(item.body, [0, 0, 0]), 'HP_Body_SetAngularVelocity reset');
        }
    }

    // Fixed view shared by the cone cells: eye (18, 20, 30) looking at the origin, 60 degree FOV.
    const eye = vec3.fromValues(18, 20, 30);
    mat4.lookAt(view, eye, [0, 0, 0], [0, 1, 0]);
    mat4.perspective(projection, Math.PI / 3, canvas.width / canvas.height, 0.1, 150);
    mat4.multiply(viewProj, projection, view);

    mat4.fromRotationTranslationScale(model, rotationIdentity, ground.pos, ground.size);
    setLineSlot(0, viewProj, model, 0, 1, 0, 1);
    for (let i = 0; i < basketWalls.length; i++) {
        const wall = basketWalls[i];
        mat4.fromRotationTranslationScale(model, rotationIdentity, wall.pos, wall.size);
        setLineSlot(i + 1, viewProj, model, 0, 1, 0, 1);
    }
    for (let i = 0; i < cones.length; i++) {
        const item = cones[i];
        const pResult = HK.HP_Body_GetPosition(item.body);
        const qResult = HK.HP_Body_GetOrientation(item.body);
        const rotation = quat.fromValues(qResult[1][0], qResult[1][1], qResult[1][2], qResult[1][3]);
        mat4.fromRotationTranslationScale(model, rotation, pResult[1], [item.radius, item.height, item.radius]);
        setLineSlot(NUM_WALLS + 1 + i, viewProj, model, 1, 1, 0, 1);
    }
    device.queue.writeBuffer(lineUniformBuffer, 0, lineUniformData);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
        colorAttachments: [{
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0.24, g: 0.25, b: 0.28, a: 1.0 },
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

    mat4.fromRotationTranslationScale(model, rotationIdentity, ground.pos, ground.size);
    writeUniforms(staticRenderItems[0].uniformBuffer, [0.22, 0.22, 0.24, 1.0]);
    drawMesh(pass, cubeMesh, staticRenderItems[0].bindGroup);

    for (let i = 0; i < cones.length; i++) {
        const item = cones[i];
        const renderItem = coneRenderItems[i];
        const pResult = HK.HP_Body_GetPosition(item.body);
        checkResult(pResult[0], 'HP_Body_GetPosition render');
        const qResult = HK.HP_Body_GetOrientation(item.body);
        checkResult(qResult[0], 'HP_Body_GetOrientation render');
        const p = pResult[1];
        const q = qResult[1];
        const rotation = quat.fromValues(q[0], q[1], q[2], q[3]);
        const s = vec3.fromValues(item.radius, item.height, item.radius);
        const tr = vec3.fromValues(p[0], p[1], p[2]);
        mat4.fromRotationTranslationScale(model, rotation, tr, s);
        writeUniforms(renderItem.uniformBuffer, [1, 1, 1, 1.0]);
        drawMesh(pass, coneMesh, renderItem.bindGroup);
    }

    for (let i = 0; i < basketWalls.length; i++) {
        const wall = basketWalls[i];
        const renderItem = staticRenderItems[i + 1];
        const wallPos = [wall.pos[0], wall.pos[1] + WALL_RENDER_Y_OFFSET, wall.pos[2]];
        mat4.fromRotationTranslationScale(model, rotationIdentity, wallPos, wall.size);
        writeUniforms(renderItem.uniformBuffer, [0.25, 0.28, 0.3, 0.28]);
        drawMesh(pass, cubeMesh, renderItem.bindGroup);
    }

    if (showWireframe) {
pass.setPipeline(linePipeline);
    pass.setVertexBuffer(0, debugBoxVertexBuffer);
    pass.setIndexBuffer(debugBoxIndexBuffer, 'uint16');
    for (let i = 0; i <= NUM_WALLS; i++) {
        pass.setBindGroup(0, lineBindGroup, [i * LINE_ALIGN]);
        pass.drawIndexed(debugBoxIndexCount);
    }
    pass.setVertexBuffer(0, debugConeVertexBuffer);
    pass.setIndexBuffer(debugConeIndexBuffer, 'uint16');
    for (let i = 0; i < cones.length; i++) {
        pass.setBindGroup(0, lineBindGroup, [(NUM_WALLS + 1 + i) * LINE_ALIGN]);
        pass.drawIndexed(debugConeIndexCount);
    }

    }

    pass.end();
    device.queue.submit([encoder.finish()]);

    requestAnimationFrame(render);
}

async function main() {
    canvas = document.getElementById('c');

    if (!navigator.gpu) {
        throw new Error('WebGPU is not supported in this browser.');
    }

    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
        throw new Error('Failed to get GPU adapter.');
    }

    device = await adapter.requestDevice();
    context = canvas.getContext('webgpu');
    format = navigator.gpu.getPreferredCanvasFormat();

    coneMesh = createMesh(generateConeMesh(56));
    cubeMesh = createMesh(generateCubeMesh());

    const vs = device.createShaderModule({ code: document.getElementById('vs').textContent });
    const fs = device.createShaderModule({ code: document.getElementById('fs').textContent });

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
            targets: [{
                format,
                blend: {
                    color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
                    alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }
                }
            }]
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
        mipmapFilter: 'linear'
    });

    const coneTexture = await loadTexture(CONE_TEXTURE);
    coneTextureView = coneTexture.createView();
    whiteTextureView = createSolidTextureView(255, 255, 255, 255);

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

    const boxLineVerts = new Float32Array([
        -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5,  0.5, -0.5,  -0.5,  0.5, -0.5,
        -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5
    ]);
    const boxLineIndices = new Uint16Array([0,1, 1,2, 2,3, 3,0, 4,5, 5,6, 6,7, 7,4, 0,4, 1,5, 2,6, 3,7]);
    debugBoxIndexCount = boxLineIndices.length;
    debugBoxVertexBuffer = device.createBuffer({ size: boxLineVerts.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(debugBoxVertexBuffer, 0, boxLineVerts);
    debugBoxIndexBuffer = device.createBuffer({ size: boxLineIndices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(debugBoxIndexBuffer, 0, boxLineIndices);

    const CONE_SEGS = 16;
    const coneLineVerts = [];
    for (let i = 0; i < CONE_SEGS; i++) {
        const a = (i / CONE_SEGS) * Math.PI * 2;
        coneLineVerts.push(Math.cos(a), -0.5, Math.sin(a));
    }
    coneLineVerts.push(0, 0.5, 0);
    const coneLineIndices = [];
    for (let i = 0; i < CONE_SEGS; i++) coneLineIndices.push(i, (i + 1) % CONE_SEGS);
    for (let i = 0; i < 8; i++) coneLineIndices.push(i * 2, CONE_SEGS);
    const coneLineVertsF32 = new Float32Array(coneLineVerts);
    const coneLineIndicesU16 = new Uint16Array(coneLineIndices);
    debugConeIndexCount = coneLineIndicesU16.length;
    debugConeVertexBuffer = device.createBuffer({ size: coneLineVertsF32.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(debugConeVertexBuffer, 0, coneLineVertsF32);
    debugConeIndexBuffer = device.createBuffer({ size: coneLineIndicesU16.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(debugConeIndexBuffer, 0, coneLineIndicesU16);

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


    HK = await HavokPhysics();
    initPhysics();
    initRenderItems();
    requestAnimationFrame(render);
}

main().catch((err) => {
    console.error(err);
    // No console on a phone: say on the page why nothing is drawn.
    const hint = document.getElementById('hint');
    hint.textContent = err.message;
    hint.style.cssText = 'font: 32px sans-serif; color: #f88; background: #000;';
});
