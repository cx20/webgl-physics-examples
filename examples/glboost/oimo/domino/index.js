// ‥‥‥‥‥‥‥‥‥‥‥‥‥□□□
// ‥‥‥‥‥‥〓〓〓〓〓‥‥□□□
// ‥‥‥‥‥〓〓〓〓〓〓〓〓〓□□
// ‥‥‥‥‥■■■□□■□‥■■■
// ‥‥‥‥■□■□□□■□□■■■
// ‥‥‥‥■□■■□□□■□□□■
// ‥‥‥‥■■□□□□■■■■■‥
// ‥‥‥‥‥‥□□□□□□□■‥‥
// ‥‥■■■■■〓■■■〓■‥‥‥
// ‥■■■■■■■〓■■■〓‥‥■
// □□■■■■■■〓〓〓〓〓‥‥■
// □□□‥〓〓■〓〓□〓〓□〓■■
// ‥□‥■〓〓〓〓〓〓〓〓〓〓■■
// ‥‥■■■〓〓〓〓〓〓〓〓〓■■
// ‥■■■〓〓〓〓〓〓〓‥‥‥‥‥
// ‥■‥‥〓〓〓〓‥‥‥‥‥‥‥‥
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

let dataSet = [
    "無","無","無","無","無","無","無","無","無","無","無","無","無","肌","肌","肌",
    "無","無","無","無","無","無","赤","赤","赤","赤","赤","無","無","肌","肌","肌",
    "無","無","無","無","無","赤","赤","赤","赤","赤","赤","赤","赤","赤","肌","肌",
    "無","無","無","無","無","茶","茶","茶","肌","肌","茶","肌","無","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","肌","肌","肌","茶","肌","肌","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","茶","肌","肌","肌","茶","肌","肌","肌","赤",
    "無","無","無","無","茶","茶","肌","肌","肌","肌","茶","茶","茶","茶","赤","無",
    "無","無","無","無","無","無","肌","肌","肌","肌","肌","肌","肌","赤","無","無",
    "無","無","赤","赤","赤","赤","赤","青","赤","赤","赤","青","赤","無","無","無",
    "無","赤","赤","赤","赤","赤","赤","赤","青","赤","赤","赤","青","無","無","茶",
    "肌","肌","赤","赤","赤","赤","赤","赤","青","青","青","青","青","無","無","茶",
    "肌","肌","肌","無","青","青","赤","青","青","黄","青","青","黄","青","茶","茶",
    "無","肌","無","茶","青","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","無","茶","茶","茶","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","茶","茶","茶","青","青","青","青","青","青","青","無","無","無","無","無",
    "無","茶","無","無","青","青","青","青","無","無","無","無","無","無","無","無"
];

function getRgbColor( c )
{
    let colorHash = {
        "無":{r:0xDC,g:0xAA,b:0x6B},
        "白":{r:0xff,g:0xff,b:0xff},
        "肌":{r:0xff,g:0xcc,b:0xcc},
        "茶":{r:0x80,g:0x00,b:0x00},
        "赤":{r:0xff,g:0x00,b:0x00},
        "黄":{r:0xff,g:0xff,b:0x00},
        "緑":{r:0x00,g:0xff,b:0x00},
        "水":{r:0x00,g:0xff,b:0xff},
        "青":{r:0x00,g:0x00,b:0xff},
        "紫":{r:0x80,g:0x00,b:0x80}
    };
    return colorHash[ c ];
}

// glboost var
let canvas;
let renderer;
let camera;
let scene;
let meshs = [];
let glBoostContext;
let mground1;

//oimo var
let world;
let groundBody;
let G = -10;
let bodys = [];

init();

// The reference tiles the grass 2 x 2 on each face of the ground. createCube maps the whole picture
// on each face; the texcoords stay in geometry._vertices until the first draw uploads them.
function tileTexcoords(geometry, n) {
    const uv = geometry._vertices.texcoord;
    for (let i = 0; i < uv.length; i++) {
        uv[i] *= n;
    }
}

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
    canvas = document.getElementById("world");
    glBoostContext = new GLBoost.GLBoostMiddleContext(canvas);
    renderer = glBoostContext.createRenderer({ canvas: canvas, clearColor: {red:0.2, green:0.2, blue:0.3, alpha:1}});
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    scene = glBoostContext.createScene();

    // Reference view: eye (0, 10, 30) looking at the origin.
    // The camera controller multiplies the centre-to-eye vector by 1 / tan(fovy / 2), so the
    // offset given here is pre-divided by that.
    const eyeScale = Math.tan(45.84 / 2 * Math.PI / 180);
    camera = glBoostContext.createPerspectiveCamera({
        eye: new GLBoost.Vector3(0.0, 10 * eyeScale, 30 * eyeScale),
        center: new GLBoost.Vector3(0.0, 0.0, 0.0),
        up: new GLBoost.Vector3(0.0, 1.0, 0.0)
    }, {
        fovy: 45.84,
        aspect: window.innerWidth / window.innerHeight,
        zNear: 0.01,
        zFar: 300.0
    });
    camera.cameraController = glBoostContext.createCameraController();
    scene.addChild(camera);

    // Lights: the reference has a hemispheric light from above (black ground colour) and a directional
    // light travelling down and away from the camera ((0, -1, 0.5) in Babylon's left-handed frame).
    // Babylon multiplies the colour by the sum of the two and clamps afterwards, so a face turned up
    // shows the colour x 1.89 (a pale tint), the faces turned to the camera x 0.95 and the sides x 0.5.
    // GLBoost's shaders take no hemispheric light, and its ambient term is not multiplied by the colour,
    // so directional lights stand in for it: 1 from straight above, 0.5 from the camera's side and 0.5
    // from either side (+x, -x). A GLBoost directional light points toward the light along (0, 1, 0)
    // turned by its rotation in degrees: 26.57 degrees about x gives (0, 1, 0.5), 90 about x gives
    // (0, 0, 1), -90 / 90 about z give (1, 0, 0) / (-1, 0, 0).
    const lights = [
        [1.0, [Math.atan2(0.5, 1) * 180 / Math.PI, 0, 0]], // the reference's directional light
        [1.0, [0, 0, 0]],
        [0.5, [90, 0, 0]],
        [0.5, [0, 0, -90]],
        [0.5, [0, 0, 90]]
    ];
    for (const [intensity, rotate] of lights) {
        scene.addChild(glBoostContext.createDirectionalLight(new GLBoost.Vector3(intensity, intensity, intensity), new GLBoost.Vector3(rotate[0], rotate[1], rotate[2])));
    }

    let texture = glBoostContext.createTexture('../../../../assets/textures/grass.jpg');
    let material = glBoostContext.createClassicMaterial();
    material.setTexture(texture);
    material.baseColor = new GLBoost.Vector4(1, 1, 1, 1);

    let geo1 = glBoostContext.createCube(new GLBoost.Vector3(40, 0.4, 40), new GLBoost.Vector4(1, 1, 1, 1));
    tileTexcoords(geo1, 2);
    mground1 = glBoostContext.createMesh(geo1, material);
    mground1.dirty = true;
    scene.addChild(mground1);
    addColliderWireframe('box', [40, 0.4, 40], mground1, true);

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
    expression = glBoostContext.createExpressionAndRenderPasses(1);
    expression.renderPasses[0].scene = scene;
    expression.prepareToRender();

    animate();
}

// The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
// y = -2 (2 x 2 tiles), 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, and a football
// (diameter 1.5) above the first piece of each row. Materials as in the reference: ground friction 1 /
// restitution 1, the dominoes and the balls Babylon's defaults (0.2 / 0.2); every piece weighs 1.
function populate() {
    // reset old
    world.clear();

    groundBody = world.add({
        type: "box",
        size: [40, 0.4, 40],
        pos: [0, -2, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 1.0,
        restitution: 1.0,
    });

    let p = groundBody.getPosition();
    let q = groundBody.getQuaternion();
    mground1.translate = new GLBoost.Vector3(p.x, p.y, p.z);
    mground1.quaternion = new GLBoost.Quaternion(q.x, q.y, q.z, q.w);

    let w = 0.2;
    let h = 1.8;
    let d = 1.5;
    let groundTop = -2 + 0.2;

    let i;
    for ( let row = 0; row < 16; row++ ) {
        for ( let col = 0; col < 16; col++ ) {
            i = col + (15 - row) * 16;
            let c = getRgbColor(dataSet[i]);
            bodys.push(world.add({
                type: "box",
                size: [w, h, d],
                pos: [-10 + col * 1.5, groundTop + h / 2, 15 - row * 1.8],
                rot: [0, 0, 0],
                move: true,
                density: 1 / (w * h * d),
                friction: 0.2,
                restitution: 0.2,
            }));

            let material = glBoostContext.createClassicMaterial();
            material.shaderClass = GLBoost.PhongShader;
            let color = new GLBoost.Vector4(c.r / 0xff, c.g / 0xff, c.b / 0xff, 1.0);
            let geoBox = glBoostContext.createCube(new GLBoost.Vector3(w, h, d), color);

            let mesh = glBoostContext.createMesh(geoBox, material);
            meshs.push(mesh);
            scene.addChild(mesh);
            addColliderWireframe('box', [w, h, d], mesh, false);
        }
    }

    // The reference footballs are emissive white: the picture as it is, not lit.
    let r = 0.75;
    let texture = glBoostContext.createTexture("../../../../assets/textures/football.png");  // football.png
    for ( let row = 0; row < 16; row++ ) {
        bodys.push(world.add({
            type: "sphere",
            size: [r, r, r],
            pos: [-10.5, 1.0 + Math.random() * 0.1, 15 - row * 1.8],
            rot: [0, 0, 0],
            move: true,
            density: 1 / (4 / 3 * Math.PI * r * r * r),
            friction: 0.2,
            restitution: 0.2,
        }));

        let material = glBoostContext.createClassicMaterial();
        material.setTexture(texture);
        let geoBall = glBoostContext.createSphere(r, 16, 16, new GLBoost.Vector4(1, 1, 1, 1));
        let mesh = glBoostContext.createMesh(geoBall, material);
        meshs.push(mesh);
        scene.addChild(mesh);
        addColliderWireframe('sphere', [r], mesh, false);
    }
}

function animate() {
    renderer.clearCanvas();
    syncColliderWireframes();
    renderer.draw(expression);
    
    world.step();
    
    let p, r, m, x, y, z;
    let i = bodys.length;
    let mesh;

    while (i--) {
        let body = bodys[i];
        let mesh = meshs[i];
        let p = body.getPosition();
        let q = body.getQuaternion();
        mesh.translate = new GLBoost.Vector3(p.x, p.y, p.z);
        mesh.quaternion = new GLBoost.Quaternion(q.x, q.y, q.z, q.w);
    }

    requestAnimationFrame(animate);
}
