// Eraser box half-extents 2.0 x 0.4 x 1.0 (full 4.0 x 0.8 x 2.0), matching the reference Havok
// eraser sample.
// collider wireframe (W key)
let debugMeshs = [];        // all collider wireframes (for the W toggle)
let debugLinks = [];        // wireframe / drawn mesh pairs, synced every frame
let debugGeometries = {};   // one shared geometry per shape, size and colour
let debugMaterial = null;
let showWireframe = true;
const DEBUG_COLOR_DYNAMIC = new GLBoost.Vector4(1.0, 0.5, 0.2, 1.0);
const DEBUG_COLOR_STATIC = new GLBoost.Vector4(0.2, 1.0, 0.4, 1.0);

// Outline of a collider: a 'box' with its full size, or a 'sphere' with its radius in size[0].
// It follows the drawn mesh `source`; a collider without one stays at `position`.
function addColliderWireframe(type, size, source, isStatic, position) {
    let key = type + ':' + size.join(',') + ':' + isStatic;
    if (!debugGeometries[key]) {
        let color = isStatic ? DEBUG_COLOR_STATIC : DEBUG_COLOR_DYNAMIC;
        debugGeometries[key] = type === 'sphere'
            ? createWireframeSphereGeometry(size[0], color)
            : createWireframeBoxGeometry(size[0], size[1], size[2], color);
    }
    if (!debugMaterial) {
        debugMaterial = glBoostContext.createClassicMaterial();
    }
    let mesh = glBoostContext.createMesh(debugGeometries[key], debugMaterial);
    if (position) {
        mesh.translate = new GLBoost.Vector3(position[0], position[1], position[2]);
    }
    mesh.isVisible = showWireframe;
    scene.addChild(mesh);
    debugMeshs.push(mesh);
    if (source) {
        debugLinks.push({ mesh: mesh, source: source });
    }
    return mesh;
}

function syncColliderWireframes() {
    for (let i = 0; i < debugLinks.length; i++) {
        let t = debugLinks[i].source.translate;
        let q = debugLinks[i].source.quaternion;
        debugLinks[i].mesh.translate = new GLBoost.Vector3(t.x, t.y, t.z);
        if (q) {
            debugLinks[i].mesh.quaternion = new GLBoost.Quaternion(q.x, q.y, q.z, q.w);
        }
    }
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

// Build a sphere wireframe geometry (radius r, centred on the origin) as three
// great circles drawn with GL LINES, with a per-vertex colour.
function createWireframeSphereGeometry(r, color) {
    let SEG = 24;
    let positions = [];
    let colors = [];
    for (let ring = 0; ring < 3; ring++) {
        for (let i = 0; i < SEG; i++) {
            let a0 = (i / SEG) * Math.PI * 2;
            let a1 = ((i + 1) / SEG) * Math.PI * 2;
            let p0, p1;
            if (ring === 0) {
                p0 = new GLBoost.Vector3(Math.cos(a0) * r, Math.sin(a0) * r, 0);
                p1 = new GLBoost.Vector3(Math.cos(a1) * r, Math.sin(a1) * r, 0);
            } else if (ring === 1) {
                p0 = new GLBoost.Vector3(Math.cos(a0) * r, 0, Math.sin(a0) * r);
                p1 = new GLBoost.Vector3(Math.cos(a1) * r, 0, Math.sin(a1) * r);
            } else {
                p0 = new GLBoost.Vector3(0, Math.cos(a0) * r, Math.sin(a0) * r);
                p1 = new GLBoost.Vector3(0, Math.cos(a1) * r, Math.sin(a1) * r);
            }
            positions.push(p0);
            positions.push(p1);
            colors.push(color);
            colors.push(color);
        }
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

const W = 2.0;
const H = 0.4;
const D = 1.0;

// glboost var
let renderer;
let camera;
let scene;
let meshs = [];

//oimo var
let world;
let G = -10, nG = -10;
let wakeup = false;
let bodys = [];

// Cube data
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
let positions = [
    // Front face
    [-W, -H,  D], // v0
    [ W, -H,  D], // v1
    [ W,  H,  D], // v2
    [-W,  H,  D], // v3
    // Back face
    [-W, -H, -D], // v4
    [ W, -H, -D], // v5
    [ W,  H, -D], // v6
    [-W,  H, -D], // v7
    // Top face
    [ W,  H,  D], // v2
    [-W,  H,  D], // v3
    [-W,  H, -D], // v7
    [ W,  H, -D], // v6
    // Bottom face
    [-W, -H,  D], // v0
    [ W, -H,  D], // v1
    [ W, -H, -D], // v5
    [-W, -H, -D], // v4
    // Right face
    [ W, -H,  D], // v1
    [ W,  H,  D], // v2
    [ W,  H, -D], // v6
    [ W, -H, -D], // v5
    // Left face
    [-W, -H,  D], // v0
    [-W,  H,  D], // v3
    [-W,  H, -D], // v7
    [-W, -H, -D]  // v4
];

let texcoords = [
    // Front face
    [0.5,  1.0], // v0
    [0.75, 1.0], // v1
    [0.75, 0.5], // v2
    [0.5,  0.5], // v3

    // Back face
    [0.25, 1.0], // v4
    [0.5,  1.0], // v5
    [0.5,  0.5], // v6
    [0.25, 0.5], // v7

    // Top face
    [0.75, 0.5], // v2
    [0.5,  0.5], // v3
    [0.5,  0.0], // v7
    [0.75, 0.0], // v6

    // Bottom face
    [0.0,  1.0], // v0
    [0.25, 1.0], // v1
    [0.25, 0.5], // v5
    [0.0,  0.5], // v4

    // Right face
    [0.0,  0.5], // v1
    [0.0,  0.0], // v2
    [0.25, 0.0], // v6
    [0.25, 0.5], // v5

    // Left face
    [0.5,  0.5], // v0
    [0.5,  0.0], // v3
    [0.25, 0.0], // v7
    [0.25, 0.5]  // v4
];

let indices = [
     0,  1,  2,    0,  2 , 3,  // Front face
     4,  5,  6,    4,  6 , 7,  // Back face
     8,  9, 10,    8, 10, 11,  // Top face
    12, 13, 14,   12, 14, 15,  // Bottom face
    16, 17, 18,   16, 18, 19,  // Right face
    20, 21, 22,   20, 22, 23   // Left face
];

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
    let canvas = document.getElementById("world");
    glBoostContext = new GLBoost.GLBoostMiddleContext(canvas);
    renderer = glBoostContext.createRenderer({ canvas: canvas, clearColor: {red:0.5, green:0.5, blue:0.8, alpha:1}});
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    scene = glBoostContext.createScene();

    renderer = glBoostContext.createRenderer({
        canvas: canvas,
        clearColor: {red: 0.5, green: 0.5, blue: 0.8, alpha: 1}
    });

    // Head-on camera matching the reference Havok eraser sample (eye at (0,0,40) looking at the
    // origin, 45 deg FOV). GLBoost's camera controller rescales the eye->center distance by
    // 1 / tan(fovy/2), so pre-multiply by tan(fovy/2) to keep the framing.
    camera = glBoostContext.createPerspectiveCamera({
        eye: new GLBoost.Vector3(0.0, 0.0, 40.0 * Math.tan((45.0 / 2) * Math.PI / 180)),
        center: new GLBoost.Vector3(0.0, 0.0, 0.0),
        up: new GLBoost.Vector3(0.0, 1.0, 0.0)
    }, {
        fovy: 45.0,
        aspect: window.innerWidth / window.innerHeight,
        zNear: 0.1,
        zFar: 1000.0
    });
    camera.cameraController = glBoostContext.createCameraController();
    scene.addChild(camera);

    let directionalLight1 = glBoostContext.createDirectionalLight(new GLBoost.Vector3(1, 1, 1), new GLBoost.Vector3(30, 30, 30));
    scene.addChild( directionalLight1 );
    let directionalLight2 = glBoostContext.createDirectionalLight(new GLBoost.Vector3(1, 1, 1), new GLBoost.Vector3(-30, -30, -30));
    scene.addChild( directionalLight2 );
    
    // Small low floor (no walls), matching the reference Havok eraser sample: a 20 x 0.1 x 20 slab
    // at y = -10 that the heap overflows.
    let geo1 = glBoostContext.createCube(new GLBoost.Vector3(20, 0.1, 20), new GLBoost.Vector4(0.7, 0.7, 0.7, 1.0));
    let material = glBoostContext.createClassicMaterial();
    material.shaderClass = GLBoost.PhongShader;
    let mground1 = glBoostContext.createMesh(geo1, material);
    mground1.translate = new GLBoost.Vector3(0, -10, 0);
    mground1.dirty = true;
    scene.addChild( mground1 );
    addColliderWireframe('box', [20, 0.1, 20], mground1, true);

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

    // animate
    expression = glBoostContext.createExpressionAndRenderPasses(1);
    expression.renderPasses[0].scene = scene;
    expression.prepareToRender();

    animate();
}

function populate() {
    
    let max = 200;

    let ground2 = world.add({
        type: "box",
        size: [20, 0.1, 20],
        pos: [0, -10, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 0.5,
        restitution: 0.1,
    });

    // Eraser full extents 4.0 x 0.8 x 2.0.
    let w = 4.0;
    let h = 0.8;
    let d = 2.0;

    let texture = glBoostContext.createTexture('../../../../assets/textures/eraser_001/eraser.png');
    let material = glBoostContext.createClassicMaterial();
    material.setTexture(texture);


    for (let i = 0; i < max; i++) {
        // Spawn over x,z in [-6,6] and y in [14,28].
        let x = (Math.random() * 12) - 6;
        let y = (Math.random() * 14) + 14;
        let z = (Math.random() * 12) - 6;
        bodys[i] = world.add({
            type: "box",
            size: [w, h, d],
            pos: [x, y, z],
            rot: [0, 0, 0],
            move: true,
            density: 1,
            friction: 0.5,
            restitution: 0.1,
        });

        let color = new GLBoost.Vector4(1, 1, 1, 1);
        let geoBox = glBoostContext.createGeometry();
        geoBox.setVerticesData({
            position: positions,
            texcoord: texcoords
        }, [indices], GLBoost.TRIANGLE);

        meshs[i] = glBoostContext.createMesh(geoBox, material);
        meshs[i].translate = new GLBoost.Vector3(x, y, z);
        scene.addChild(meshs[i]);
        addColliderWireframe('box', [w, h, d], meshs[i], false);
    }
}

function animate() {
    renderer.clearCanvas();
    syncColliderWireframes();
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
        if ( p.y < -15 ) {
            let x = (Math.random() * 12) - 6;
            let y = (Math.random() * 14) + 14;
            let z = (Math.random() * 12) - 6;
            bodys[i].resetPosition(x, y, z);
        }
    }

    requestAnimationFrame(animate);
}
