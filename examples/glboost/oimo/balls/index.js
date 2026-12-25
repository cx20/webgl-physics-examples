const dataSet = [
    {imageFile:"../../../../assets/textures/Basketball.jpg", scale:1.0}, // Basketball.jpg
    {imageFile:"../../../../assets/textures/BeachBall.jpg",  scale:0.9}, // BeachBall.jpg
    {imageFile:"../../../../assets/textures/Football.jpg",   scale:1.0}, // Football.jpg
    {imageFile:"../../../../assets/textures/Softball.jpg",   scale:0.3}, // Softball.jpg
    {imageFile:"../../../../assets/textures/TennisBall.jpg", scale:0.3}, // TennisBall.jpg
];

// glboost var
let glBoostContext;
let renderer;
let camera;
let scene;
let meshs = [];

//oimo var
let world;
let G = -10, nG = -10;
let wakeup = false;
let bodys = [];

// collider wireframe (W key)
let debugMeshs = [];        // all collider wireframes (for the W toggle)
let pieceDebugMeshs = [];   // per-ball wireframes, parallel to bodys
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
    let canvas = document.getElementById("world");
    glBoostContext = new GLBoost.GLBoostMiddleContext(canvas);
    renderer = glBoostContext.createRenderer({ canvas: canvas, clearColor: {red:0.2, green:0.2, blue:0.3, alpha:1}});
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    scene = glBoostContext.createScene();

    // Reference view: eye (0, 2, 30) looking at the origin.
    // The camera controller multiplies the centre-to-eye vector by 1 / tan(fovy / 2), so the
    // offset given here is pre-divided by that.
    const eyeScale = Math.tan(45.84 / 2 * Math.PI / 180);
    camera = glBoostContext.createPerspectiveCamera({
        eye: new GLBoost.Vector3(0.0, 2 * eyeScale, 30 * eyeScale),
        center: new GLBoost.Vector3(0.0, 0.0, 0.0),
        up: new GLBoost.Vector3(0.0, 1.0, 0.0)
    }, {
        fovy: 45.84,
        aspect: window.innerWidth / window.innerHeight,
        zNear: 0.001,
        zFar: 300.0
    });
    camera.cameraController = glBoostContext.createCameraController();
    scene.addChild(camera);

    // Lights as in the reference: two directional lights and no ambient term, a weak one pointing
    // down ((0.2, -1, 0.2), intensity 0.2) and the main one travelling down and away from the camera
    // ((-0.5, -0.5, 0.5) in Babylon's left-handed frame, z mirrored here). A GLBoost directional
    // light points toward the light along (0, 1, 0) turned by its rotation in degrees, x first and
    // z last: (-cos x sin z, cos x cos z, sin x).
    const deg = 180 / Math.PI;
    const lights = [
        [0.2, [Math.asin(0.2 / Math.hypot(0.2, 1, 0.2)) * deg, 0, Math.atan2(0.2, 1) * deg]], // toward (-0.2, 1, 0.2)
        [1.0, [Math.asin(1 / Math.sqrt(3)) * deg, 0, -45]] // toward (0.5, 0.5, 0.5)
    ];
    for (const [intensity, rotate] of lights) {
        scene.addChild(glBoostContext.createDirectionalLight(new GLBoost.Vector3(intensity, intensity, intensity), new GLBoost.Vector3(rotate[0], rotate[1], rotate[2])));
    }
    // GLBoost's Lambert shader adds the ambient light times the material's ambient colour without
    // multiplying it by the surface colour, so an ambient light of 1 gives the boards their emissive
    // 0.5 (their ambient colour); every other lit material has a black ambient colour.
    scene.addChild(glBoostContext.createAmbientLight(new GLBoost.Vector3(1, 1, 1)));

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
    let max = 150;

    // Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a
    // ball friction 0.4 / restitution 0.8 and mass 1.
    world.add({
        type: "box",
        size: [40, 0.4, 40],
        pos: [0, -1.5, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 0.4,
        restitution: 0.6,
    });
    addGround([40, 0.4, 40], [0, -1.5, 0]);

    let boxDataSet = [
        { size:[5, 5,  0.5], pos:[  0, 1,-2.5], rot:[0,0,0] },
        { size:[5, 5,  0.5], pos:[  0, 1, 2.5], rot:[0,0,0] },
        { size:[ 0.5, 5, 5], pos:[-2.5, 1,  0], rot:[0,0,0] },
        { size:[ 0.5, 5, 5], pos:[ 2.5, 1,  0], rot:[0,0,0] }
    ];
    let surfaces = [];
    for ( let i = 0; i < boxDataSet.length; i++ ) {
        let size = boxDataSet[i].size
        let pos  = boxDataSet[i].pos;
        let rot  = boxDataSet[i].rot;

        surfaces[i] = world.add({
            type: "box",
            size: size,
            pos: pos,
            rot: rot,
            move: false,
            density: 1,
            friction: 0.4,
            restitution: 0.6,
        });

        addStaticBox(size, pos, rot);
    }

    let w;
    let textures = [];
    let materials = [];
    for (let i = 0; i < dataSet.length; i++) {
        let imageFile = dataSet[i].imageFile;

        textures[i] = glBoostContext.createTexture(imageFile);
        materials[i] = glBoostContext.createClassicMaterial();

        materials[i].setTexture(textures[i]);
        materials[i].shaderClass = GLBoost.LambertShader;
        materials[i].ambientColor = new GLBoost.Vector4(0, 0, 0, 1);
   }

    let x, y, z;
    let i = max;
    while (i--){
        x = -2.5 + Math.random() * 5;
        y = 5 + Math.random() * 10 + i * 0.02;
        z = -2.5 + Math.random() * 5;
        let pos = Math.floor(Math.random() * dataSet.length);
        w = 1.5 * dataSet[pos].scale; // diameter
        bodys[i] = world.add({
            type: "sphere",
            size: [w*0.5],
            pos: [x, y, z],
            rot: [0, 0, 0],
            move: true,
            density: 1 / (4 / 3 * Math.PI * (w * 0.5) ** 3), // mass 1, as in the reference
            friction: 0.4,
            restitution: 0.8,
        });
        let geoBox = glBoostContext.createSphere(w*0.5, 30, 30, null);
        meshs[i] = glBoostContext.createMesh(geoBox, materials[pos]);
        meshs[i].translate = new GLBoost.Vector3(x, y, z);
        scene.addChild(meshs[i]);

        // Per-ball collider wireframe (matches the Oimo sphere radius w*0.5)
        let wireGeo = createWireframeSphereGeometry(w*0.5, DEBUG_COLOR_DYNAMIC);
        let debugMesh = glBoostContext.createMesh(wireGeo, glBoostContext.createClassicMaterial());
        debugMesh.translate = new GLBoost.Vector3(x, y, z);
        scene.addChild(debugMesh);
        debugMeshs.push(debugMesh);
        pieceDebugMeshs[i] = debugMesh;
    }

    setWireframeVisible(showWireframe);
}

// The reference tiles the grass 2 x 2 on each face of the ground. createCube maps the whole picture
// on each face; the texcoords stay in geometry._vertices until the first draw uploads them.
function tileTexcoords(geometry, n) {
    const uv = geometry._vertices.texcoord;
    for (let i = 0; i < uv.length; i++) {
        uv[i] *= n;
    }
}

function addGround(size, position) {
    let geo = glBoostContext.createCube(new GLBoost.Vector3(size[0], size[1], size[2]), new GLBoost.Vector4(1, 1, 1, 1));
    tileTexcoords(geo, 2);
    let material = glBoostContext.createClassicMaterial();
    material.setTexture(glBoostContext.createTexture('../../../../assets/textures/grass.jpg'));
    material.shaderClass = GLBoost.LambertShader;
    material.ambientColor = new GLBoost.Vector4(0, 0, 0, 1);
    let mesh = glBoostContext.createMesh(geo, material);
    mesh.translate = new GLBoost.Vector3(position[0], position[1], position[2]);
    scene.addChild(mesh);
    addStaticWireframe(size, position);
}

// The reference boards are white, lit, emissive 0.5 (see the ambient light) and half transparent.
function addStaticBox(size, position, rotation) {
    let geo1 = glBoostContext.createCube(new GLBoost.Vector3(size[0], size[1], size[2]), new GLBoost.Vector4(1, 1, 1, 1));
    let material = glBoostContext.createClassicMaterial();
    material.shaderClass = GLBoost.LambertShader;
    material.ambientColor = new GLBoost.Vector4(0.5, 0.5, 0.5, 1);
    // The Lambert shader adds up the alpha of every directional light (two here) before the mesh's
    // opacity scales it, so an alpha of 0.5 and an opacity of 0.5 give the boards an alpha of 0.5.
    material.baseColor = new GLBoost.Vector4(1, 1, 1, 0.5);
    let mground1 = glBoostContext.createMesh(geo1, material);
    mground1.translate = new GLBoost.Vector3(position[0], position[1], position[2]);
    mground1.opacity = 0.5;
    mground1.dirty = true;
    scene.addChild( mground1 );
    addStaticWireframe(size, position);
}

function addStaticWireframe(size, position) {

    // Collider wireframe (matches the Oimo box, full size)
    let wireGeo = createWireframeBoxGeometry(size[0], size[1], size[2], DEBUG_COLOR_STATIC);
    let wireMesh = glBoostContext.createMesh(wireGeo, glBoostContext.createClassicMaterial());
    wireMesh.translate = new GLBoost.Vector3(position[0], position[1], position[2]);
    scene.addChild(wireMesh);
    debugMeshs.push(wireMesh);
}

function animate() {
    renderer.clearCanvas();
    renderer.draw(expression);
    
    world.step();
    
    let p, r, m, x, y, z;
    let i = bodys.length;
    let mesh;
    wakeup = false;

    if (G !== nG) {
        wakeup = true;
        G = nG;
    }

    while (i--) {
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
        if ( p.y < -10 ) {
            x = -2.5 + Math.random() * 5;
            y = 10 + Math.random() * 10;
            z = -2.5 + Math.random() * 5;
            bodys[i].resetPosition(x, y, z);
        }
    }

    requestAnimationFrame(animate);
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