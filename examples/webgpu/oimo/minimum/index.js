const vertexShaderWGSL = document.getElementById('vs').textContent;
let showWireframe = true;
const fragmentShaderWGSL = document.getElementById('fs').textContent;

let canvas;
let device;
let ctx;
let pipeline;
let vertexBuffer;
let texCoordBuffer;
let indexBuffer;
let indexNum;
let groundUniformBuffer;
let groundBindGroup;
let boxUniformBuffer;
let boxBindGroup;
let depthTexture;
let projectionMatrix;
let world;
let groundBody;
let boxBody;
let angle = 0;
let format;
let linePipeline, lineVtxBuf, lineIdxBuf, lineUniformBuf, lineBG;
const LINE_STRUCT_SIZE = 144, LINE_ALIGN = 256;
const BOX_WIRE_VERTS = new Float32Array([
    -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
    -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5
]);
const BOX_WIRE_INDICES = new Uint16Array([0,1, 1,2, 2,3, 3,0, 4,5, 5,6, 6,7, 7,4, 0,4, 1,5, 2,6, 3,7]);
const lineUniformData = new Float32Array(LINE_ALIGN / 4 * 2);

function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
}

function setProjection() {
    mat4.perspective(projectionMatrix, 0.8, canvas.width / canvas.height, 0.1, 1000.0);
}

function createDepthTexture() {
    return device.createTexture({
        size: { width: canvas.width, height: canvas.height, depthOrArrayLayers: 1 },
        format: 'depth24plus-stencil8',
        usage: GPUTextureUsage.RENDER_ATTACHMENT
    });
}

async function init() {
    canvas = document.getElementById('c');
    resizeCanvas();
    window.addEventListener('resize', () => {
        resizeCanvas();
        if (!depthTexture) return; // still starting: the set-up below uses the new size
        depthTexture.destroy();
        depthTexture = createDepthTexture();
        setProjection();
    });

    const gpu = navigator['gpu'];
    if (!gpu) {
        throw new Error('WebGPU is not supported in this browser.');
    }

    const adapter = await gpu.requestAdapter();
    if (!adapter) {
        throw new Error('Failed to get GPU adapter.');
    }

    device = await adapter.requestDevice();

    // Setup context
    ctx = canvas.getContext('webgpu');
    format = gpu.getPreferredCanvasFormat();
    ctx.configure({
        device: device,
        format: format,
        alphaMode: 'opaque'
    });

    // Setup matrices
    projectionMatrix = mat4.create();

    // Create shaders
    const vShaderModule = device.createShaderModule({ code: vertexShaderWGSL });
    const fShaderModule = device.createShaderModule({ code: fragmentShaderWGSL });

    // Cube geometry
    const positions = [
        // Front face
        -0.5, -0.5,  0.5,
         0.5, -0.5,  0.5,
         0.5,  0.5,  0.5,
        -0.5,  0.5,  0.5,
        // Back face
        -0.5, -0.5, -0.5,
         0.5, -0.5, -0.5,
         0.5,  0.5, -0.5,
        -0.5,  0.5, -0.5,
        // Top face
         0.5,  0.5,  0.5,
        -0.5,  0.5,  0.5,
        -0.5,  0.5, -0.5,
         0.5,  0.5, -0.5,
        // Bottom face
        -0.5, -0.5,  0.5,
         0.5, -0.5,  0.5,
         0.5, -0.5, -0.5,
        -0.5, -0.5, -0.5,
        // Right face
         0.5, -0.5,  0.5,
         0.5,  0.5,  0.5,
         0.5,  0.5, -0.5,
         0.5, -0.5, -0.5,
        // Left face
        -0.5, -0.5,  0.5,
        -0.5,  0.5,  0.5,
        -0.5,  0.5, -0.5,
        -0.5, -0.5, -0.5
    ];

    // Top face (vertices 8-11): the frog on the ground lies head to the left as seen from the camera,
    // as in the Babylon.js reference.
    const textureCoords = [
        // Front face
        0.0, 0.0,
        1.0, 0.0,
        1.0, 1.0,
        0.0, 1.0,
        // Back face
        1.0, 0.0,
        1.0, 1.0,
        0.0, 1.0,
        0.0, 0.0,
        // Top face
        0.0, 0.0,
        0.0, 1.0,
        1.0, 1.0,
        1.0, 0.0,
        // Bottom face
        1.0, 1.0,
        0.0, 1.0,
        0.0, 0.0,
        1.0, 0.0,
        // Right face
        1.0, 0.0,
        1.0, 1.0,
        0.0, 1.0,
        0.0, 0.0,
        // Left face
        0.0, 0.0,
        1.0, 0.0,
        1.0, 1.0,
        0.0, 1.0
    ];

    const indices = [
         0,  1,  2,  0,  2,  3,
         4,  5,  6,  4,  6,  7,
         8,  9, 10,  8, 10, 11,
        12, 13, 14, 12, 14, 15,
        16, 17, 18, 16, 18, 19,
        20, 21, 22, 20, 22, 23
    ];

    vertexBuffer = makeVertexBuffer(new Float32Array(positions));
    texCoordBuffer = makeVertexBuffer(new Float32Array(textureCoords));
    indexBuffer = makeIndexBuffer(new Uint32Array(indices));
    indexNum = indices.length;

    // Create pipeline
    pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: {
            module: vShaderModule,
            entryPoint: 'main',
            buffers: [
                {
                    arrayStride: 3 * 4,
                    attributes: [
                        {
                            shaderLocation: 0,
                            offset: 0,
                            format: 'float32x3'
                        }
                    ]
                },
                {
                    arrayStride: 2 * 4,
                    attributes: [
                        {
                            shaderLocation: 1,
                            offset: 0,
                            format: 'float32x2'
                        }
                    ]
                }
            ]
        },
        fragment: {
            module: fShaderModule,
            entryPoint: 'main',
            targets: [
                {
                    format: format
                }
            ]
        },
        primitive: {
            topology: 'triangle-list'
        },
        depthStencil: {
            depthWriteEnabled: true,
            depthCompare: 'less',
            format: 'depth24plus-stencil8'
        }
    });

    // Create uniform buffers (one per object to avoid data races)
    const uniformBufferSize = 4 * 16;
    groundUniformBuffer = device.createBuffer({
        size: uniformBufferSize,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    boxUniformBuffer = device.createBuffer({
        size: uniformBufferSize,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });

    // Load texture
    const cubeTexture = await createTextureFromImage('../../../../assets/textures/frog.jpg');
    
    // Create sampler
    const sampler = device.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
    });

    groundBindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{
            binding: 0,
            resource: { buffer: groundUniformBuffer },
        }, {
            binding: 1,
            resource: sampler,
        }, {
            binding: 2,
            resource: cubeTexture.createView(),
        }],
    });

    boxBindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [{
            binding: 0,
            resource: { buffer: boxUniformBuffer },
        }, {
            binding: 1,
            resource: sampler,
        }, {
            binding: 2,
            resource: cubeTexture.createView(),
        }],
    });

    // Create depth texture
    depthTexture = createDepthTexture();
    setProjection();

    // Initialize physics
    initWorld();
    addGround();
    addBox();

    // Line pipeline for wireframe debug
    lineVtxBuf = device.createBuffer({ size: BOX_WIRE_VERTS.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(lineVtxBuf, 0, BOX_WIRE_VERTS);
    lineIdxBuf = device.createBuffer({ size: BOX_WIRE_INDICES.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(lineIdxBuf, 0, BOX_WIRE_INDICES);
    lineUniformBuf = device.createBuffer({ size: LINE_ALIGN * 2, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const lineBGLayout = device.createBindGroupLayout({
        entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
            buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: LINE_STRUCT_SIZE } }]
    });
    linePipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [lineBGLayout] }),
        vertex: { module: device.createShaderModule({ code: document.getElementById('vs-line').textContent }),
            entryPoint: 'main', buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }] },
        fragment: { module: device.createShaderModule({ code: document.getElementById('fs-line').textContent }),
            entryPoint: 'main', targets: [{ format }] },
        primitive: { topology: 'line-list' },
        depthStencil: { format: 'depth24plus-stencil8', depthWriteEnabled: true, depthCompare: 'less' }
    });
    lineBG = device.createBindGroup({
        layout: lineBGLayout,
        entries: [{ binding: 0, resource: { buffer: lineUniformBuf, size: LINE_STRUCT_SIZE } }]
    });

    // Start render loop
    requestAnimationFrame(render);
}

function initWorld() {
    world = new OIMO.World({
        timestep: 1 / 60,
        iterations: 8,
        broadphase: 2,
        worldscale: 1,
        random: true,
        info: false,
        gravity: [0, -9.81, 0]
    });
}

function addGround() {
    groundBody = world.add({
        type: 'box',
        size: [20, 0.1, 20],
        pos: [0, -2, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 0.1,
        restitution: 0.1
    });
}

function addBox() {
    boxBody = world.add({
        type: 'box',
        size: [5, 5, 5],
        pos: [0, 10, 0],
        rot: [-10, 0, 10], // the reference's 10 degree tilt, mirrored to a right-handed frame
        move: true,
        density: 1 / 125, // mass 1
        friction: 0.2,
        restitution: 0.5
    });
}

function makeVertexBuffer(data) {
    const buffer = device.createBuffer({
        size: data.byteLength,
        usage: GPUBufferUsage.VERTEX,
        mappedAtCreation: true
    });
    new Float32Array(buffer.getMappedRange()).set(data);
    buffer.unmap();
    return buffer;
}

function makeIndexBuffer(data) {
    const buffer = device.createBuffer({
        size: data.byteLength,
        usage: GPUBufferUsage.INDEX,
        mappedAtCreation: true
    });
    new Uint32Array(buffer.getMappedRange()).set(data);
    buffer.unmap();
    return buffer;
}

async function createTextureFromImage(src) {
    const img = document.createElement('img');
    img.src = src;
    await img.decode();
    const imageBitmap = await createImageBitmap(img);

    const texture = device.createTexture({
        size: [imageBitmap.width, imageBitmap.height, 1],
        format: 'rgba8unorm',
        usage:
            GPUTextureUsage.TEXTURE_BINDING |
            GPUTextureUsage.COPY_DST |
            GPUTextureUsage.RENDER_ATTACHMENT
    });
    // Upload the image bottom row first, so v = 1 is the top of the picture and the frog stands
    // upright on the cube's side faces.
    device.queue.copyExternalImageToTexture(
        { source: imageBitmap, flipY: true },
        { texture: texture },
        [imageBitmap.width, imageBitmap.height, 1]
    );
    return texture;
}

async function render() {
    world.step();

    // Calculate view matrix
    // Fixed reference view (eye (0, 2, 20) -> origin), 0.8 rad vertical FOV.
    const eyePos = vec3.fromValues(0, 2, 20);
    const centerPos = vec3.fromValues(0, 0, 0);
    const upVec = vec3.fromValues(0, 1, 0);

    const viewMatrix = mat4.create();
    mat4.lookAt(viewMatrix, eyePos, centerPos, upVec);

    const textureView = ctx.getCurrentTexture().createView();

    // Draw ground
    {
        const groundPosition = groundBody.getPosition();
        const groundRotation = groundBody.getQuaternion();
        const groundQuaternion = quat.fromValues(groundRotation.x, groundRotation.y, groundRotation.z, groundRotation.w);
        
        const groundWorldMatrix = mat4.create();
        const groundTranslation = vec3.fromValues(groundPosition.x, groundPosition.y, groundPosition.z);
        mat4.translate(groundWorldMatrix, groundWorldMatrix, groundTranslation);
        const groundRotationMatrix = mat4.create();
        mat4.fromQuat(groundRotationMatrix, groundQuaternion);
        mat4.multiply(groundWorldMatrix, groundWorldMatrix, groundRotationMatrix);
        mat4.scale(groundWorldMatrix, groundWorldMatrix, [20, 0.1, 20]);

        const groundMVPMatrix = mat4.create();
        mat4.multiply(groundMVPMatrix, projectionMatrix, viewMatrix);
        mat4.multiply(groundMVPMatrix, groundMVPMatrix, groundWorldMatrix);

        const groundMVP = new Float32Array(groundMVPMatrix);
        const commandEncoder = device.createCommandEncoder();
        device.queue.writeBuffer(groundUniformBuffer, 0, groundMVP);

        const renderPassDescriptor = {
            colorAttachments: [{
                view: textureView,
                loadOp: 'clear',
                clearValue: { r: 1, g: 1, b: 1, a: 1 },
                storeOp: 'store'
            }],
            depthStencilAttachment: {
                view: depthTexture.createView(),
                depthClearValue: 1.0,
                depthLoadOp: 'clear',
                depthStoreOp: 'store',
                stencilClearValue: 0,
                stencilLoadOp: 'clear',
                stencilStoreOp: 'store'
            }
        };

        const passEncoder = commandEncoder.beginRenderPass(renderPassDescriptor);
        passEncoder.setPipeline(pipeline);
        passEncoder.setVertexBuffer(0, vertexBuffer);
        passEncoder.setVertexBuffer(1, texCoordBuffer);
        passEncoder.setIndexBuffer(indexBuffer, 'uint32');
        passEncoder.setBindGroup(0, groundBindGroup);
        passEncoder.drawIndexed(indexNum, 1, 0, 0, 0);

        // Draw cube in the same render pass
        const boxPosition = boxBody.getPosition();
        const boxRotation = boxBody.getQuaternion();
        const boxQuaternion = quat.fromValues(boxRotation.x, boxRotation.y, boxRotation.z, boxRotation.w);

        const boxWorldMatrix = mat4.create();
        const boxTranslation = vec3.fromValues(boxPosition.x, boxPosition.y, boxPosition.z);
        mat4.translate(boxWorldMatrix, boxWorldMatrix, boxTranslation);
        const boxRotationMatrix = mat4.create();
        mat4.fromQuat(boxRotationMatrix, boxQuaternion);
        mat4.multiply(boxWorldMatrix, boxWorldMatrix, boxRotationMatrix);
        mat4.scale(boxWorldMatrix, boxWorldMatrix, [5, 5, 5]);

        const boxMVPMatrix = mat4.create();
        mat4.multiply(boxMVPMatrix, projectionMatrix, viewMatrix);
        mat4.multiply(boxMVPMatrix, boxMVPMatrix, boxWorldMatrix);

        device.queue.writeBuffer(boxUniformBuffer, 0, new Float32Array(boxMVPMatrix));

        passEncoder.setBindGroup(0, boxBindGroup);
        passEncoder.drawIndexed(indexNum, 1, 0, 0, 0);

        const lineVP = mat4.create();
        mat4.multiply(lineVP, projectionMatrix, viewMatrix);
        const gp = groundBody.getPosition(); const gr = groundBody.getQuaternion();
        const gm = mat4.create();
        mat4.fromRotationTranslationScale(gm, quat.fromValues(gr.x,gr.y,gr.z,gr.w), [gp.x,gp.y,gp.z], [20,0.1,20]);
        lineUniformData.set(lineVP, 0); lineUniformData.set(gm, 16);
        lineUniformData[32] = 0; lineUniformData[33] = 1; lineUniformData[34] = 0; lineUniformData[35] = 1;
        const bp = boxBody.getPosition(); const bq = boxBody.getQuaternion();
        const bm = mat4.create();
        mat4.fromRotationTranslationScale(bm, quat.fromValues(bq.x,bq.y,bq.z,bq.w), [bp.x,bp.y,bp.z], [5,5,5]);
        const s1 = LINE_ALIGN / 4;
        lineUniformData.set(lineVP, s1); lineUniformData.set(bm, s1 + 16);
        lineUniformData[s1+32] = 1; lineUniformData[s1+33] = 1; lineUniformData[s1+34] = 0; lineUniformData[s1+35] = 1;
        device.queue.writeBuffer(lineUniformBuf, 0, lineUniformData);
        if (showWireframe) {
        passEncoder.setPipeline(linePipeline);
        passEncoder.setVertexBuffer(0, lineVtxBuf);
        passEncoder.setIndexBuffer(lineIdxBuf, 'uint16');
        passEncoder.setBindGroup(0, lineBG, [0]);
        passEncoder.drawIndexed(24);
        passEncoder.setBindGroup(0, lineBG, [LINE_ALIGN]);
        passEncoder.drawIndexed(24);

        }
        passEncoder.end();
        device.queue.submit([commandEncoder.finish()]);
    }

    requestAnimationFrame(render);
}

init().catch((err) => {
    console.error(err);
    // No console on a phone: say on the page why nothing is drawn.
    const hint = document.getElementById('hint');
    hint.textContent = err.message;
    hint.style.cssText = 'font: 16px sans-serif; color: #f88; background: #000;';
});

window.addEventListener('keydown', event => {
    const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isWKey || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});