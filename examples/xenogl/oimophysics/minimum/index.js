let xgl;
let program;
let uMVMatrix;
let uPMatrix;
let uTexture;
let uWire;
let uWireColor;
let world;
let groundBody;
let body;

// Collider wireframe overlay; the W key toggles it. The cube mesh is the collider, so the outline is
// the same mesh drawn again with only its face borders kept (uWire in the shaders).
let showWireframe = true;
const WIRE_COLOR_STATIC = [0.27, 0.93, 0.53];
const WIRE_COLOR_DYNAMIC = [1.0, 0.53, 0.27];

// Draws the outline of the box that was just drawn (the matrices are still set).
function drawColliderWireframe(isStatic) {
    if (!showWireframe || uWire === undefined) {
        return;
    }
    uWireColor.setVector(isStatic ? WIRE_COLOR_STATIC : WIRE_COLOR_DYNAMIC, XenoGL.FLOAT);
    uWire.setValue(1, XenoGL.FLOAT);
    xgl.draw(XenoGL.TRIANGLES);
    uWire.setValue(0, XenoGL.FLOAT);
}

function setWireframeVisible(visible) {
    showWireframe = visible;

    const hint = document.getElementById('hint');
    if (hint) {
        hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
    }
}

window.addEventListener('keydown', (event) => {
    if (event.repeat) {
        return;
    }
    if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});

function initWebGL() {
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    xgl = new XenoGL.WebGL2(canvas);
    xgl.enable(XenoGL.DEPTH_TEST);

    // Draw in device pixels. XenoGL has no viewport call, so set it on the canvas's own context.
    const gl = canvas.getContext('webgl2');
    const resizeCanvas = () => {
        canvas.width = Math.round(window.innerWidth * window.devicePixelRatio);
        canvas.height = Math.round(window.innerHeight * window.devicePixelRatio);
        canvas.style.width = window.innerWidth + 'px';
        canvas.style.height = window.innerHeight + 'px';
        gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
}

function initWorld() {
    world = new OIMO.World();
    world.setGravity(new OIMO.Vec3(0, -9.81, 0)); // assigning world.gravity has no effect
}

function initShaders() {
    const vertexShaderSource = document.getElementById("vs").textContent;
    const fragmentShaderSource = document.getElementById("fs").textContent;

    const vertexShader = new XenoGL.VertexShader(vertexShaderSource);
    const fragmentShader = new XenoGL.FragmentShader(fragmentShaderSource);
     
    program = new XenoGL.Program({
        vertexShader: vertexShader,
        fragmentShader: fragmentShader
    });
    
    xgl.addProgram(program);
}

async function initBuffers() {

    // 立方体の座標データを用意
    //             1.0 y 
    //              ^  -1.0 
    //              | / z
    //              |/       x
    // -1.0 -----------------> +1.0
    //            / |
    //      +1.0 /  |
    //           -1.0
    // 
    //         [7]------[6]
    //        / |      / |
    //      [3]------[2] |
    //       |  |     |  |
    //       | [4]----|-[5]
    //       |/       |/
    //      [0]------[1]
    //
    const positions = new Float32Array([ 
        // Front face
        -0.5, -0.5,  0.5, // v0
         0.5, -0.5,  0.5, // v1
         0.5,  0.5,  0.5, // v2
        -0.5,  0.5,  0.5, // v3
        // Back face
        -0.5, -0.5, -0.5, // v4
         0.5, -0.5, -0.5, // v5
         0.5,  0.5, -0.5, // v6
        -0.5,  0.5, -0.5, // v7
        // Top face
         0.5,  0.5,  0.5, // v2
        -0.5,  0.5,  0.5, // v3
        -0.5,  0.5, -0.5, // v7
         0.5,  0.5, -0.5, // v6
        // Bottom face
        -0.5, -0.5,  0.5, // v0
         0.5, -0.5,  0.5, // v1
         0.5, -0.5, -0.5, // v5
        -0.5, -0.5, -0.5, // v4
         // Right face
         0.5, -0.5,  0.5, // v1
         0.5,  0.5,  0.5, // v2
         0.5,  0.5, -0.5, // v6
         0.5, -0.5, -0.5, // v5
         // Left face
        -0.5, -0.5,  0.5, // v0
        -0.5,  0.5,  0.5, // v3
        -0.5,  0.5, -0.5, // v7
        -0.5, -0.5, -0.5  // v4
    ]);

    // Top face (vertices 8-11): the frog on the ground lies head to the left as seen from the camera,
    // as in the Babylon.js reference.
    const textureCoords = new Float32Array([ 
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
        0.0, 1.0,
    ]);
    
    const positionAttribute = new XenoGL.Attribute('position', 3);
    const positionBuffer = new XenoGL.ArrayBuffer({
        dataOrLength: positions,
        attributes: [positionAttribute],
        dataType: XenoGL.FLOAT
    });
    program.addBuffer(positionBuffer);

    const textureCoordAttribute = new XenoGL.Attribute('textureCoord', 2);
    const textureCoordBuffer = new XenoGL.ArrayBuffer({
        dataOrLength: textureCoords,
        attributes: [textureCoordAttribute],
        dataType: XenoGL.FLOAT
    });
    program.addBuffer(textureCoordBuffer);


    const indices = new Uint16Array([
         0,  1,  2,    0,  2 , 3,  // Front face
         4,  5,  6,    4,  6 , 7,  // Back face
         8,  9, 10,    8, 10, 11,  // Top face
        12, 13, 14,   12, 14, 15,  // Bottom face
        16, 17, 18,   16, 18, 19,  // Right face
        20, 21, 22,   20, 22, 23   // Left face
    ]);
    const indexBuffer = new XenoGL.ElementArrayBuffer({
        dataOrLength: indices,
        dataType: XenoGL.UNSIGNED_SHORT,
        usage: XenoGL.DYNAMIC_DRAW
    });
    
    program.addBuffer(indexBuffer);

    const textureSource = await fetch('../../../../assets/textures/frog.jpg')
        .then((res) => res.blob())
        // Upload the image bottom row first, so v = 1 is the top of the picture and the frog stands
        // upright on the cube's side faces.
        .then((blob) => createImageBitmap(blob, { imageOrientation: 'flipY' }));
    const texture = new XenoGL.Texture2D(textureSource);
    xgl.addTexture(texture);
    
    uMVMatrix = new XenoGL.Uniform('uMVMatrix');
    uPMatrix = new XenoGL.Uniform('uPMatrix');
    uTexture = new XenoGL.Uniform('uTexture');
    
    program.addUniform(uMVMatrix);
    program.addUniform(uPMatrix);
    program.addUniform(uTexture);

    uWire = new XenoGL.Uniform('uWire');
    uWireColor = new XenoGL.Uniform('uWireColor');
    program.addUniform(uWire);
    program.addUniform(uWireColor);
    uWire.setValue(0, XenoGL.FLOAT);
}

function addGround() {
    let groundShapec = new OIMO.ShapeConfig();
    groundShapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(10, 0.05, 10));
    // Materials as in the reference: the ground friction 0.1 / restitution 0.1, the cube friction
    // 0.2 / restitution 0.5 and mass 1.
    groundShapec.friction = 0.1;
    groundShapec.restitution = 0.1;
    let groundBodyc = new OIMO.RigidBodyConfig();
    groundBodyc.type = OIMO.RigidBodyType.STATIC;
    groundBodyc.position = new OIMO.Vec3(0, -2, 0);
    groundBody = new OIMO.RigidBody(groundBodyc);
    groundBody.addShape(new OIMO.Shape(groundShapec));
    world.addRigidBody(groundBody);
}

function addCube() {
    let shapec = new OIMO.ShapeConfig();
    shapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(2.5, 2.5, 2.5));
    shapec.density = 1 / 125; // mass 1
    shapec.friction = 0.2;
    shapec.restitution = 0.5;
    let bodyc = new OIMO.RigidBodyConfig();
    bodyc.type = OIMO.RigidBodyType.DYNAMIC;
    bodyc.position = new OIMO.Vec3(0, 10, 0);
    body = new OIMO.RigidBody(bodyc);
    // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
    // this right-handed frame, the angle about x is negative.
    body.setRotationXyz(new OIMO.Vec3(-Math.PI*10/180, 0, Math.PI*10/180));
    body.addShape(new OIMO.Shape(shapec));
    world.addRigidBody(body);
}

function animate() {
    draw();
    requestAnimationFrame(animate);
}

let rad = 0;
async function draw() {
    world.step(1/60);


    let pos = body.getPosition();
    let rot = body.getOrientation();

    // Camera
    const camera = new Vector3(0, 2, 20);
    const lookAt = new Vector3(0, 0, 0);
    const cameraUpDirection = new Vector3(0, 1, 0);
    const view = Matrix4.lookAt(camera, lookAt, cameraUpDirection);
    
    // Cube
    let pMatrix = Matrix4.perspective({fovYRadian: 0.8, aspectRatio: window.innerWidth/window.innerHeight, near: 0.1, far: 1000});
    let identity = Matrix4.identity();
    let translation = Matrix4.translation(pos.x, pos.y, pos.z);
    let q = new Quaternion(rot.x, rot.y, rot.z, rot.w);
    let rotation = q.toRotationMatrix4();
    let mvMatrix = identity.mulByMatrix4(view)
                           .mulByMatrix4(translation)
                           .mulByMatrix4(rotation)
                           .scale(5, 5, 5)
    
    if ( uMVMatrix !== undefined ) uMVMatrix.setMatrix(mvMatrix.values);
    if ( uPMatrix !== undefined ) uPMatrix.setMatrix(pMatrix.values);

    xgl.draw(XenoGL.TRIANGLES);
    drawColliderWireframe(false);

    // Ground
    pos = groundBody.getPosition();
    rot = groundBody.getOrientation();
    translation = Matrix4.translation(pos.x, pos.y, pos.z);
    q = new Quaternion(rot.x, rot.y, rot.z, rot.w);
    rotation = q.toRotationMatrix4();

    mvMatrix = identity.mulByMatrix4(view)
                       .mulByMatrix4(translation)
                       .mulByMatrix4(rotation)
                       .scale(20, 0.1, 20)
    
    if ( uMVMatrix !== undefined ) uMVMatrix.setMatrix(mvMatrix.values);
    if ( uPMatrix !== undefined ) uPMatrix.setMatrix(pMatrix.values);

    xgl.draw(XenoGL.TRIANGLES);
    drawColliderWireframe(true);
}

initWebGL();
initWorld();
initShaders();
initBuffers();
addGround();
addCube();
animate();
