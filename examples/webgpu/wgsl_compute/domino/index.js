const computeShaderWGSL = document.getElementById('cs').textContent;
const vertexShaderWGSL = document.getElementById('vs').textContent;
const fragmentShaderWGSL = document.getElementById('fs').textContent;

const canvas = document.getElementById('c');

const GRID = 16;
const COUNT = GRID * GRID;
const INSTANCE_COUNT = COUNT + 1;
const STATE_FLOATS = 8;
const TEXTURE_GRASS = '../../../../assets/textures/grass.jpg';
const SUBSTEPS = 4;
const BW = 1.0;
const BH = 2.0;
const SPACING = 3.0;

let device, context, format, depthTexture;
let renderPipeline, computePipeline, wirePipeline;
let vertexBuffer, normalBuffer, indexBuffer, indexCount;
let wireVertexBuffer, wireIndexBuffer, wireIndexCount;
let cameraBuffer, stateBuffer, colorBuffer, simParamsBuffer;
let renderBindGroup, computeBindGroup, wireBindGroup;
let showWireframe = true;
let lastTime = -1;

const projectionMatrix = new Float32Array(16);
const viewMatrix = new Float32Array(16);
const viewProjectionMatrix = new Float32Array(16);

const sprite = [
    0,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,
    0,0,0,0,0,0,2,2,2,2,2,0,0,1,1,1,
    0,0,0,0,0,2,2,2,2,2,2,2,2,2,1,1,
    0,0,0,0,0,3,3,3,1,1,3,1,0,2,2,2,
    0,0,0,0,3,1,3,1,1,1,3,1,1,2,2,2,
    0,0,0,0,3,1,3,3,1,1,1,3,1,1,1,2,
    0,0,0,0,3,3,1,1,1,1,3,3,3,3,2,0,
    0,0,0,0,0,0,1,1,1,1,1,1,1,2,0,0,
    0,0,2,2,2,2,2,4,2,2,2,4,2,0,0,0,
    0,2,2,2,2,2,2,2,4,2,2,2,4,0,0,3,
    1,1,2,2,2,2,2,2,4,4,4,4,4,0,0,3,
    1,1,1,0,4,4,2,4,4,5,4,4,5,4,3,3,
    0,1,0,3,4,4,4,4,4,4,4,4,4,4,3,3,
    0,0,3,3,3,4,4,4,4,4,4,4,4,4,3,3,
    0,3,3,3,4,4,4,4,4,4,4,0,0,0,0,0,
    0,3,0,0,4,4,4,4,0,0,0,0,0,0,0,0,
];

// The reference's picture colours.
const palette = [
    [0xdc / 255, 0xaa / 255, 0x6b / 255, 1],
    [1.0, 0xcc / 255, 0xcc / 255, 1],
    [1.0, 0.0, 0.0, 1],
    [0x80 / 255, 0.0, 0.0, 1],
    [0.0, 0.0, 1.0, 1],
    [1.0, 1.0, 0.0, 1],
];

function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';

    context.configure({ device, format, alphaMode: 'opaque' });

    depthTexture = device.createTexture({
        size: { width: canvas.width, height: canvas.height },
        format: 'depth24plus',
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
}

function createBoxGeometry() {
    const positions = new Float32Array([
        -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
         0.5,-0.5,-0.5, -0.5,-0.5,-0.5, -0.5, 0.5,-0.5,  0.5, 0.5,-0.5,
        -0.5,-0.5,-0.5, -0.5,-0.5, 0.5, -0.5, 0.5, 0.5, -0.5, 0.5,-0.5,
         0.5,-0.5, 0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5,  0.5, 0.5, 0.5,
        -0.5, 0.5, 0.5,  0.5, 0.5, 0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
        -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5,-0.5, 0.5, -0.5,-0.5, 0.5,
    ]);
    const normals = new Float32Array([
         0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
         0, 0,-1,  0, 0,-1,  0, 0,-1,  0, 0,-1,
        -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
         1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
         0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
         0,-1, 0,  0,-1, 0,  0,-1, 0,  0,-1, 0,
    ]);
    const indices = new Uint16Array([
         0, 1, 2,  0, 2, 3,   4, 5, 6,  4, 6, 7,
         8, 9,10,  8,10,11,  12,13,14, 12,14,15,
        16,17,18, 16,18,19,  20,21,22, 20,22,23,
    ]);

    vertexBuffer = device.createBuffer({ size: positions.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    normalBuffer = device.createBuffer({ size: normals.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    indexBuffer = device.createBuffer({ size: indices.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(vertexBuffer, 0, positions);
    device.queue.writeBuffer(normalBuffer, 0, normals);
    device.queue.writeBuffer(indexBuffer, 0, indices);
    indexCount = indices.length;
}

// The 12 edges of the unit box, for the collider outline.
function createWireframeGeometry() {
    const corners = new Float32Array([
        -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5,
        -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
    ]);
    const edges = new Uint16Array([
        0,1, 1,2, 2,3, 3,0,  4,5, 5,6, 6,7, 7,4,  0,4, 1,5, 2,6, 3,7,
    ]);
    wireVertexBuffer = device.createBuffer({ size: corners.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    wireIndexBuffer = device.createBuffer({ size: edges.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(wireVertexBuffer, 0, corners);
    device.queue.writeBuffer(wireIndexBuffer, 0, edges);
    wireIndexCount = edges.length;
}

function createInitialStates() {
    const states = new Float32Array(INSTANCE_COUNT * STATE_FLOATS);
    for (let i = 0; i < COUNT; i++) {
        const col = Math.floor(i / GRID);
        const row = i % GRID;
        const base = i * STATE_FLOATS;
        states[base + 0] = (col - (GRID - 1) * 0.5) * SPACING;
        states[base + 1] = BH;
        states[base + 2] = ((GRID - 1) * 0.5 - row) * SPACING;
        states[base + 4] = row === 0 ? -0.18 : 0.0;
        states[base + 5] = row === 0 ? -1.6 : 0.0;
        states[base + 6] = row === 0 ? 1.0 : 0.0;
    }
    return states;
}

function createColors() {
    const colors = new Float32Array(INSTANCE_COUNT * 4);
    for (let i = 0; i < COUNT; i++) {
        colors.set(palette[sprite[i]], i * 4);
    }
    colors.set([1.0, 1.0, 1.0, 1.0], COUNT * 4); // the ground: the grass picture as it is
    return colors;
}

function writeCamera() {
    // Reference view (eye 10 up / 30 back from a target just off the layout centre) in this cell's units;
    // the chains run along -z, so the camera sits to the side.
    const eye = [57, 23.6, 2.5];
    mat4Perspective(projectionMatrix, 0.8, canvas.width / canvas.height, 0.1, 200);
    mat4LookAt(viewMatrix, eye, [-3, 3.6, 2.5], [0, 1, 0]);
    mat4Multiply(viewProjectionMatrix, projectionMatrix, viewMatrix);
    device.queue.writeBuffer(cameraBuffer, 0, viewProjectionMatrix);
}

function frame(timeMs) {
    if (lastTime < 0) {
        lastTime = timeMs;
    }
    const dt = Math.min((timeMs - lastTime) / 1000, 1 / 30);
    lastTime = timeMs;

    writeCamera();
    device.queue.writeBuffer(simParamsBuffer, 0, new Float32Array([dt / SUBSTEPS, 9.81, 0.992, 0]));

    const encoder = device.createCommandEncoder();
    for (let s = 0; s < SUBSTEPS; s++) {
        const computePass = encoder.beginComputePass();
        computePass.setPipeline(computePipeline);
        computePass.setBindGroup(0, computeBindGroup);
        computePass.dispatchWorkgroups(Math.ceil(COUNT / 64));
        computePass.end();
    }

    const renderPass = encoder.beginRenderPass({
        colorAttachments: [{
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0x33 / 255, g: 0x33 / 255, b: 0x4b / 255, a: 1.0 }, // Babylon's default #33334b
            loadOp: 'clear',
            storeOp: 'store',
        }],
        depthStencilAttachment: {
            view: depthTexture.createView(),
            depthClearValue: 1.0,
            depthLoadOp: 'clear',
            depthStoreOp: 'store',
        },
    });

    renderPass.setPipeline(renderPipeline);
    renderPass.setVertexBuffer(0, vertexBuffer);
    renderPass.setVertexBuffer(1, normalBuffer);
    renderPass.setIndexBuffer(indexBuffer, 'uint16');
    renderPass.setBindGroup(0, renderBindGroup);
    renderPass.drawIndexed(indexCount, INSTANCE_COUNT);

    if (showWireframe) {
        renderPass.setPipeline(wirePipeline);
        renderPass.setVertexBuffer(0, wireVertexBuffer);
        renderPass.setIndexBuffer(wireIndexBuffer, 'uint16');
        renderPass.setBindGroup(0, wireBindGroup);
        renderPass.drawIndexed(wireIndexCount, INSTANCE_COUNT);
    }
    renderPass.end();

    device.queue.submit([encoder.finish()]);
    requestAnimationFrame(frame);
}

async function init() {
    if (!navigator.gpu) throw new Error('WebGPU not supported.');
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) throw new Error('No GPU adapter found.');
    device = await adapter.requestDevice();
    context = canvas.getContext('webgpu');
    format = navigator.gpu.getPreferredCanvasFormat();

    createBoxGeometry();
    createWireframeGeometry();

    stateBuffer = device.createBuffer({
        size: INSTANCE_COUNT * STATE_FLOATS * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        mappedAtCreation: true,
    });
    new Float32Array(stateBuffer.getMappedRange()).set(createInitialStates());
    stateBuffer.unmap();

    colorBuffer = device.createBuffer({
        size: INSTANCE_COUNT * 4 * 4,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        mappedAtCreation: true,
    });
    new Float32Array(colorBuffer.getMappedRange()).set(createColors());
    colorBuffer.unmap();

    cameraBuffer = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    simParamsBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    const grassTexture = await loadTexture(TEXTURE_GRASS);
    const grassSampler = device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        mipmapFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
    });

    renderPipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: {
            module: device.createShaderModule({ code: vertexShaderWGSL }),
            entryPoint: 'main',
            buffers: [
                { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
                { arrayStride: 12, attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x3' }] },
            ],
        },
        fragment: {
            module: device.createShaderModule({ code: fragmentShaderWGSL }),
            entryPoint: 'main',
            targets: [{ format }],
        },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
    });

    computePipeline = device.createComputePipeline({
        layout: 'auto',
        compute: {
            module: device.createShaderModule({ code: computeShaderWGSL }),
            entryPoint: 'main',
        },
    });

    wirePipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: {
            module: device.createShaderModule({ code: document.getElementById('wvs').textContent }),
            entryPoint: 'main',
            buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
        },
        fragment: {
            module: device.createShaderModule({ code: document.getElementById('wfs').textContent }),
            entryPoint: 'main',
            targets: [{ format }],
        },
        primitive: { topology: 'line-list' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal' },
    });

    renderBindGroup = device.createBindGroup({
        layout: renderPipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: cameraBuffer } },
            { binding: 1, resource: { buffer: stateBuffer } },
            { binding: 2, resource: { buffer: colorBuffer } },
            { binding: 3, resource: grassSampler },
            { binding: 4, resource: grassTexture.createView() },
        ],
    });

    wireBindGroup = device.createBindGroup({
        layout: wirePipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: cameraBuffer } },
            { binding: 1, resource: { buffer: stateBuffer } },
        ],
    });

    computeBindGroup = device.createBindGroup({
        layout: computePipeline.getBindGroupLayout(0),
        entries: [
            { binding: 0, resource: { buffer: stateBuffer } },
            { binding: 1, resource: { buffer: simParamsBuffer } },
        ],
    });

    resize();
    window.addEventListener('resize', resize);

    requestAnimationFrame(frame);
}

async function loadTexture(url) {
    const response = await fetch(url);
    const bitmap = await createImageBitmap(await response.blob());
    const texture = device.createTexture({
        size: [bitmap.width, bitmap.height],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
    device.queue.copyExternalImageToTexture({ source: bitmap }, { texture }, [bitmap.width, bitmap.height]);
    return texture;
}

function mat4Perspective(out, fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) / (near - far);
    out[11] = -1;
    out[14] = (2 * far * near) / (near - far);
}

function mat4LookAt(out, eye, center, up) {
    let zx = eye[0] - center[0];
    let zy = eye[1] - center[1];
    let zz = eye[2] - center[2];
    let len = Math.hypot(zx, zy, zz);
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz);
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
    out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
    out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
    out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
    out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
    out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
    out[15] = 1;
}

function mat4Multiply(out, a, b) {
    for (let c = 0; c < 4; c++) {
        for (let r = 0; r < 4; r++) {
            out[c * 4 + r] =
                a[0 * 4 + r] * b[c * 4 + 0] +
                a[1 * 4 + r] * b[c * 4 + 1] +
                a[2 * 4 + r] * b[c * 4 + 2] +
                a[3 * 4 + r] * b[c * 4 + 3];
        }
    }
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
}

window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});

init().catch((err) => {
    console.error(err);
    // No console on a phone: say on the page why nothing is drawn.
    const hint = document.getElementById('hint');
    hint.textContent = err.message;
    hint.style.cssText = 'font: 32px sans-serif; color: #f88; background: #000;';
});
