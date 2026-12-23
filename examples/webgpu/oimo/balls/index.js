import Module from 'https://esm.run/manifold-3d';
let showWireframe = true;
const { mat4, vec3, quat } = glMatrix;

const BALL_COUNT = 150;
const BASKET_HALF = 2.5;
const WALL_RENDER_Y_OFFSET = 0.03;
const TEXTURE_FILES = [
    '../../../../assets/textures/Basketball.jpg',
    '../../../../assets/textures/BeachBall.jpg',
    '../../../../assets/textures/Football.jpg',
    '../../../../assets/textures/Softball.jpg',
    '../../../../assets/textures/TennisBall.jpg'
];
const BALL_SIZE_SCALES = [1.0, 0.9, 1.0, 0.3, 0.3];

let canvas;
let device;
let context;
let format;
let pipeline;
let sampler;
let textureViews = [];
let whiteTextureView;
let grassTextureView;
let staticRenderItems = [];
let ballRenderItems = [];
let depthTexture;

let sphereMesh;
let cubeMesh;
let groundMesh;

let world;
let balls = [];
let ground;
let basketWalls = [];

const viewProj = mat4.create();
const projection = mat4.create();
const view = mat4.create();
const model = mat4.create();
const rotationIdentity = quat.create();

let linePipeline, lineVtxBuf, lineIdxBuf, sphWireVB, sphWireIB, sphWireCount, lineUniformBuf, lineBG;
const LINE_STRUCT_SIZE = 144, LINE_ALIGN = 256;
const BOX_WIRE_VERTS = new Float32Array([
    -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
    -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5
]);
const BOX_WIRE_INDICES = new Uint16Array([0,1, 1,2, 2,3, 3,0, 4,5, 5,6, 6,7, 7,4, 0,4, 1,5, 2,6, 3,7]);
const LINE_MAX = 1 + 4 + BALL_COUNT; // ground + walls + balls
const lineUniformData = new Float32Array(LINE_ALIGN / 4 * LINE_MAX);

function buildSphereWire() {
    const SEG = 32; const verts = []; const idx = [];
    for (let ring = 0; ring < 3; ring++) {
        const base = verts.length / 3;
        for (let i = 0; i < SEG; i++) {
            const a = (i / SEG) * Math.PI * 2;
            if (ring === 0) verts.push(Math.cos(a), Math.sin(a), 0);
            else if (ring === 1) verts.push(Math.cos(a), 0, Math.sin(a));
            else verts.push(0, Math.cos(a), Math.sin(a));
            idx.push(base + i, base + (i + 1) % SEG);
        }
    }
    const vd = new Float32Array(verts);
    const id = new Uint16Array(idx);
    sphWireVB = device.createBuffer({ size: vd.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(sphWireVB, 0, vd);
    sphWireIB = device.createBuffer({ size: id.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(sphWireIB, 0, id);
    sphWireCount = idx.length;
}

function sphericalUV(x, y, z) {
    const len = Math.hypot(x, y, z);
    if (len === 0) return [0.5, 0.5];
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const u = 0.5 - Math.atan2(nz, nx) / (2 * Math.PI);
    const v = 0.5 - Math.asin(Math.max(-1, Math.min(1, ny))) / Math.PI;
    return [u, v];
}

function boxUV(x, y, z) {
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    const az = Math.abs(z);
    if (ax >= ay && ax >= az) return [(z / ax + 1) / 2, (y / ax + 1) / 2];
    if (ay >= ax && ay >= az) return [(x / ay + 1) / 2, (z / ay + 1) / 2];
    return [(x / az + 1) / 2, (y / az + 1) / 2];
}

function fixSeamUVs(uv0, uv1, uv2) {
    let u0 = uv0[0], u1 = uv1[0], u2 = uv2[0];
    if (Math.abs(u0 - u1) > 0.5) { if (u0 < u1) u0 += 1.0; else u1 += 1.0; }
    if (Math.abs(u1 - u2) > 0.5) { if (u1 < u2) u1 += 1.0; else u2 += 1.0; }
    if (Math.abs(u0 - u2) > 0.5) { if (u0 < u2) u0 += 1.0; else u2 += 1.0; }
    return [[u0, uv0[1]], [u1, uv1[1]], [u2, uv2[1]]];
}

function manifoldToArrays(manifold, uvFunc, options = {}) {
    const mesh = manifold.getMesh();
    const vertProps = mesh.vertProperties;
    const triVerts = mesh.triVerts;
    const smoothSphere = !!options.smoothSphere;
    const fixSeam = !!options.fixSeam;

    const positions = [];
    const normals = [];
    const uvs = [];

    for (let i = 0; i < triVerts.length; i += 3) {
        const i0 = triVerts[i];
        const i1 = triVerts[i + 1];
        const i2 = triVerts[i + 2];

        const p0 = [vertProps[i0 * 3], vertProps[i0 * 3 + 1], vertProps[i0 * 3 + 2]];
        const p1 = [vertProps[i1 * 3], vertProps[i1 * 3 + 1], vertProps[i1 * 3 + 2]];
        const p2 = [vertProps[i2 * 3], vertProps[i2 * 3 + 1], vertProps[i2 * 3 + 2]];

        positions.push(...p0, ...p1, ...p2);

        if (smoothSphere) {
            const n0 = vec3.normalize(vec3.create(), p0);
            const n1 = vec3.normalize(vec3.create(), p1);
            const n2 = vec3.normalize(vec3.create(), p2);
            normals.push(...n0, ...n1, ...n2);
        } else {
            const a = vec3.sub(vec3.create(), p1, p0);
            const b = vec3.sub(vec3.create(), p2, p0);
            const n = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), a, b));
            normals.push(...n, ...n, ...n);
        }

        let uv0 = uvFunc(...p0);
        let uv1 = uvFunc(...p1);
        let uv2 = uvFunc(...p2);
        if (fixSeam) {
            [uv0, uv1, uv2] = fixSeamUVs(uv0, uv1, uv2);
        }
        uvs.push(...uv0, ...uv1, ...uv2);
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

function initPhysics() {
    world = new OIMO.World({
        timestep: 1 / 60,
        iterations: 8,
        broadphase: 2,
        worldscale: 1,
        random: true,
        info: false,
        gravity: [0, -9.81, 0]
    });

    ground = { size: [40, 0.4, 40], pos: [0, -1.5, 0] };
    basketWalls = [
        { size: [5, 5, 0.5], pos: [0, 1, -2.5] },
        { size: [5, 5, 0.5], pos: [0, 1, 2.5] },
        { size: [0.5, 5, 5], pos: [-2.5, 1, 0] },
        { size: [0.5, 5, 5], pos: [2.5, 1, 0] }
    ];

    // Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a ball
    // friction 0.4 / restitution 0.8 and mass 1.
    world.add({
        type: 'box',
        size: ground.size,
        pos: ground.pos,
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 0.4,
        restitution: 0.6
    });

    for (const wall of basketWalls) {
        world.add({
            type: 'box',
            size: wall.size,
            pos: wall.pos,
            rot: [0, 0, 0],
            move: false,
            density: 1,
            friction: 0.4,
            restitution: 0.6
        });
    }

    balls = [];
    for (let i = 0; i < BALL_COUNT; i++) {
        const textureIndex = Math.floor(Math.random() * BALL_SIZE_SCALES.length);
        const radius = 0.75 * BALL_SIZE_SCALES[textureIndex];
        const body = world.add({
            type: 'sphere',
            size: [radius],
            pos: [
                (Math.random() - 0.5) * (BASKET_HALF * 2),
                5 + Math.random() * 10 + i * 0.02,
                (Math.random() - 0.5) * (BASKET_HALF * 2)
            ],
            rot: [0, 0, 0],
            move: true,
            density: 1 / (4 / 3 * Math.PI * radius ** 3), // mass 1
            friction: 0.4,
            restitution: 0.8
        });
        balls.push({
            body,
            radius,
            textureIndex
        });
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
        size: 160,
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
        createRenderItem(grassTextureView),
        ...basketWalls.map(() => createRenderItem(whiteTextureView))
    ];
    ballRenderItems = balls.map((ball) => createRenderItem(textureViews[ball.textureIndex]));
}

function writeUniforms(uniformBuffer, tint, emissive = [0, 0, 0, 0]) {
    device.queue.writeBuffer(uniformBuffer, 0, viewProj);
    device.queue.writeBuffer(uniformBuffer, 64, model);
    device.queue.writeBuffer(uniformBuffer, 128, new Float32Array(tint));
    device.queue.writeBuffer(uniformBuffer, 144, new Float32Array(emissive));
}

function drawMesh(pass, mesh, bindGroup) {
    pass.setVertexBuffer(0, mesh.positionBuffer);
    pass.setVertexBuffer(1, mesh.normalBuffer);
    pass.setVertexBuffer(2, mesh.uvBuffer);
    pass.setBindGroup(0, bindGroup);
    pass.draw(mesh.vertexCount, 1, 0, 0);
}

function render(timeMs) {
    world.step();

    for (const item of balls) {
        const p = item.body.getPosition();
        if (p.y < -10) {
            item.body.resetPosition(
                (Math.random() - 0.5) * (BASKET_HALF * 2),
                10 + Math.random() * 10,
                (Math.random() - 0.5) * (BASKET_HALF * 2)
            );
        }
    }

    const eye = vec3.fromValues(0, 2, 30);
    mat4.lookAt(view, eye, [0, 0, 0], [0, 1, 0]);
    mat4.perspective(projection, 0.8, canvas.width / canvas.height, 0.1, 150);
    mat4.multiply(viewProj, projection, view);

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
        colorAttachments: [{
            view: context.getCurrentTexture().createView(),
            clearValue: { r: 0.2, g: 0.2, b: 0.3, a: 1.0 },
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
    writeUniforms(staticRenderItems[0].uniformBuffer, [1, 1, 1, 1.0]);
    drawMesh(pass, groundMesh, staticRenderItems[0].bindGroup);
    lineUniformData.set(viewProj, 0); lineUniformData.set(model, 16);
    lineUniformData[32]=0; lineUniformData[33]=1; lineUniformData[34]=0; lineUniformData[35]=1;

    for (let i = 0; i < balls.length; i++) {
        const item = balls[i];
        const renderItem = ballRenderItems[i];
        const p = item.body.getPosition();
        const q = item.body.getQuaternion();
        const rotation = quat.fromValues(q.x, q.y, q.z, q.w);
        const s = vec3.fromValues(item.radius, item.radius, item.radius);
        const tr = vec3.fromValues(p.x, p.y, p.z);
        mat4.fromRotationTranslationScale(model, rotation, tr, s);
        writeUniforms(renderItem.uniformBuffer, [1, 1, 1, 1.0]);
        drawMesh(pass, sphereMesh, renderItem.bindGroup);
        const base = (5 + i) * (LINE_ALIGN / 4);
        lineUniformData.set(viewProj, base); lineUniformData.set(model, base + 16);
        lineUniformData[base+32]=1; lineUniformData[base+33]=1; lineUniformData[base+34]=0; lineUniformData[base+35]=1;
    }

    for (let i = 0; i < basketWalls.length; i++) {
        const wall = basketWalls[i];
        const renderItem = staticRenderItems[i + 1];
        const wallPos = [wall.pos[0], wall.pos[1] + WALL_RENDER_Y_OFFSET, wall.pos[2]];
        mat4.fromRotationTranslationScale(model, rotationIdentity, wallPos, wall.size);
        writeUniforms(renderItem.uniformBuffer, [1, 1, 1, 0.5], [0.5, 0.5, 0.5, 0]); // the reference boards: white, lit, emissive 0.5
        drawMesh(pass, cubeMesh, renderItem.bindGroup);
        const base = (1 + i) * (LINE_ALIGN / 4);
        lineUniformData.set(viewProj, base); lineUniformData.set(model, base + 16);
        lineUniformData[base+32]=0; lineUniformData[base+33]=1; lineUniformData[base+34]=0; lineUniformData[base+35]=1;
    }

    device.queue.writeBuffer(lineUniformBuf, 0, lineUniformData);
    if (showWireframe) {
    pass.setPipeline(linePipeline);
    pass.setVertexBuffer(0, lineVtxBuf);
    pass.setIndexBuffer(lineIdxBuf, 'uint16');
    for (let i = 0; i < 5; i++) {
        pass.setBindGroup(0, lineBG, [i * LINE_ALIGN]);
        pass.drawIndexed(24);
    }
    pass.setVertexBuffer(0, sphWireVB);
    pass.setIndexBuffer(sphWireIB, 'uint16');
    for (let i = 0; i < balls.length; i++) {
        pass.setBindGroup(0, lineBG, [(5 + i) * LINE_ALIGN]);
        pass.drawIndexed(sphWireCount);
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

    const wasm = await Module();
    wasm.setup();
    const { Manifold } = wasm;

    const sphere = Manifold.sphere(1.0, 64);
    const sphereData = manifoldToArrays(sphere, sphericalUV, { smoothSphere: true, fixSeam: true });
    sphere.delete();

    const cube = Manifold.cube([1, 1, 1], true);
    const cubeData = manifoldToArrays(cube, boxUV, { smoothSphere: false, fixSeam: false });
    // The ground maps its top face to the grass texture (repeated 2 x 2); boxUV picks the x face
    // for every corner of a cube, which smears the texture into stripes on the top.
    const groundData = manifoldToArrays(cube, (x, y, z) => [(x + 0.5) * 2, (z + 0.5) * 2], { smoothSphere: false, fixSeam: false });
    cube.delete();

    sphereMesh = createMesh(sphereData);
    cubeMesh = createMesh(cubeData);
    groundMesh = createMesh(groundData);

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
        mipmapFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat'
    });

    const textures = await Promise.all(TEXTURE_FILES.map(loadTexture));
    textureViews = textures.map((texture) => texture.createView());
    whiteTextureView = createSolidTextureView(255, 255, 255, 255);
    grassTextureView = (await loadTexture('../../../../assets/textures/grass.jpg')).createView();

    resize();
    window.addEventListener('resize', resize);

    initPhysics();
    initRenderItems();

    lineVtxBuf = device.createBuffer({ size: BOX_WIRE_VERTS.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(lineVtxBuf, 0, BOX_WIRE_VERTS);
    lineIdxBuf = device.createBuffer({ size: BOX_WIRE_INDICES.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(lineIdxBuf, 0, BOX_WIRE_INDICES);
    lineUniformBuf = device.createBuffer({ size: LINE_ALIGN * LINE_MAX, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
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
        depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' }
    });
    lineBG = device.createBindGroup({
        layout: lineBGLayout,
        entries: [{ binding: 0, resource: { buffer: lineUniformBuf, size: LINE_STRUCT_SIZE } }]
    });
    buildSphereWire();

    requestAnimationFrame(render);
}

main().catch((err) => {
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