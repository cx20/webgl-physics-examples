// A piece is 1.6 x 1.6 x 0.32 (DOT_SIZE x 0.8), as in the reference.
let DOT_SIZE = 2;
const PIECE_COUNT = 300;

// Head-on framing of the reference: 45 deg FOV with the camera 40 units from the origin.
const CAMERA_FOVY = 45;
const CAMERA_DISTANCE = 40;

GLBoost.CONSOLE_OUT_FOR_DEBUGGING = true;

// glboost var
let canvas = document.getElementById("world");
let glBoostContext = new GLBoost.GLBoostMiddleContext(canvas);
let renderer;
let camera;
let scene;
let meshs = [];
let expression;

//oimo var
let world;
let G = -10, nG = -10;
let wakeup = false;
let bodys = [];

// collider wireframe (W key)
let debugMeshs = [];        // all collider wireframes (for the W toggle)
let pieceDebugMeshs = [];   // per-piece wireframes, parallel to bodys
let showWireframe = true;
const DEBUG_COLOR_DYNAMIC = new GLBoost.Vector4(1.0, 0.5, 0.2, 1.0);
const DEBUG_COLOR_STATIC = new GLBoost.Vector4(0.2, 1.0, 0.4, 1.0);

init();

// GLBoost sizes the canvas in device pixels only, so set its CSS size too, and keep the camera's
// aspect ratio when the window is resized or the phone is rotated.
function resizeCanvas() {
    const canvas = document.getElementById("world");
    renderer.resize(Math.round(window.innerWidth * window.devicePixelRatio), Math.round(window.innerHeight * window.devicePixelRatio));
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    if (camera) camera.aspect = window.innerWidth / window.innerHeight;
}

function init() {
    scene = glBoostContext.createScene();
    renderer = glBoostContext.createRenderer({
        canvas: canvas,
        clearColor: {red: 0.17, green: 0.18, blue: 0.22, alpha: 1}
    });
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    // GLBoost's camera controller rescales the eye->center distance by 1 / tan(fovy/2), so
    // pre-multiply by tan(fovy/2) to keep the framing.
    let eyeZ = CAMERA_DISTANCE * Math.tan((CAMERA_FOVY / 2) * Math.PI / 180);
    camera = glBoostContext.createPerspectiveCamera({
        eye: new GLBoost.Vector3(0, 0, eyeZ),
        center: new GLBoost.Vector3(0.0, 0.0, 0.0),
        up: new GLBoost.Vector3(0.0, 1.0, 0.0)
    }, {
        fovy: CAMERA_FOVY,
        aspect: window.innerWidth / window.innerHeight,
        zNear: 0.1,
        zFar: 1000.0
    });
    camera.cameraController = glBoostContext.createCameraController();
    scene.addChild(camera);

    // The same two lights as the GLBoost + Havok cell.
    let directionalLight1 = glBoostContext.createDirectionalLight(new GLBoost.Vector3(0.8, 0.8, 0.8), new GLBoost.Vector3(30, 30, 30));
    scene.addChild( directionalLight1 );
    let directionalLight2 = glBoostContext.createDirectionalLight(new GLBoost.Vector3(0.6, 0.6, 0.6), new GLBoost.Vector3(-30, -30, -30));
    scene.addChild( directionalLight2 );

    // Ground: a 13 x 0.1 x 13 slab at y = -10 (no walls) that the heap overflows, as in the reference.
    let geo1 = glBoostContext.createCube(new GLBoost.Vector3(13, 0.1, 13), new GLBoost.Vector4(0.24, 0.25, 0.26, 1));
    let material = glBoostContext.createClassicMaterial();
    //material.shaderClass = GLBoost.PhongShader;
    material.shaderClass = GLBoost.HalfLambertShader;
    let mground1 = glBoostContext.createMesh(geo1, material);
    //mground1.translate.y = -50;
    let tmpVector3 = mground1.translate;
    mground1.translate = new GLBoost.Vector3(tmpVector3.x, tmpVector3.y - 10, tmpVector3.z);
    mground1.dirty = true;
    scene.addChild( mground1 );

    // Ground collider wireframe (matches the Oimo ground box, full size 13x0.1x13)
    let groundWireGeo = createWireframeBoxGeometry(13, 0.1, 13, DEBUG_COLOR_STATIC);
    let groundWireMesh = glBoostContext.createMesh(groundWireGeo, glBoostContext.createClassicMaterial());
    groundWireMesh.translate = new GLBoost.Vector3(0, -10, 0);
    scene.addChild(groundWireMesh);
    debugMeshs.push(groundWireMesh);

    // oimo init
    world = new OIMO.World({ 
        timestep: 1/60, 
        iterations: 8, 
        broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
        worldscale: 1, // scale full world 
        random: true,  // randomize sample
        info: false,   // calculate statistic or not
        gravity: [0,-9.81,0] 
    });

    populate();

    // loop
    //scene.prepareForRender();
    expression = glBoostContext.createExpressionAndRenderPasses(1);
    expression.renderPasses[0].scene = scene;
    expression.prepareToRender();
    loop();
}

function populate() {
    
    let max = PIECE_COUNT;

    // reset old
    clearMesh();

    let ground2 = world.add({
        type: "box",
        size: [13, 0.1, 13],
        pos: [0, -10, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 0.5,
        restitution: 0.0,
    });

    let w = DOT_SIZE * 0.8 * 1.0;
    let h = DOT_SIZE * 0.8 * 1.0;
    let d = DOT_SIZE * 0.8 * 0.2;

    let positions = [
        // Front face
        [-0.5 * w,  -0.5 * h,  0.7 * d], // v0
        [ 0.5 * w,  -0.5 * h,  0.7 * d], // v1
        [ 0.35 * w,  0.5 * h,  0.4 * d], // v2
        [-0.35 * w,  0.5 * h,  0.4 * d], // v3
        // Back face
        [-0.5 * w,  -0.5 * h, -0.7 * d], // v4
        [ 0.5 * w,  -0.5 * h, -0.7 * d], // v5
        [ 0.35 * w,  0.5 * h, -0.4 * d], // v6
        [-0.35 * w,  0.5 * h, -0.4 * d], // v7
        // Top face
        [ 0.35 * w,  0.5 * h,  0.4 * d], // v2
        [-0.35 * w,  0.5 * h,  0.4 * d], // v3
        [-0.35 * w,  0.5 * h, -0.4 * d], // v7
        [ 0.35 * w,  0.5 * h, -0.4 * d], // v6
        // Bottom face
        [-0.5 * w,  -0.5 * h,  0.7 * d], // v0
        [ 0.5 * w,  -0.5 * h,  0.7 * d], // v1
        [ 0.5 * w,  -0.5 * h, -0.7 * d], // v5
        [-0.5 * w,  -0.5 * h, -0.7 * d], // v4
        // Right face
        [ 0.5 * w,  -0.5 * h,  0.7 * d], // v1
        [ 0.35 * w,  0.5 * h,  0.4 * d], // v2
        [ 0.35 * w,  0.5 * h, -0.4 * d], // v6
        [ 0.5 * w,  -0.5 * h, -0.7 * d], // v5
        // Left face
        [-0.5 * w,  -0.5 * h,  0.7 * d], // v0
        [-0.35 * w,  0.5 * h,  0.4 * d], // v3
        [-0.35 * w,  0.5 * h, -0.4 * d], // v7
        [-0.5 * w,  -0.5 * h, -0.7 * d], // v4
        // Front2 face
        [-0.35 * w,  0.5 * h,  0.4 * d],  // v3
        [ 0.35 * w,  0.5 * h,  0.4 * d],  // v2
        [ 0.0 * w,   0.6 * h,  0.35 * d], // v8
        // Back2 face
        [-0.35 * w,  0.5 * h, -0.4 * d],  // v7
        [ 0.35 * w,  0.5 * h, -0.4 * d],  // v6
        [ 0.0 * w,   0.6 * h, -0.35 * d], // v9
        // Right2 Face
        [ 0.35 * w,  0.5 * h,  0.4 * d],  // v2
        [ 0.35 * w,  0.5 * h, -0.4 * d],  // v6
        [ 0.0 * w,   0.6 * h, -0.35 * d], // v9
        [ 0.0 * w,   0.6 * h,  0.35 * d], // v8
        // Left2 Face
        [-0.35 * w,  0.5 * h,  0.4 * d],  // v3
        [-0.35 * w,  0.5 * h, -0.4 * d],  // v7
        [ 0.0 * w,   0.6 * h, -0.35 * d], // v9
        [ 0.0 * w,   0.6 * h,  0.35 * d]  // v8
    ];
    
    let texcoords = [
        // Front face
        [0.5,          0.5], // v1
        [0.75,         0.5], // v0
        [0.75 -0.25/8, 1.0], // v3
        [0.5  +0.25/8, 1.0], // v2

        // Back face
        [0.5 ,         0.5], // v5
        [0.25,         0.5], // v4
        [0.25 +0.25/8, 1.0], // v7
        [0.5  -0.25/8, 1.0], // v6
        
        // Top face
        [0.75, 0.5], // v2
        [0.5,  0.5], // v3
        [0.5,  0.0], // v7
        [0.75, 0.0], // v6
        
        // Bottom face
        [0.0,  0.5], // v0
        [0.25, 0.5], // v1
        [0.25, 1.0], // v5
        [0.0,  1.0], // v4
        
        // Right face
        [0.0,  0.5], // v1
        [0.0,  0.0], // v2
        [0.25, 0.0], // v6
        [0.25, 0.5], // v5
        
        // Left face
        [0.5,  0.5], // v0
        [0.5,  0.0], // v3
        [0.25, 0.0], // v7
        [0.25, 0.5], // v4
        
        // Front2 face
        [0.75,  0.0], // v3
        [1.0,   0.0], // v2
        [1.0,   0.5], // v8
        // Back2 face
        [0.75,  0.0], // v7
        [1.0,   0.0], // v6
        [1.0,   0.5], // v9
        // Right2 Face
        [0.75,  0.0], // v2
        [1.0,   0.0], // v6
        [1.0,   0.5], // v9
        [0.75,  0.5], // v8
        // Left2 Face
        [0.75,  0.0], // v3
        [1.0,   0.0], // v7
        [1.0,   0.5], // v9
        [0.75,  0.5]  // v8
    ];

    let indices = [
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
    ];

    let geometry = glBoostContext.createGeometry();
    let texture = glBoostContext.createTexture('../../../../assets/textures/shogi_001/shogi.png');
    let material = glBoostContext.createClassicMaterial();
    material.setTexture(texture);
    //material.shaderClass = GLBoost.PhongShader;
    material.shaderClass = GLBoost.HalfLambertShader;
    geometry.setVerticesData({
        position: positions,
        texcoord: texcoords
    }, [indices], GLBoost.TRIANGLE);

    // The piece's box collider spans the thick end of the wedge (-0.7 d .. 0.7 d), as in the other
    // Oimo shogi cells.
    let colliderD = d * 1.4;

    // Shared collider wireframe (one geometry/material reused by every piece),
    // matching the Oimo piece box [w, h, colliderD].
    let pieceWireGeo = createWireframeBoxGeometry(w, h, colliderD, DEBUG_COLOR_DYNAMIC);
    let pieceWireMaterial = glBoostContext.createClassicMaterial();

    for (let i = 0; i < max; i++) {
        // As in the reference: x, z in -7.5..7.5, y in 15..30, random orientation,
        // friction 0.5 / restitution 0.
        let x = (Math.random() - 0.5) * 15;
        let y = (Math.random() + 1.0) * 15;
        let z = (Math.random() - 0.5) * 15;
        bodys[i] = world.add({
            type: "box",
            size: [w, h, colliderD],
            pos: [x, y, z],
            rot: [Math.random() * 360, Math.random() * 360, Math.random() * 360],
            move: true,
            density: 1,
            friction: 0.5,
            restitution: 0.0,
        });
        let mesh = glBoostContext.createMesh(geometry, material);
        meshs[i] = mesh;
        meshs[i].translate = new GLBoost.Vector3(x, y, z);
        scene.addChild(meshs[i]);

        // Per-piece collider wireframe (shares geometry/material with the others)
        let debugMesh = glBoostContext.createMesh(pieceWireGeo, pieceWireMaterial);
        debugMesh.translate = new GLBoost.Vector3(x, y, z);
        scene.addChild(debugMesh);
        debugMeshs.push(debugMesh);
        pieceDebugMeshs[i] = debugMesh;
    }

    setWireframeVisible(showWireframe);
}

function clearMesh(){
}

// Build a box-edge wireframe geometry (full size w x h x d, centred on the origin)
// as GL LINES, with a per-vertex colour so it draws as a solid coloured outline.
function createWireframeBoxGeometry(w, h, d, color) {
    let x = w / 2, y = h / 2, z = d / 2;
    let c = [
        new GLBoost.Vector3(-x, -y, -z), // 0
        new GLBoost.Vector3( x, -y, -z), // 1
        new GLBoost.Vector3( x,  y, -z), // 2
        new GLBoost.Vector3(-x,  y, -z), // 3
        new GLBoost.Vector3(-x, -y,  z), // 4
        new GLBoost.Vector3( x, -y,  z), // 5
        new GLBoost.Vector3( x,  y,  z), // 6
        new GLBoost.Vector3(-x,  y,  z)  // 7
    ];
    let edges = [
        [0, 1], [1, 5], [5, 4], [4, 0], // bottom face
        [3, 2], [2, 6], [6, 7], [7, 3], // top face
        [0, 3], [1, 2], [5, 6], [4, 7]  // verticals
    ];
    let positions = [];
    let colors = [];
    for (let e = 0; e < edges.length; e++) {
        positions.push(c[edges[e][0]]);
        positions.push(c[edges[e][1]]);
        colors.push(color);
        colors.push(color);
    }
    let geometry = glBoostContext.createGeometry();
    geometry.setVerticesData({
        position: positions,
        color: colors
    }, null, GLBoost.LINES);
    return geometry;
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (let i = 0; i < debugMeshs.length; i++) {
        debugMeshs[i].isVisible = visible;
    }
    let hint = document.getElementById('hint');
    if (hint) {
        hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
    }
}

window.addEventListener('keydown', function(event) {
    if (event.repeat) return;
    if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});

// MAIN LOOP

function loop() {
    renderer.clearCanvas();
    renderer.draw(expression);
    
    world.step();
    
    let p, r, m, x, y, z;
    let mesh;

    for ( let i = 0; i < bodys.length; i++ ) {
        let body = bodys[i];
        mesh = meshs[i];
        let p = body.getPosition();
        let q = body.getQuaternion();
        mesh.translate = new GLBoost.Vector3(p.x, p.y, p.z);
        mesh.quaternion = new GLBoost.Quaternion(q.x, q.y, q.z, q.w);
        let debugMesh = pieceDebugMeshs[i];
        if ( debugMesh ) {
            debugMesh.translate = new GLBoost.Vector3(p.x, p.y, p.z);
            debugMesh.quaternion = new GLBoost.Quaternion(q.x, q.y, q.z, q.w);
        }
        if ( p.y < -15 ) {
            // A piece that fell off the slab drops again from the spawn region, as in the reference.
            let x = (Math.random() - 0.5) * 15;
            let y = (Math.random() + 1.0) * 15;
            let z = (Math.random() - 0.5) * 15;
            bodys[i].resetPosition(x, y, z);
            bodys[i].resetRotation(Math.random() * 360, Math.random() * 360, Math.random() * 360);
        }
    }

    requestAnimationFrame(loop);
}