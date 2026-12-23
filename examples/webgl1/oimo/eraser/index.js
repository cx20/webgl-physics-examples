const SCALE = 0.01;

let c = document.getElementById("c");
let gl = c.getContext("experimental-webgl");
gl.clearColor(0.5, 0.5, 0.8, 1.0);
gl.enable(gl.DEPTH_TEST);
let eraserIBO, eraserPosVBO;
let lineProgram, linePosLoc, lineVPLoc, lineModelLoc, lineColorLoc;
let showWireframe = true;
let boxWireVB, boxWireIB;
let lineVP = mat4.create();
const BOX_WIRE_VERTS = new Float32Array([
    -0.5,-0.5,-0.5,  0.5,-0.5,-0.5,  0.5, 0.5,-0.5, -0.5, 0.5,-0.5,
    -0.5,-0.5, 0.5,  0.5,-0.5, 0.5,  0.5, 0.5, 0.5, -0.5, 0.5, 0.5
]);
const BOX_WIRE_INDICES = new Uint16Array([
    0,1, 1,2, 2,3, 3,0,
    4,5, 5,6, 6,7, 7,4,
    0,4, 1,5, 2,6, 3,7
]);
gl.depthFunc(gl.LEQUAL);
let ext = gl.getExtension("ANGLE_instanced_arrays");

resizeCanvas();
window.addEventListener("resize", function(){
    resizeCanvas();
    setProjection();
});

window.addEventListener('keydown', event => {
    const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isWKey || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});


function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.floor(window.innerWidth * dpr);
    c.height = Math.floor(window.innerHeight * dpr);
    c.style.width = window.innerWidth + 'px';
    c.style.height = window.innerHeight + 'px';
    gl.viewport(0, 0, c.width, c.height);
}

// The projection depends on the aspect ratio, so it is set again after a resize.
function setProjection() {
    perspMatrix = perspective(45, c.width / c.height, 0.1, 1000.0);
    gl.useProgram(p1);
    gl.uniformMatrix4fv(gl.getUniformLocation(p1, "pMatrix"), false, perspMatrix);
}

let p1 = gl.createProgram();
let type = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER];
let src = [vs.text, fs.text];
for (let i = 0; i < 2; i++) {
    let shader = gl.createShader(type[i]);
    gl.shaderSource(shader, src[i]);
    gl.compileShader(shader);
    console.log(gl.getShaderInfoLog(shader));
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {alert(gl.getShaderInfoLog(shader));}
    gl.attachShader(p1, shader);
    gl.deleteShader(shader);
}
gl.linkProgram(p1);
gl.useProgram(p1);
let perspective = function (fovy, aspect, near, far) {
    let top = near * Math.tan(fovy * Math.PI / 360.0);
    let right = top * aspect;
    let u = right * 2;
    let v = top * 2;
    let w = far - near;
    return new Float32Array([
        near * 2 / u, 0, 0, 0,
        0, near * 2 / v, 0, 0,
        0, 0, -(far + near) / w, -1,
        0, 0, -(far * near * 2) / w, 0
    ]);
};
let perspMatrix;
setProjection();

// Eraser half-extents (full size 4.0 x 0.8 x 2.0, as in the Babylon.js + Havok reference).
let w = 2.0;
let h = 0.4;
let d = 1.0;
let position = new Float32Array([
        // Front face
        -w, -h,  d, // v0
         w, -h,  d, // v1
         w,  h,  d, // v2
        -w,  h,  d, // v3
        // Back face
        -w, -h, -d, // v4
         w, -h, -d, // v5
         w,  h, -d, // v6
        -w,  h, -d, // v7
        // Top face
         w,  h,  d, // v2
        -w,  h,  d, // v3
        -w,  h, -d, // v7
         w,  h, -d, // v6
        // Bottom face
        -w, -h,  d, // v0
         w, -h,  d, // v1
         w, -h, -d, // v5
        -w, -h, -d, // v4
         // Right face
         w, -h,  d, // v1
         w,  h,  d, // v2
         w,  h, -d, // v6
         w, -h, -d, // v5
         // Left face
        -w, -h,  d, // v0
        -w,  h,  d, // v3
        -w,  h, -d, // v7
        -w, -h, -d  // v4
]);
let normal = new Float32Array([
    0, -1,  0,  0, -1,  0,  0, -1,  0,  0, -1,  0,
    0,  1,  0,  0,  1,  0,  0,  1,  0,  0,  1,  0,
    0,  0, -1,  0,  0, -1,  0,  0, -1,  0,  0, -1,
    0,  0,  1,  0,  0,  1,  0,  0,  1,  0,  0,  1,
    -1,  0,  0, -1,  0,  0, -1,  0,  0, -1,  0,  0,
    1,  0,  0,  1,  0,  0,  1,  0,  0,  1,  0,  0 ]);

let textureCoords = new Float32Array([
    // Front face
    0.5,  1.0, // v0
    0.75, 1.0, // v1
    0.75, 0.5, // v2
    0.5,  0.5, // v3

    // Back face
    0.25, 1.0, // v4
    0.5,  1.0, // v5
    0.5,  0.5, // v6
    0.25, 0.5, // v7

    // Top face
    0.75, 0.5, // v2
    0.5,  0.5, // v3
    0.5,  0.0, // v7
    0.75, 0.0, // v6

    // Bottom face
    0.0,  1.0, // v0
    0.25, 1.0, // v1
    0.25, 0.5, // v5
    0.0,  0.5, // v4

    // Right face
    0.0,  0.5, // v1
    0.0,  0.0, // v2
    0.25, 0.0, // v6
    0.25, 0.5, // v5

    // Left face
    0.5,  0.5, // v0
    0.5,  0.0, // v3
    0.25, 0.0, // v7
    0.25, 0.5  // v4
]);

let indeces = new Int16Array([
    0,  2,  1,  0,  3,  2,
    4,  5,  6,  4,  6,  7,
    8,  9, 10,  8, 10, 11,
    12, 15, 14, 12, 14, 13,
    16, 17, 18, 16, 18, 19,
    20, 23, 22, 20, 22, 21 ]);
eraserIBO = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eraserIBO);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indeces, gl.STATIC_DRAW);
let indexCount = indeces.length;

let strides = [3, 3, 2];
let vertices = [position, normal, textureCoords];
for (let i = 0; i < strides.length; i++) {
    let buf = gl.createBuffer();
    if (i === 0) eraserPosVBO = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, vertices[i], gl.STATIC_DRAW);
    gl.vertexAttribPointer(i, strides[i], gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(i);
}

let max = 200;
let posStride = 3;
let rotStride = 4;
let posBuffer =  gl.createBuffer();
let rotBuffer =  gl.createBuffer();
let posArray = new Float32Array(max * posStride);
let rotArray = new Float32Array(max * rotStride);

let idx = strides.length;
gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
gl.bufferData(gl.ARRAY_BUFFER,  posArray, gl.STATIC_DRAW);
gl.enableVertexAttribArray(idx);
gl.vertexAttribPointer(idx, posStride, gl.FLOAT, false, 0, 0);
//gl.vertexAttribDivisor(idx, 1);
ext.vertexAttribDivisorANGLE(idx, 1)

idx++;
gl.bindBuffer(gl.ARRAY_BUFFER, rotBuffer);
gl.bufferData(gl.ARRAY_BUFFER,  rotArray, gl.STATIC_DRAW);
gl.enableVertexAttribArray(idx);
gl.vertexAttribPointer(idx, rotStride, gl.FLOAT, false, 0, 0);
//gl.vertexAttribDivisor(idx, 1);
ext.vertexAttribDivisorANGLE(idx, 1)

let img = new Image();
let texture;
img.onload = function(){
    texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
};
img.src = "../../../../assets/textures/eraser_001/eraser.png";

// physics
let vMatrix = mat4.create();
mat4.lookAt(vMatrix, [0.0, 0.0, 40.0], [0.0, 0.0, 0.0], [0.0, 1.0, 0.0]);
lineProgram = gl.createProgram();
(function() {
    let vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, document.getElementById('vs-line').textContent);
    gl.compileShader(vs);
    let fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, document.getElementById('fs-line').textContent);
    gl.compileShader(fs);
    gl.attachShader(lineProgram, vs);
    gl.attachShader(lineProgram, fs);
    gl.linkProgram(lineProgram);
})();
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
gl.useProgram(p1);
gl.bindBuffer(gl.ARRAY_BUFFER, eraserPosVBO);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eraserIBO);

// Configure the world like the other Oimo samples. The bare `new OIMO.World()` keeps Oimo's
// defaults (notably worldscale 100), which runs the simulation in 1/100-scale space; with the
// dense overflowing pile it never settles and stays very expensive. Match glboost/oimo:
// worldscale 1, sweep-and-prune broadphase, a fixed 1/60 step and 8 iterations.
let world = new OIMO.World({
    timestep: 1 / 60,
    iterations: 8,
    broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
    worldscale: 1,
    random: true,
    info: false,
    gravity: [0, -9.81, 0]
});

// Spawn x,z in +/-6 and y in 14..28, matching the other eraser samples.
let genPosition = function () {
    return new OIMO.Vec3((Math.random() - 0.5) * 12, 14 + Math.random() * 14, (Math.random() - 0.5) * 12);
};

// Small low floor (no walls), matching the other eraser samples: a 20 x 0.1 x 20 slab at y = -10.
let ground = world.add({
        type: "box",
        size: [20, 0.1, 20],
        pos:[0, -10, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1
    });

let bodys = [];
for (let i = 0; i < max; i++) {
    let p = genPosition();
    //bodys[i] = new OIMO.Body({type:'box', size:[w*2, h*2, d*2], pos:[p.x, p.y, p.z], move:true, world:world});
    bodys[i] = world.add({
        type: "box",
        size: [w * 2, h * 2, d * 2],
        pos: [p.x, p.y, p.z],
        rot: [0, 0, 0],
        move: true,
        density: 1
    });
}

let data2buf = function () {
    let pIdx = 0;
    let qIdx = 0;
    for (let i = 0; i < max; i++) {
        let p = bodys[i].getPosition();
        posArray[pIdx++] = p.x; 
        posArray[pIdx++] = p.y; 
        posArray[pIdx++] = p.z; 
        let q = bodys[i].getQuaternion();
        rotArray[qIdx++] = q.x; 
        rotArray[qIdx++] = q.y; 
        rotArray[qIdx++] = q.z; 
        rotArray[qIdx++] = q.w; 
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, posArray, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, rotBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, rotArray, gl.STATIC_DRAW);
};
data2buf();

function draw() {
    world.step();
    for (let i = 0; i < max; i++) {
        let pos  = bodys[i].getPosition();
        if (pos.y < -15) {
            let p = genPosition();
            bodys[i].resetPosition(p.x, p.y, p.z);
        }
    }
    data2buf();
}

function animate() {
    draw();
    requestAnimationFrame(animate);
}

animate();


(function () {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p1);
    ext.drawElementsInstancedANGLE(gl.TRIANGLES, indexCount, gl.UNSIGNED_SHORT, 0, max);

    gl.useProgram(lineProgram);
    mat4.multiply(lineVP, perspMatrix, vMatrix);
    gl.uniformMatrix4fv(lineVPLoc, false, lineVP);
    gl.bindBuffer(gl.ARRAY_BUFFER, boxWireVB);
    gl.vertexAttribPointer(linePosLoc, 3, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(linePosLoc);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, boxWireIB);
    let wm = mat4.create();
    let gp = ground.getPosition();
    mat4.fromRotationTranslationScale(wm, [0,0,0,1], [gp.x, gp.y, gp.z], [20, 0.1, 20]);
    gl.uniformMatrix4fv(lineModelLoc, false, wm);
    gl.uniform4fv(lineColorLoc, [0, 1, 0, 1]);
    if (showWireframe) gl.drawElements(gl.LINES, 24, gl.UNSIGNED_SHORT, 0);
    gl.uniform4fv(lineColorLoc, [1, 1, 0, 1]);
    for (let i = 0; i < max; i++) {
        let q = quat.fromValues(rotArray[i*4], rotArray[i*4+1], rotArray[i*4+2], rotArray[i*4+3]);
        mat4.fromRotationTranslationScale(wm, q,
            [posArray[i*3], posArray[i*3+1], posArray[i*3+2]], [w * 2, h * 2, d * 2]);
        gl.uniformMatrix4fv(lineModelLoc, false, wm);
        if (showWireframe) gl.drawElements(gl.LINES, 24, gl.UNSIGNED_SHORT, 0);
    }
    gl.useProgram(p1);
    gl.bindBuffer(gl.ARRAY_BUFFER, eraserPosVBO);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eraserIBO);

    requestAnimationFrame(arguments.callee);
})();
