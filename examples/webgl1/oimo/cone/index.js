const { mat4, vec3, quat } = glMatrix;

// Same scene as the other cone cells: a 40 x 4 x 40 slab with an open box container (four
// 10 x 10 x 1 walls) at the centre; 200 cones of radius 1 and height 4 drop into it.
const CONE_COUNT = 200;
const CONE_RADIUS = 1;
const CONE_HEIGHT = 4;
const WALL_RENDER_Y_OFFSET = 0.03;
const CONE_TEXTURE = '../../../../assets/textures/carrot.jpg';

let canvas;
let gl;
let program;
let attribs;
let uniforms;
let coneMesh;
let cubeMesh;
let coneTexture;
let whiteTexture;

let world;
let cones = [];
let ground;
let basketWalls = [];

let viewProj = mat4.create();
let projection = mat4.create();
let view = mat4.create();
let model = mat4.create();

let lineProgram, linePosLoc, lineVPLoc, lineModelLoc, lineColorLoc;
let showWireframe = true;
let boxWireVB, boxWireIB, cylWireVB, cylWireIB, cylWireCount;
const BOX_WIRE_VERTS = new Float32Array([
    -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
    -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5
]);
const BOX_WIRE_INDICES = new Uint16Array([
    0,1, 1,2, 2,3, 3,0,
    4,5, 5,6, 6,7, 7,4,
    0,4, 1,5, 2,6, 3,7
]);

function buildCylWire() {
    const SEG = 16;
    const verts = [], idx = [];
    for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        verts.push(Math.cos(a), -0.5, Math.sin(a));
    }
    for (let i = 0; i < SEG; i++) idx.push(i, (i + 1) % SEG);
    for (let i = 0; i < SEG; i++) {
        const a = (i / SEG) * Math.PI * 2;
        verts.push(Math.cos(a), 0.5, Math.sin(a));
    }
    for (let i = 0; i < SEG; i++) idx.push(SEG + i, SEG + (i + 1) % SEG);
    for (let i = 0; i < 4; i++) {
        const j = Math.floor(i * SEG / 4);
        idx.push(j, SEG + j);
    }
    return { verts: new Float32Array(verts), indices: new Uint16Array(idx) };
}

function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    gl.viewport(0, 0, canvas.width, canvas.height);
}

function createShader(glCtx, type, source) {
    const shader = glCtx.createShader(type);
    glCtx.shaderSource(shader, source);
    glCtx.compileShader(shader);
    if (!glCtx.getShaderParameter(shader, glCtx.COMPILE_STATUS)) {
        throw new Error(glCtx.getShaderInfoLog(shader));
    }
    return shader;
}

function createProgram(glCtx, vsSource, fsSource) {
    const vs = createShader(glCtx, glCtx.VERTEX_SHADER, vsSource);
    const fs = createShader(glCtx, glCtx.FRAGMENT_SHADER, fsSource);
    const prog = glCtx.createProgram();
    glCtx.attachShader(prog, vs);
    glCtx.attachShader(prog, fs);
    glCtx.linkProgram(prog);
    if (!glCtx.getProgramParameter(prog, glCtx.LINK_STATUS)) {
        throw new Error(glCtx.getProgramInfoLog(prog));
    }
    return prog;
}

function createMeshBuffers(data) {
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.positions, gl.STATIC_DRAW);

    const normalBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.normals, gl.STATIC_DRAW);

    const uvBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.uvs, gl.STATIC_DRAW);

    return {
        positionBuffer,
        normalBuffer,
        uvBuffer,
        vertexCount: data.vertexCount
    };
}

function bindMesh(mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
    gl.vertexAttribPointer(attribs.position, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(attribs.position);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
    gl.vertexAttribPointer(attribs.normal, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(attribs.normal);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uvBuffer);
    gl.vertexAttribPointer(attribs.uv, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(attribs.uv);
}

function isPowerOf2(value) {
    return (value & (value - 1)) === 0;
}

function loadTexture(url) {
    return new Promise((resolve) => {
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
        image.src = url;
    });
}

function createSolidTexture(r, g, b, a) {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([r, g, b, a])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return texture;
}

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

    ground = { size: [40, 4, 40], pos: [0, -2, 0] };
    basketWalls = [
        { size: [10, 10, 1], pos: [0, 5, -5] },
        { size: [10, 10, 1], pos: [0, 5, 5] },
        { size: [1, 10, 10], pos: [-5, 5, 0] },
        { size: [1, 10, 10], pos: [5, 5, 0] }
    ];

    world.add({ type: 'box', size: ground.size, pos: ground.pos, rot: [0, 0, 0], move: false, density: 1, friction: 0.6, restitution: 0.2 });

    for (const wall of basketWalls) {
        world.add({ type: 'box', size: wall.size, pos: wall.pos, rot: [0, 0, 0], move: false, density: 1, friction: 0.5, restitution: 0.2 });
    }

    cones = [];
    for (let i = 0; i < CONE_COUNT; i++) {
        const radius = CONE_RADIUS;
        const height = CONE_HEIGHT;
        const body = world.add({
            type: 'cylinder',
            size: [radius, height, radius],
            pos: [
                -3.5 + Math.random() * 7,
                // Oimo separates deeply overlapping bodies explosively, so the first drop is spread out in height.
                20 + Math.random() * 10 + i * 0.5,
                -3.5 + Math.random() * 7
            ],
            rot: [Math.random() * 20, Math.random() * 360, Math.random() * 20],
            move: true,
            density: 1,
            friction: 0.55,
            restitution: 0.1
        });
        cones.push({ body, radius, height });
    }
}

function drawMesh(mesh, texture, tint, transform) {
    bindMesh(mesh);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniformMatrix4fv(uniforms.model, false, transform);
    gl.uniform3fv(uniforms.tint, tint);
    gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
}

function render(timeMs) {
    world.step();

    for (const item of cones) {
        const p = item.body.getPosition();
        if (p.y < -10) {
            item.body.resetPosition(
                -3.5 + Math.random() * 7,
                20 + Math.random() * 10,
                -3.5 + Math.random() * 7
            );
        }
    }

    // Fixed view shared by the cone cells: eye (18, 20, 30) looking at the origin, 60 degree FOV.
    const eye = vec3.fromValues(18, 20, 30);
    mat4.lookAt(view, eye, [0, 0, 0], [0, 1, 0]);
    mat4.perspective(projection, Math.PI / 3, canvas.width / canvas.height, 0.1, 150);
    mat4.multiply(viewProj, projection, view);

    gl.clearColor(0.24, 0.25, 0.28, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.viewProj, false, viewProj);
    gl.uniform3f(uniforms.lightDir, 0.6, 0.9, 0.4);
    gl.uniform1f(uniforms.alpha, 1.0);

    mat4.fromRotationTranslationScale(model, quat.create(), ground.pos, ground.size);
    drawMesh(cubeMesh, whiteTexture, [0.22, 0.22, 0.24], model);

    for (const item of cones) {
        const p = item.body.getPosition();
        const q = item.body.getQuaternion();
        const rotation = quat.fromValues(q.x, q.y, q.z, q.w);
        const s = vec3.fromValues(item.radius, item.height, item.radius);
        const tr = vec3.fromValues(p.x, p.y, p.z);
        mat4.fromRotationTranslationScale(model, rotation, tr, s);
        drawMesh(coneMesh, coneTexture, [1, 1, 1], model);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(uniforms.alpha, 0.28);

    for (const wall of basketWalls) {
        const wallPos = [wall.pos[0], wall.pos[1] + WALL_RENDER_Y_OFFSET, wall.pos[2]];
        mat4.fromRotationTranslationScale(model, quat.create(), wallPos, wall.size);
        drawMesh(cubeMesh, whiteTexture, [0.25, 0.28, 0.3], model);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);

    gl.useProgram(lineProgram);
    gl.uniformMatrix4fv(lineVPLoc, false, viewProj);
    gl.bindBuffer(gl.ARRAY_BUFFER, boxWireVB);
    gl.vertexAttribPointer(linePosLoc, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(linePosLoc);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, boxWireIB);
    gl.uniform4fv(lineColorLoc, [0, 1, 0, 1]);
    mat4.fromRotationTranslationScale(model, quat.create(), ground.pos, ground.size);
    gl.uniformMatrix4fv(lineModelLoc, false, model);
    if (showWireframe) gl.drawElements(gl.LINES, 24, gl.UNSIGNED_SHORT, 0);
    for (const wall of basketWalls) {
        mat4.fromRotationTranslationScale(model, quat.create(), wall.pos, wall.size);
        gl.uniformMatrix4fv(lineModelLoc, false, model);
        if (showWireframe) gl.drawElements(gl.LINES, 24, gl.UNSIGNED_SHORT, 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, cylWireVB);
    gl.vertexAttribPointer(linePosLoc, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cylWireIB);
    gl.uniform4fv(lineColorLoc, [1, 1, 0, 1]);
    for (const item of cones) {
        const p = item.body.getPosition();
        const q = item.body.getQuaternion();
        mat4.fromRotationTranslationScale(model,
            quat.fromValues(q.x, q.y, q.z, q.w),
            [p.x, p.y, p.z],
            [item.radius, item.height, item.radius]);
        gl.uniformMatrix4fv(lineModelLoc, false, model);
        if (showWireframe) gl.drawElements(gl.LINES, cylWireCount, gl.UNSIGNED_SHORT, 0);
    }

    requestAnimationFrame(render);
}

async function main() {
    canvas = document.getElementById('c');
    gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) throw new Error('WebGL 1.0 is not supported.');

    resize();
    window.addEventListener('resize', resize);

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    program = createProgram(
        gl,
        document.getElementById('vs').textContent,
        document.getElementById('fs').textContent
    );
    gl.useProgram(program);

    attribs = {
        position: gl.getAttribLocation(program, 'aPosition'),
        normal: gl.getAttribLocation(program, 'aNormal'),
        uv: gl.getAttribLocation(program, 'aTexCoord')
    };
    uniforms = {
        viewProj: gl.getUniformLocation(program, 'uViewProj'),
        model: gl.getUniformLocation(program, 'uModel'),
        texture: gl.getUniformLocation(program, 'uTexture'),
        tint: gl.getUniformLocation(program, 'uTint'),
        lightDir: gl.getUniformLocation(program, 'uLightDir'),
        alpha: gl.getUniformLocation(program, 'uAlpha')
    };
    gl.uniform1i(uniforms.texture, 0);

window.addEventListener('keydown', event => {
    const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isWKey || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});


    coneMesh = createMeshBuffers(generateConeMesh(40));
    cubeMesh = createMeshBuffers(generateCubeMesh());

    coneTexture = await loadTexture(CONE_TEXTURE);
    whiteTexture = createSolidTexture(255, 255, 255, 255);

    initPhysics();

    lineProgram = createProgram(
        gl,
        document.getElementById('vs-line').textContent,
        document.getElementById('fs-line').textContent
    );
    linePosLoc = gl.getAttribLocation(lineProgram, 'aPosition');
    lineVPLoc = gl.getUniformLocation(lineProgram, 'uViewProj');
    lineModelLoc = gl.getUniformLocation(lineProgram, 'uModel');
    lineColorLoc = gl.getUniformLocation(lineProgram, 'uColor');
    boxWireVB = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, boxWireVB);
    gl.bufferData(gl.ARRAY_BUFFER, BOX_WIRE_VERTS, gl.STATIC_DRAW);
    boxWireIB = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, boxWireIB);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, BOX_WIRE_INDICES, gl.STATIC_DRAW);
    const cylData = buildCylWire();
    cylWireVB = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cylWireVB);
    gl.bufferData(gl.ARRAY_BUFFER, cylData.verts, gl.STATIC_DRAW);
    cylWireIB = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, cylWireIB);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, cylData.indices, gl.STATIC_DRAW);
    cylWireCount = cylData.indices.length;

    requestAnimationFrame(render);
}

main().catch((err) => {
    console.error(err);
});
