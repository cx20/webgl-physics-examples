const HAVOK_WASM_URL = 'https://cx20.github.io/gltf-test/libs/babylonjs/dev/HavokPhysics.wasm';
const { mat4 } = glMatrix;

const DOT_ROWS = [
    '.............ppp',
    '......rrrrr..ppp',
    '.....rrrrrrrrrpp',
    '.....nnnppnp.rrr',
    '....npnpppnpprrr',
    '....npnnpppnpppr',
    '....nnppppnnnnr.',
    '......pppppppr..',
    '..rrrrrbrrrbr...',
    '.rrrrrrrbrrrb..n',
    'pprrrrrrbbbbb..n',
    'ppp.bbrbbybbybnn',
    '.p.nbbbbbbbbbbnn',
    '..nnnbbbbbbbbbnn',
    '.nnnbbbbbbb.....',
    '.n..bbbb........'
];

const BOX_SIZE = 1.5;
const BOX_COUNT = DOT_ROWS.length * DOT_ROWS[0].length;
const IDENTITY_QUATERNION = [0, 0, 0, 1];

const GROUND_TEXTURE_FILE = '../../../../assets/textures/grass.jpg';
const GROUND_UV_REPEAT = 2; // 2 x 2 grass tiles, as in the reference

const canvas = document.getElementById('c');
const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');

if (!gl) {
    throw new Error('WebGL 1.0 is not supported.');
}

let HK;
let worldId;

let program;
let attribs;
let uniforms;
let cubeMesh;
let groundMesh;
let groundTexture;
let whiteTexture;

let lineProgram;
let showWireframe = true;
let lineAttribs;
let lineUniforms;
let debugBoxMesh;

const boxBodyIds = [];
const boxTints = [];

const viewProj = mat4.create();
const projection = mat4.create();
const view = mat4.create();
const model = mat4.create();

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
    const vs = createShader(gl.VERTEX_SHADER, vsSource);
    const fs = createShader(gl.FRAGMENT_SHADER, fsSource);
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(p));
    }
    return p;
}

function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    gl.viewport(0, 0, canvas.width, canvas.height);
}

function isPowerOf2(v) {
    return (v & (v - 1)) === 0;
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

function getTintColor(code) {
    const map = {
        '.': [0xDC / 255, 0xAA / 255, 0x6B / 255],
        'p': [1.0, 0xCC / 255, 0xCC / 255],
        'n': [0x80 / 255, 0.0, 0.0],
        'r': [1.0, 0.0, 0.0],
        'y': [1.0, 1.0, 0.0],
        'b': [0.0, 0.0, 1.0]
    };
    return map[code] || [1, 1, 1];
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
        -0.5,  0.5,  0.5,
    ]);
    const indices = new Uint16Array([
        0, 1, 1, 2, 2, 3, 3, 0,
        4, 5, 5, 6, 6, 7, 7, 4,
        0, 4, 1, 5, 2, 6, 3, 7
    ]);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    return { vbo, ibo, count: indices.length };
}

function drawPhysicsDebug() {
    gl.useProgram(lineProgram);
    gl.uniformMatrix4fv(lineUniforms.viewProj, false, viewProj);

    gl.bindBuffer(gl.ARRAY_BUFFER, debugBoxMesh.vbo);
    gl.vertexAttribPointer(lineAttribs.position, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(lineAttribs.position);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, debugBoxMesh.ibo);

    mat4.fromRotationTranslationScale(model, IDENTITY_QUATERNION, [0, -10, 0], [40, 0.4, 40]);
    gl.uniformMatrix4fv(lineUniforms.model, false, model);
    gl.uniform4fv(lineUniforms.color, [0.0, 1.0, 0.0, 1.0]);
    if (showWireframe) gl.drawElements(gl.LINES, debugBoxMesh.count, gl.UNSIGNED_SHORT, 0);

    gl.uniform4fv(lineUniforms.color, [1.0, 1.0, 0.0, 1.0]);
    for (let i = 0; i < BOX_COUNT; i++) {
        const posResult = HK.HP_Body_GetPosition(boxBodyIds[i]);
        checkResult(posResult[0], 'HP_Body_GetPosition debug');
        const rotResult = HK.HP_Body_GetOrientation(boxBodyIds[i]);
        checkResult(rotResult[0], 'HP_Body_GetOrientation debug');
        mat4.fromRotationTranslationScale(model, rotResult[1], posResult[1], [BOX_SIZE, BOX_SIZE, BOX_SIZE]);
        gl.uniformMatrix4fv(lineUniforms.model, false, model);
        if (showWireframe) gl.drawElements(gl.LINES, debugBoxMesh.count, gl.UNSIGNED_SHORT, 0);
    }
}

function createBoxGeometry() {
    const positions = new Float32Array([
        -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,
        -0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5,

         0.5, -0.5, -0.5,  -0.5, -0.5, -0.5,  -0.5,  0.5, -0.5,
         0.5, -0.5, -0.5,  -0.5,  0.5, -0.5,   0.5,  0.5, -0.5,

        -0.5, -0.5, -0.5,  -0.5, -0.5,  0.5,  -0.5,  0.5,  0.5,
        -0.5, -0.5, -0.5,  -0.5,  0.5,  0.5,  -0.5,  0.5, -0.5,

         0.5, -0.5,  0.5,   0.5, -0.5, -0.5,   0.5,  0.5, -0.5,
         0.5, -0.5,  0.5,   0.5,  0.5, -0.5,   0.5,  0.5,  0.5,

        -0.5,  0.5,  0.5,   0.5,  0.5,  0.5,   0.5,  0.5, -0.5,
        -0.5,  0.5,  0.5,   0.5,  0.5, -0.5,  -0.5,  0.5, -0.5,

        -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5, -0.5,  0.5,
        -0.5, -0.5, -0.5,   0.5, -0.5,  0.5,  -0.5, -0.5,  0.5
    ]);

    const normals = new Float32Array([
         0,  0,  1,   0,  0,  1,   0,  0,  1,
         0,  0,  1,   0,  0,  1,   0,  0,  1,

         0,  0, -1,   0,  0, -1,   0,  0, -1,
         0,  0, -1,   0,  0, -1,   0,  0, -1,

        -1,  0,  0,  -1,  0,  0,  -1,  0,  0,
        -1,  0,  0,  -1,  0,  0,  -1,  0,  0,

         1,  0,  0,   1,  0,  0,   1,  0,  0,
         1,  0,  0,   1,  0,  0,   1,  0,  0,

         0,  1,  0,   0,  1,  0,   0,  1,  0,
         0,  1,  0,   0,  1,  0,   0,  1,  0,

         0, -1,  0,   0, -1,  0,   0, -1,  0,
         0, -1,  0,   0, -1,  0,   0, -1,  0
    ]);

    const uvs = new Float32Array([
        0, 0, 1, 0, 1, 1,
        0, 0, 1, 1, 0, 1,

        0, 0, 1, 0, 1, 1,
        0, 0, 1, 1, 0, 1,

        0, 0, 1, 0, 1, 1,
        0, 0, 1, 1, 0, 1,

        0, 0, 1, 0, 1, 1,
        0, 0, 1, 1, 0, 1,

        0, 0, 1, 0, 1, 1,
        0, 0, 1, 1, 0, 1,

        0, 0, 1, 0, 1, 1,
        0, 0, 1, 1, 0, 1
    ]);

    return createMeshBuffers(positions, normals, uvs);
}

function createGroundPlaneData(repeat) {
    const positions = new Float32Array([
        -0.5, 0.0, -0.5,
         0.5, 0.0, -0.5,
         0.5, 0.0,  0.5,
        -0.5, 0.0, -0.5,
         0.5, 0.0,  0.5,
        -0.5, 0.0,  0.5
    ]);
    const normals = new Float32Array([
        0, 1, 0,
        0, 1, 0,
        0, 1, 0,
        0, 1, 0,
        0, 1, 0,
        0, 1, 0
    ]);
    const uvs = new Float32Array([
        0, 0,
        repeat, 0,
        repeat, repeat,
        0, 0,
        repeat, repeat,
        0, repeat
    ]);
    return createMeshBuffers(positions, normals, uvs);
}

function createMeshBuffers(positions, normals, uvs) {
    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const normalBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);

    const uvBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

    return {
        positionBuffer,
        normalBuffer,
        uvBuffer,
        vertexCount: positions.length / 3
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

    const groundShapeResult = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [40, 0.4, 40]);
    checkResult(groundShapeResult[0], 'HP_Shape_CreateBox (ground)');
    // Materials as in the Babylon.js reference: friction 1 / restitution 1 for the ground and
    // friction 1 / restitution 0 for a box, combined like Babylon's HavokPlugin (friction MINIMUM,
    // restitution MAXIMUM). So a box bounces off the ground but not off another box, which is what
    // makes the wall collapse; Havok's default material lets it land and stand.
    HK.HP_Shape_SetMaterial(groundShapeResult[1], [1.0, 1.0, 1.0, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
    createBody(groundShapeResult[1], HK.MotionType.STATIC, [0, -10, 0], IDENTITY_QUATERNION, false);

    const boxShapeResult = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [BOX_SIZE, BOX_SIZE, BOX_SIZE]);
    checkResult(boxShapeResult[0], 'HP_Shape_CreateBox (box)');
    const boxShapeId = boxShapeResult[1];
    HK.HP_Shape_SetMaterial(boxShapeId, [1.0, 1.0, 0.0, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
    checkResult(HK.HP_Shape_SetDensity(boxShapeId, 1), 'HP_Shape_SetDensity');

    for (let y = 0; y < DOT_ROWS.length; y++) {
        const row = DOT_ROWS[y];
        for (let x = 0; x < row.length; x++) {
            const bodyId = createBody(
                boxShapeId,
                HK.MotionType.DYNAMIC,
                [
                    -13 + x * BOX_SIZE * 1.2 + Math.random() * 0.1,
                    3 + (DOT_ROWS.length - 1 - y) * BOX_SIZE * 1.2,
                    Math.random() * 0.1
                ],
                IDENTITY_QUATERNION,
                true
            );

            boxBodyIds.push(bodyId);
            boxTints.push(getTintColor(row[x]));
        }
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
    checkResult(HK.HP_World_Step(worldId, 1 / 60), 'HP_World_Step');

    for (const bodyId of boxBodyIds) {
        if (HK.HP_Body_GetPosition(bodyId)[1][1] < -10) {
            HK.HP_Body_SetPosition(bodyId, [-2.5 + Math.random() * 5, 20 + Math.random() * 10, -2.5 + Math.random() * 5]);
            HK.HP_Body_SetLinearVelocity(bodyId, [0, 0, 0]);
            HK.HP_Body_SetAngularVelocity(bodyId, [0, 0, 0]);
        }
    }

    const eye = [0, 3, 30];
    mat4.lookAt(view, eye, [0, 0, 0], [0, 1, 0]);
    mat4.perspective(projection, 0.8, canvas.width / canvas.height, 0.1, 150);
    mat4.multiply(viewProj, projection, view);

    gl.clearColor(0.2, 0.2, 0.3, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.viewProj, false, viewProj);
    gl.uniform3f(uniforms.lightDir, 0.0, 1.0, 0.5); // the reference's (0, -1, 0.5), reversed and mirrored in z
    gl.uniform1f(uniforms.alpha, 1.0);

    mat4.fromRotationTranslationScale(model, IDENTITY_QUATERNION, [0, -10, 0], [40, 0.4, 40]);
    drawMesh(groundMesh, groundTexture, [1, 1, 1], model);

    for (let i = 0; i < BOX_COUNT; i++) {
        const posResult = HK.HP_Body_GetPosition(boxBodyIds[i]);
        checkResult(posResult[0], 'HP_Body_GetPosition draw');
        const rotResult = HK.HP_Body_GetOrientation(boxBodyIds[i]);
        checkResult(rotResult[0], 'HP_Body_GetOrientation draw');

        mat4.fromRotationTranslationScale(model, rotResult[1], posResult[1], [BOX_SIZE, BOX_SIZE, BOX_SIZE]);
        drawMesh(cubeMesh, whiteTexture, boxTints[i], model);
    }

    drawPhysicsDebug();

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
    gl.disable(gl.CULL_FACE);

    program = createProgram(
        document.getElementById('vs').textContent,
        document.getElementById('fs').textContent
    );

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

    gl.useProgram(program);

window.addEventListener('keydown', event => {
    const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isWKey || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});

    gl.uniform1i(uniforms.texture, 0);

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
    debugBoxMesh = createDebugWireframeBoxMesh();

    cubeMesh = createBoxGeometry();
    groundMesh = createGroundPlaneData(GROUND_UV_REPEAT);

    groundTexture = await loadTexture(GROUND_TEXTURE_FILE);
    whiteTexture = createSolidTexture(255, 255, 255, 255);

    initPhysics();
    requestAnimationFrame(render);
}

init().catch((err) => {
    console.error(err);
});
