let c = document.getElementById("c");
let gl = c.getContext("experimental-webgl");
gl.clearColor(0.17, 0.18, 0.22, 1.0);
gl.enable(gl.DEPTH_TEST);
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

let DOT_SIZE = 2;
let w = DOT_SIZE * 0.8 * 1.0;
let h = DOT_SIZE * 0.8 * 1.0;
let d = DOT_SIZE * 0.8 * 0.2;

let position = new Float32Array([
    // Front face
    -0.5 * w,  -0.5 * h,  0.7 * d, // v0
     0.5 * w,  -0.5 * h,  0.7 * d, // v1
     0.35 * w,  0.5 * h,  0.4 * d, // v2
    -0.35 * w,  0.5 * h,  0.4 * d, // v3
    // Back face
    -0.5 * w,  -0.5 * h, -0.7 * d, // v4
     0.5 * w,  -0.5 * h, -0.7 * d, // v5
     0.35 * w,  0.5 * h, -0.4 * d, // v6
    -0.35 * w,  0.5 * h, -0.4 * d, // v7
    // Top face
     0.35 * w,  0.5 * h,  0.4 * d, // v2
    -0.35 * w,  0.5 * h,  0.4 * d, // v3
    -0.35 * w,  0.5 * h, -0.4 * d, // v7
     0.35 * w,  0.5 * h, -0.4 * d, // v6
    // Bottom face
    -0.5 * w,  -0.5 * h,  0.7 * d, // v0
     0.5 * w,  -0.5 * h,  0.7 * d, // v1
     0.5 * w,  -0.5 * h, -0.7 * d, // v5
    -0.5 * w,  -0.5 * h, -0.7 * d, // v4
    // Right face
     0.5 * w,  -0.5 * h,  0.7 * d, // v1
     0.35 * w,  0.5 * h,  0.4 * d, // v2
     0.35 * w,  0.5 * h, -0.4 * d, // v6
     0.5 * w,  -0.5 * h, -0.7 * d, // v5
    // Left face
    -0.5 * w,  -0.5 * h,  0.7 * d, // v0
    -0.35 * w,  0.5 * h,  0.4 * d, // v3
    -0.35 * w,  0.5 * h, -0.4 * d, // v7
    -0.5 * w,  -0.5 * h, -0.7 * d, // v4
    // Front2 face
    -0.35 * w,  0.5 * h,  0.4 * d,  // v3
     0.35 * w,  0.5 * h,  0.4 * d,  // v2
     0.0 * w,   0.6 * h,  0.35 * d, // v8
    // Back2 face
    -0.35 * w,  0.5 * h, -0.4 * d,  // v7
     0.35 * w,  0.5 * h, -0.4 * d,  // v6
     0.0 * w,   0.6 * h, -0.35 * d, // v9
    // Right2 Face
     0.35 * w,  0.5 * h,  0.4 * d,  // v2
     0.35 * w,  0.5 * h, -0.4 * d,  // v6
     0.0 * w,   0.6 * h, -0.35 * d, // v9
     0.0 * w,   0.6 * h,  0.35 * d, // v8
    // Left2 Face
    -0.35 * w,  0.5 * h,  0.4 * d,  // v3
    -0.35 * w,  0.5 * h, -0.4 * d,  // v7
     0.0 * w,   0.6 * h, -0.35 * d, // v9
     0.0 * w,   0.6 * h,  0.35 * d  // v8
]);

let normal = new Float32Array([
    // Front face (outward: +Z tilt)
     0,  0.0599,  0.9982,   0,  0.0599,  0.9982,   0,  0.0599,  0.9982,   0,  0.0599,  0.9982,
    // Back face (outward: -Z tilt)
     0, -0.0599, -0.9982,   0, -0.0599, -0.9982,   0, -0.0599, -0.9982,   0, -0.0599, -0.9982,
    // Top face (outward: +Y)
     0,  1,  0,   0,  1,  0,   0,  1,  0,   0,  1,  0,
    // Bottom face (outward: -Y)
     0, -1,  0,   0, -1,  0,   0, -1,  0,   0, -1,  0,
    // Right face (outward: +X tilt)
     0.9889,  0.1483,  0,   0.9889,  0.1483,  0,   0.9889,  0.1483,  0,   0.9889,  0.1483,  0,
    // Left face (outward: -X tilt)
    -0.9889,  0.1483,  0,  -0.9889,  0.1483,  0,  -0.9889,  0.1483,  0,  -0.9889,  0.1483,  0,
    // Front2 face
     0,  0.0995,  0.995,   0,  0.0995,  0.995,   0,  0.0995,  0.995,
    // Back2 face
     0, -0.0995, -0.995,   0, -0.0995, -0.995,   0, -0.0995, -0.995,
    // Right2 face
     0.2747,  0.9615,  0,   0.2747,  0.9615,  0,   0.2747,  0.9615,  0,   0.2747,  0.9615,  0,
    // Left2 face
    -0.2747,  0.9615,  0,  -0.2747,  0.9615,  0,  -0.2747,  0.9615,  0,  -0.2747,  0.9615,  0
]);

let textureCoords = new Float32Array([
    // Front face
    0.5,          0.5, // v0
    0.75,         0.5, // v1
    0.75 -0.25/8, 1.0, // v2
    0.5  +0.25/8, 1.0, // v3

    // Back face
    0.5 ,         0.5, // v5
    0.25,         0.5, // v4
    0.25 +0.25/8, 1.0, // v7
    0.5  -0.25/8, 1.0, // v6
    
    // Top face
    0.75, 0.5, // v2
    0.5,  0.5, // v3
    0.5,  0.0, // v7
    0.75, 0.0, // v6
    
    // Bottom face
    0.0,  0.5, // v0
    0.25, 0.5, // v1
    0.25, 1.0, // v5
    0.0,  1.0, // v4
    
    // Right face
    0.0,  0.5, // v1
    0.0,  0.0, // v2
    0.25, 0.0, // v6
    0.25, 0.5, // v5
    
    // Left face
    0.5,  0.5, // v0
    0.5,  0.0, // v3
    0.25, 0.0, // v7
    0.25, 0.5, // v4
    
    // Front2 face
    0.75,  0.0, // v3
    1.0,   0.0, // v2
    1.0,   0.5, // v8
    // Back2 face
    0.75,  0.0, // v7
    1.0,   0.0, // v6
    1.0,   0.5, // v9
    // Right2 Face
    0.75,  0.0, // v2
    1.0,   0.0, // v6
    1.0,   0.5, // v9
    0.75,  0.5, // v8
    // Left2 Face
    0.75,  0.0, // v3
    1.0,   0.0, // v7
    1.0,   0.5, // v9
    0.75,  0.5  // v8
]);

let indeces = new Int16Array([
     0,  1,  2,    0,  2 , 3,  // Front face
     4,  5,  6,    4,  6 , 7,  // Back face
     8,  9, 10,    8, 10, 11,  // Top face
    12, 13, 14,   12, 14, 15,  // Bottom face
    16, 17, 18,   16, 18, 19,  // Right face
    20, 21, 22,   20, 22, 23,  // Left face
    24, 25, 26,                // Front2 face
    27, 28, 29,                // Back2 face
    30, 33, 31,   33, 32, 31,  // Right2 face
    34, 35, 36,   34, 36, 37   // Left2 face
]);
let shogiIdxBuf = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shogiIdxBuf);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indeces, gl.STATIC_DRAW);
let indexCount = indeces.length;

let strides = [3, 3, 2];
let vertices = [position, normal, textureCoords];
let shogiVBOs = [];
for (let i = 0; i < strides.length; i++) {
    let buf = gl.createBuffer();
    shogiVBOs[i] = buf;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, vertices[i], gl.STATIC_DRAW);
    gl.vertexAttribPointer(i, strides[i], gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(i);
}

let max = 300;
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
img.src = "../../../../assets/textures/shogi_001/shogi.png";

// Ground program
let p2 = gl.createProgram();
for (let i = 0; i < 2; i++) {
    let shader = gl.createShader([gl.VERTEX_SHADER, gl.FRAGMENT_SHADER][i]);
    gl.shaderSource(shader, [gvs.text, gfs.text][i]);
    gl.compileShader(shader);
    gl.attachShader(p2, shader);
    gl.deleteShader(shader);
}
gl.linkProgram(p2);
let mvpLoc = gl.getUniformLocation(p2, "mvpMatrix");

// View matrix (same camera as vertex shader)
let vMatrix = mat4.create();
mat4.lookAt(vMatrix, [0, 0, 40], [0, 0, 0], [0, 1, 0]);

// Ground box (matches physics body size [13, 0.1, 13] centered at y=-10)
const GW = 6.5, GH = 0.05, GD = 6.5;
let groundBox = new Float32Array([
    // Top
    -GW,  GH, -GD,  GW,  GH, -GD,  GW,  GH,  GD, -GW,  GH,  GD,
    // Bottom
    -GW, -GH, -GD,  GW, -GH, -GD,  GW, -GH,  GD, -GW, -GH,  GD,
    // Front (+Z)
    -GW, -GH,  GD,  GW, -GH,  GD,  GW,  GH,  GD, -GW,  GH,  GD,
    // Back (-Z)
    -GW, -GH, -GD,  GW, -GH, -GD,  GW,  GH, -GD, -GW,  GH, -GD,
    // Right (+X)
     GW, -GH, -GD,  GW, -GH,  GD,  GW,  GH,  GD,  GW,  GH, -GD,
    // Left (-X)
    -GW, -GH, -GD, -GW, -GH,  GD, -GW,  GH,  GD, -GW,  GH, -GD
]);
let groundBoxIdx = new Uint16Array([
     0, 1, 2,  0, 2, 3,
     4, 7, 6,  4, 6, 5,
     8, 9,10,  8,10,11,
    12,15,14, 12,14,13,
    16,17,18, 16,18,19,
    20,23,22, 20,22,21
]);
let groundVBO = gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER, groundVBO);
gl.bufferData(gl.ARRAY_BUFFER, groundBox, gl.STATIC_DRAW);
let groundIBO = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, groundIBO);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, groundBoxIdx, gl.STATIC_DRAW);
let groundIdxCount = groundBoxIdx.length;
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shogiIdxBuf);

// physics
let world = new OIMO.World();
world.gravity = new OIMO.Vec3(0, -9.81, 0);

let genPosition = function () {
    let p = new OIMO.Vec3(Math.random() - 0.5, Math.random() + 1 , Math.random() - 0.5);
    p = new OIMO.Vec3().scale(p, 15);
    return p;
};

//let ground = new OIMO.Body({size:[13, 0.1, 13], pos:[0, -10, 0], world:world});
let ground = world.add({
    type: "box",
    size: [13, 0.1, 13],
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
        // Match the rendered piece: the mesh spans +/-0.5w, +/-0.5h, +/-0.7d -> [w, h, 1.4d].
        size: [w, h, d * 1.4],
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
gl.bindBuffer(gl.ARRAY_BUFFER, shogiVBOs[0]);
gl.vertexAttribPointer(0, strides[0], gl.FLOAT, false, 0, 0);
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shogiIdxBuf);

setInterval(function () {
    world.step();
    for (let i = 0; i < max; i++) {
        let pos  = bodys[i].getPosition();
        if (pos.y < -15) {
            let p = genPosition();
            bodys[i].resetPosition(p.x, p.y, p.z);
        }
    }
    data2buf();
}, 1000 / 200);

(function render() {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Draw ground
    gl.useProgram(p2);
    let groundPos = ground.getPosition();
    let mMat = mat4.create();
    mat4.translate(mMat, mMat, [groundPos.x, groundPos.y, groundPos.z]);
    let mvpMat = mat4.create();
    mat4.multiply(mvpMat, vMatrix, mMat);
    mat4.multiply(mvpMat, perspMatrix, mvpMat);
    gl.uniformMatrix4fv(mvpLoc, false, mvpMat);
    gl.bindBuffer(gl.ARRAY_BUFFER, groundVBO);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, groundIBO);
    gl.drawElements(gl.TRIANGLES, groundIdxCount, gl.UNSIGNED_SHORT, 0);

    // Draw shogi pieces
    gl.useProgram(p1);
    gl.bindBuffer(gl.ARRAY_BUFFER, shogiVBOs[0]);
    gl.vertexAttribPointer(0, strides[0], gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shogiIdxBuf);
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
    mat4.fromRotationTranslationScale(wm, [0,0,0,1], [gp.x, gp.y, gp.z], [13, 0.1, 13]);
    gl.uniformMatrix4fv(lineModelLoc, false, wm);
    gl.uniform4fv(lineColorLoc, [0, 1, 0, 1]);
    if (showWireframe) gl.drawElements(gl.LINES, 24, gl.UNSIGNED_SHORT, 0);
    gl.uniform4fv(lineColorLoc, [1, 1, 0, 1]);
    for (let i = 0; i < max; i++) {
        let q = quat.fromValues(rotArray[i*4], rotArray[i*4+1], rotArray[i*4+2], rotArray[i*4+3]);
        mat4.fromRotationTranslationScale(wm, q,
            [posArray[i*3], posArray[i*3+1], posArray[i*3+2]], [w, h, d * 1.4]);
        gl.uniformMatrix4fv(lineModelLoc, false, wm);
        if (showWireframe) gl.drawElements(gl.LINES, 24, gl.UNSIGNED_SHORT, 0);
    }
    gl.useProgram(p1);
    gl.bindBuffer(gl.ARRAY_BUFFER, shogiVBOs[0]);
    gl.vertexAttribPointer(0, strides[0], gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shogiIdxBuf);

    requestAnimationFrame(render);
})();
