const HAVOK_WASM_URL = 'https://cx20.github.io/gltf-test/libs/babylonjs/dev/HavokPhysics.wasm';
const vertexShaderWGSL = document.getElementById('vs').textContent;
const fragmentShaderWGSL = document.getElementById('fs').textContent;

const canvas = document.getElementById('c');
const IDENTITY_QUATERNION = [0, 0, 0, 1];

let HK;
let worldId;
let cubeBodyId;

let device;
let context;
let format;
let pipeline;
let depthTexture;

let vertexBuffer;
let uvBuffer;
let indexBuffer;
let indexCount = 0;

let textureView;
let sampler;

let groundUniformBuffer;
let cubeUniformBuffer;
let groundBindGroup;
let cubeBindGroup;

let linePipeline;
let showWireframe = true;
let debugBoxVertexBuffer;
let debugBoxIndexBuffer;
let debugBoxIndexCount = 0;
let lineUniformBuffer;
let lineBindGroup;
const LINE_ALIGN = 256;
const LINE_STRUCT_SIZE = 144;

const projectionMatrix = mat4.create();
const viewMatrix = mat4.create();
const modelMatrix = mat4.create();
const viewProjectionMatrix = mat4.create();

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
        }
    }

    throw new Error(label + ' failed with code: ' + String(result));
}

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

function createBoxGeometry() {
    const positions = new Float32Array([
        -0.5, -0.5, 0.5,
         0.5, -0.5, 0.5,
         0.5, 0.5, 0.5,
        -0.5, 0.5, 0.5,

         0.5, -0.5, -0.5,
        -0.5, -0.5, -0.5,
        -0.5, 0.5, -0.5,
         0.5, 0.5, -0.5,

        -0.5, -0.5, -0.5,
        -0.5, -0.5, 0.5,
        -0.5, 0.5, 0.5,
        -0.5, 0.5, -0.5,

         0.5, -0.5, 0.5,
         0.5, -0.5, -0.5,
         0.5, 0.5, -0.5,
         0.5, 0.5, 0.5,

        -0.5, 0.5, 0.5,
         0.5, 0.5, 0.5,
         0.5, 0.5, -0.5,
        -0.5, 0.5, -0.5,

        -0.5, -0.5, -0.5,
         0.5, -0.5, -0.5,
         0.5, -0.5, 0.5,
        -0.5, -0.5, 0.5
    ]);

    // Top face (fifth row): turned a quarter, so the frog on the ground lies head to the left as seen
    // from the camera, as in the Babylon.js reference.
    const uvs = new Float32Array([
        0, 0, 1, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 1,
        0, 0, 1, 0, 1, 1, 0, 1,
        0, 1, 0, 0, 1, 0, 1, 1,
        0, 0, 1, 0, 1, 1, 0, 1
    ]);

    const indices = new Uint16Array([
         0,  1,  2,  0,  2,  3,
         4,  5,  6,  4,  6,  7,
         8,  9, 10,  8, 10, 11,
        12, 13, 14, 12, 14, 15,
        16, 17, 18, 16, 18, 19,
        20, 21, 22, 20, 22, 23
    ]);

    vertexBuffer = device.createBuffer({
        size: positions.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(vertexBuffer, 0, positions);

    uvBuffer = device.createBuffer({
        size: uvs.byteLength,
        usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(uvBuffer, 0, uvs);

    indexBuffer = device.createBuffer({
        size: indices.byteLength,
        usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(indexBuffer, 0, indices);

    indexCount = indices.length;
}

async function createTextureFromImage(src) {
    const img = document.createElement('img');
    img.src = src;
    await img.decode();
    const imageBitmap = await createImageBitmap(img);

    const texture = device.createTexture({
        size: [imageBitmap.width, imageBitmap.height, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
    });

    device.queue.copyExternalImageToTexture(
        { source: imageBitmap, flipY: true }, // v = 1 is the top of the picture, as in the WebGL cells
        { texture },
        [imageBitmap.width, imageBitmap.height, 1]
    );

    return texture;
}

function writeLineUniform(slotIndex, vpMatrix, modelMat, color) {
    const data = new Float32Array(LINE_ALIGN / 4);
    data.set(vpMatrix, 0);
    data.set(modelMat, 16);
    data[32] = color[0]; data[33] = color[1]; data[34] = color[2]; data[35] = color[3];
    device.queue.writeBuffer(lineUniformBuffer, slotIndex * LINE_ALIGN, data);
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

    const groundShapeResult = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [20, 0.1, 20]);
    checkResult(groundShapeResult[0], 'HP_Shape_CreateBox (ground)');
    const groundShapeId = groundShapeResult[1];
    // Materials as in the reference, with the combine modes of Babylon's HavokPlugin.
    HK.HP_Shape_SetMaterial(groundShapeId, [0.1, 0.1, 0.1, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);

    const cubeShapeResult = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [5, 5, 5]);
    checkResult(cubeShapeResult[0], 'HP_Shape_CreateBox (cube)');
    const cubeShapeId = cubeShapeResult[1];

    HK.HP_Shape_SetMaterial(cubeShapeId, [0.2, 0.2, 0.5, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
    checkResult(HK.HP_Shape_SetDensity(cubeShapeId, 1 / 125), 'HP_Shape_SetDensity'); // mass 1

    createBody(groundShapeId, HK.MotionType.STATIC, [0, -2, 0], IDENTITY_QUATERNION, false);

    // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
    // this right-handed frame, the angle about x is negative.
    const cubeTilt = [-0.0868241, 0.0075961, 0.0868241, 0.9924039];
    cubeBodyId = createBody(
        cubeShapeId,
        HK.MotionType.DYNAMIC,
        [0, 10, 0],
        cubeTilt,
        true
    );
}

function createModelUniformData(position, rotation, scale) {
    mat4.fromRotationTranslationScale(modelMatrix, rotation, position, scale);
    const data = new Float32Array(32);
    data.set(viewProjectionMatrix, 0);
    data.set(modelMatrix, 16);
    return data;
}

function updateCubeReset() {
    const positionResult = HK.HP_Body_GetPosition(cubeBodyId);
    checkResult(positionResult[0], 'HP_Body_GetPosition');
    const position = positionResult[1];

    if (position[1] < -30) {
        checkResult(HK.HP_Body_SetPosition(cubeBodyId, [0, 10, 0]), 'HP_Body_SetPosition reset');
        checkResult(HK.HP_Body_SetOrientation(cubeBodyId, IDENTITY_QUATERNION), 'HP_Body_SetOrientation reset');
        checkResult(HK.HP_Body_SetLinearVelocity(cubeBodyId, [0, 0, 0]), 'HP_Body_SetLinearVelocity reset');
        checkResult(HK.HP_Body_SetAngularVelocity(cubeBodyId, [0, 0, 0]), 'HP_Body_SetAngularVelocity reset');
    }
}

function render(timeMs) {
    checkResult(HK.HP_World_Step(worldId, 1 / 60), 'HP_World_Step');
    updateCubeReset();

    const t = timeMs * 0.001;
    // Fixed reference view: eye 2 above and 20 in front of the origin, 0.8 rad vertical FOV.
    const eye = [0, 2, 20];

    mat4.perspective(projectionMatrix, 0.8, canvas.width / canvas.height, 0.1, 200.0);
    mat4.lookAt(viewMatrix, eye, [0, 0, 0], [0, 1, 0]);
    mat4.multiply(viewProjectionMatrix, projectionMatrix, viewMatrix);

    const groundData = createModelUniformData([0, -2, 0], IDENTITY_QUATERNION, [20, 0.1, 20]);
    device.queue.writeBuffer(groundUniformBuffer, 0, groundData);

    const cubePositionResult = HK.HP_Body_GetPosition(cubeBodyId);
    checkResult(cubePositionResult[0], 'HP_Body_GetPosition draw');
    const cubeRotationResult = HK.HP_Body_GetOrientation(cubeBodyId);
    checkResult(cubeRotationResult[0], 'HP_Body_GetOrientation draw');

    const cubeData = createModelUniformData(cubePositionResult[1], cubeRotationResult[1], [5, 5, 5]);
    device.queue.writeBuffer(cubeUniformBuffer, 0, cubeData);

    mat4.fromRotationTranslationScale(modelMatrix, IDENTITY_QUATERNION, [0, -2, 0], [20, 0.1, 20]);
    writeLineUniform(0, viewProjectionMatrix, modelMatrix, [0, 1, 0, 1]);
    mat4.fromRotationTranslationScale(modelMatrix, cubeRotationResult[1], cubePositionResult[1], [5, 5, 5]);
    writeLineUniform(1, viewProjectionMatrix, modelMatrix, [1, 1, 0, 1]);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
        colorAttachments: [{
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 1, g: 1, b: 1, a: 1 },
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
    pass.setVertexBuffer(0, vertexBuffer);
    pass.setVertexBuffer(1, uvBuffer);
    pass.setIndexBuffer(indexBuffer, 'uint16');

    pass.setBindGroup(0, groundBindGroup);
    pass.drawIndexed(indexCount, 1, 0, 0, 0);

    pass.setBindGroup(0, cubeBindGroup);
    pass.drawIndexed(indexCount, 1, 0, 0, 0);

    if (showWireframe) {
pass.setPipeline(linePipeline);
    pass.setVertexBuffer(0, debugBoxVertexBuffer);
    pass.setIndexBuffer(debugBoxIndexBuffer, 'uint16');
    pass.setBindGroup(0, lineBindGroup, [0 * LINE_ALIGN]);
    pass.drawIndexed(debugBoxIndexCount);
    pass.setBindGroup(0, lineBindGroup, [1 * LINE_ALIGN]);
    pass.drawIndexed(debugBoxIndexCount);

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
                { arrayStride: 8, attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x2' }] }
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

    const lineVsModule = device.createShaderModule({ code: document.getElementById('vs-line').textContent });
    const lineFsModule = device.createShaderModule({ code: document.getElementById('fs-line').textContent });
    const lineBindGroupLayout = device.createBindGroupLayout({
        entries: [{
            binding: 0,
            visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
            buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: LINE_STRUCT_SIZE }
        }]
    });
    linePipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [lineBindGroupLayout] }),
        vertex: {
            module: lineVsModule,
            entryPoint: 'main',
            buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }]
        },
        fragment: { module: lineFsModule, entryPoint: 'main', targets: [{ format }] },
        primitive: { topology: 'line-list', cullMode: 'none' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' }
    });

    const boxPositions = new Float32Array([
        -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
        -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5
    ]);
    const boxIndices = new Uint16Array([0,1,1,2,2,3,3,0, 4,5,5,6,6,7,7,4, 0,4,1,5,2,6,3,7]);
    debugBoxVertexBuffer = device.createBuffer({ size: boxPositions.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(debugBoxVertexBuffer, 0, boxPositions);
    debugBoxIndexBuffer = device.createBuffer({ size: boxIndices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(debugBoxIndexBuffer, 0, boxIndices);
    debugBoxIndexCount = boxIndices.length;

    lineUniformBuffer = device.createBuffer({ size: 2 * LINE_ALIGN, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    lineBindGroup = device.createBindGroup({
        layout: lineBindGroupLayout,
        entries: [{ binding: 0, resource: { buffer: lineUniformBuffer, size: LINE_STRUCT_SIZE } }]
    });

    createBoxGeometry();

    const tex = await createTextureFromImage('../../../../assets/textures/frog.jpg');
    textureView = tex.createView();

    sampler = device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear'
    });

    groundUniformBuffer = device.createBuffer({
        size: 128,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });
    cubeUniformBuffer = device.createBuffer({
        size: 128,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    });

    groundBindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: groundUniformBuffer } },
            { binding: 1, resource: sampler },
            { binding: 2, resource: textureView }
        ]
    });

    cubeBindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: cubeUniformBuffer } },
            { binding: 1, resource: sampler },
            { binding: 2, resource: textureView }
        ]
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
    hint.style.cssText = 'font: 32px sans-serif; color: #f88; background: #000;';
});
