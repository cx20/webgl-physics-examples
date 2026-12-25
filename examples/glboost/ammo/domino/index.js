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

Ammo().then(function(Ammo) {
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

let glBoostContext;
let scene;
let camera;
let dynamicsWorld;
let objs = [];
let numObjects = 0;

function Ball(x, y, z, r, m, color) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.r = r;
    this.color = color;
    this.bulletObj = null;
    this.glboostObj = null;
    this._trans = new Ammo.btTransform();
    this.initGlboostObj();
    this.initBulletObj(m);
}

Ball.prototype.destructor = function () {
    Ammo.destroy(this.bulletObj);
    Ammo.destroy(this._trans);
};

Ball.prototype.initGlboostObj = function () {
    // initialize Object3D
    // The reference footballs are emissive white: the picture as it is, not lit.
    let material = glBoostContext.createClassicMaterial();
    let texture = glBoostContext.createTexture("../../../../assets/textures/football.png");  // Football.png
    material.setTexture(texture);
    let sphere = glBoostContext.createSphere(this.r, 16, 16, new GLBoost.Vector4(1, 1, 1, 1));
    let ball = glBoostContext.createMesh(sphere, material);
    let translate = new GLBoost.Vector3(this.x, this.y, this.z);
    ball.translate = translate;

    this.glboostObj = ball;
    addColliderWireframe('sphere', [this.r], ball, false);
};

Ball.prototype.initBulletObj = function (m) {
    let startTransform = new Ammo.btTransform();
    startTransform.setIdentity();
    let origin = startTransform.getOrigin();
    origin.setX(this.x);
    origin.setY(this.y);
    origin.setZ(this.z);

    let shape = new Ammo.btSphereShape(this.r);
    let localInertia = new Ammo.btVector3(0, 0, 0);
    shape.calculateLocalInertia(m, localInertia);

    let motionState = new Ammo.btDefaultMotionState(startTransform);
    let rbInfo = new Ammo.btRigidBodyConstructionInfo(m, motionState, shape, localInertia);
    rbInfo.set_m_friction(0.2);
    rbInfo.set_m_restitution(0.2);
    let body = new Ammo.btRigidBody(rbInfo);
    // Never put a piece to sleep (DISABLE_DEACTIVATION), as Babylon's AmmoJSPlugin does.
    body.setActivationState(4);

    Ammo.destroy(startTransform);
    Ammo.destroy(localInertia);
    Ammo.destroy(rbInfo);

    this.bulletObj = body;
};

Ball.prototype.move = function () {
    let pos = [0, 0, 0];

    this.bulletObj.getMotionState().getWorldTransform(this._trans);
    let origin = this._trans.getOrigin();
    pos[0] = origin.x();
    pos[1] = origin.y();
    pos[2] = origin.z();
    let rotation = this._trans.getRotation();
    let quat = new GLBoost.Quaternion(rotation.x(), rotation.y(), rotation.z(), rotation.w());
    let translate = new GLBoost.Vector3(pos[0], pos[1], pos[2]);
    
    this.glboostObj.translate = translate;
    // クォータニオン（ammo.js） → クォータニオン（GLBoost.js）
    this.glboostObj.quaternion = quat;
};

function Box(x, y, z, w, h, d, m, color) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    this.h = h;
    this.d = d;
    this.color = color;
    this.bulletObj = null;
    this.glboostObj = null;
    this._trans = new Ammo.btTransform();
    this.initGlboostObj();
    this.initBulletObj(m);
}

Box.prototype.destructor = function () {
    // TODO:
};

Box.prototype.initGlboostObj = function () {
    let w = this.w;
    let h = this.h;
    let d = this.d;
    let material = glBoostContext.createClassicMaterial();
    material.shaderClass = GLBoost.PhongShader;
    let color = this.color;
    let color2 = new GLBoost.Vector4(color.r / 0xff, color.g / 0xff, color.b / 0xff, 1.0);
    let box = glBoostContext.createCube(new GLBoost.Vector3(w, h, d), color2);
    let mesh = glBoostContext.createMesh(box, material);
    let translate = new GLBoost.Vector3(this.x, this.y, this.z);
    mesh.translate = translate;

    this.glboostObj = mesh;
    addColliderWireframe('box', [w, h, d], mesh, false);
};

Box.prototype.initBulletObj = function (m) {
    let startTransform = new Ammo.btTransform();
    startTransform.setIdentity();
    let origin = startTransform.getOrigin();
    origin.setX(this.x);
    origin.setY(this.y);
    origin.setZ(this.z);

    let w = this.w;
    let h = this.h;
    let d = this.d;
    let tmpVec = new Ammo.btVector3(w / 2, h / 2, d / 2);
    let shape = new Ammo.btBoxShape(tmpVec);
    let localInertia = new Ammo.btVector3(0, 0, 0);
    shape.calculateLocalInertia(m, localInertia);

    let motionState = new Ammo.btDefaultMotionState(startTransform);
    let rbInfo = new Ammo.btRigidBodyConstructionInfo(m, motionState, shape, localInertia);
    rbInfo.set_m_friction(0.2);
    rbInfo.set_m_restitution(0.2);
    let body = new Ammo.btRigidBody(rbInfo);
    // Never put a piece to sleep (DISABLE_DEACTIVATION), as Babylon's AmmoJSPlugin does.
    body.setActivationState(4);

    Ammo.destroy(startTransform);
    Ammo.destroy(localInertia);
    Ammo.destroy(rbInfo);

    this.bulletObj = body;
};

Box.prototype.move = function () {
    let pos = [0, 0, 0];

    this.bulletObj.getMotionState().getWorldTransform(this._trans);
    let origin = this._trans.getOrigin();
    pos[0] = origin.x();
    pos[1] = origin.y();
    pos[2] = origin.z();
    let rotation = this._trans.getRotation();
    let quat = new GLBoost.Quaternion(rotation.x(), rotation.y(), rotation.z(), rotation.w());
    let translate = new GLBoost.Vector3(pos[0], pos[1], pos[2]);
    
    this.glboostObj.translate = translate;
    // クォータニオン（ammo.js） → クォータニオン（GLBoost.js）
    this.glboostObj.quaternion = quat;
};

// The reference ground: a 40 x 0.4 x 40 grass slab (2 x 2 tiles), friction 1 / restitution 1.
// ammo.js multiplies the two bodies' values, as Babylon's AmmoJSPlugin leaves it.
function Ground(x, y, z, w, h, d) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.w = w;
    this.h = h;
    this.d = d;
    this.bulletObj = null;
    this.glboostObj = null;
    this.initGlboostObj();
    this.initBulletObj();
}

Ground.prototype.initGlboostObj = function () {
    let material = glBoostContext.createClassicMaterial();
    let texture = glBoostContext.createTexture("../../../../assets/textures/grass.jpg"); // grass.jpg
    material.setTexture(texture);
    let geometry = glBoostContext.createCube(new GLBoost.Vector3(this.w, this.h, this.d), new GLBoost.Vector4(1, 1, 1, 1));
    tileTexcoords(geometry, 2);
    let ground = glBoostContext.createMesh(geometry, material);
    ground.translate = new GLBoost.Vector3(this.x, this.y, this.z);

    this.glboostObj = ground;
    addColliderWireframe('box', [this.w, this.h, this.d], null, true, [this.x, this.y, this.z]);
};

Ground.prototype.initBulletObj = function () {
    let tmpVec = new Ammo.btVector3(this.w / 2, this.h / 2, this.d / 2);
    let shape = new Ammo.btBoxShape(tmpVec);
    Ammo.destroy(tmpVec);
    let startTransform = new Ammo.btTransform();
    startTransform.setIdentity();
    tmpVec = new Ammo.btVector3(this.x, this.y, this.z);
    startTransform.setOrigin(tmpVec);
    Ammo.destroy(tmpVec);

    let localInertia = new Ammo.btVector3(0, 0, 0);
    let motionState = new Ammo.btDefaultMotionState(startTransform);
    let rbInfo = new Ammo.btRigidBodyConstructionInfo(0, motionState, shape, localInertia);
    rbInfo.set_m_friction(1);
    rbInfo.set_m_restitution(1);
    let body = new Ammo.btRigidBody(rbInfo);

    Ammo.destroy(startTransform);
    Ammo.destroy(localInertia);
    Ammo.destroy(rbInfo);

    this.bulletObj = body;
};

// The reference tiles the grass 2 x 2 on each face of the ground. createCube maps the whole picture
// on each face; the texcoords stay in geometry._vertices until the first draw uploads them.
function tileTexcoords(geometry, n) {
    const uv = geometry._vertices.texcoord;
    for (let i = 0; i < uv.length; i++) {
        uv[i] *= n;
    }
}

function initPhysicsWorld() {
    let gravity = new Ammo.btVector3(0, -9.81, 0);

    let collisionConfiguration = new Ammo.btDefaultCollisionConfiguration();
    let dispatcher = new Ammo.btCollisionDispatcher(collisionConfiguration);
    let overlappingPairCache = new Ammo.btDbvtBroadphase();
    let solver = new Ammo.btSequentialImpulseConstraintSolver();
    let dynamicsWorld = new Ammo.btDiscreteDynamicsWorld(
        dispatcher, overlappingPairCache, solver, collisionConfiguration);
    dynamicsWorld.setGravity(gravity);

    return dynamicsWorld;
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

window.addEventListener("load", function () {
    let deltaT = 60;

    canvas = document.getElementById("world");
    glBoostContext = new GLBoost.GLBoostMiddleContext(canvas);
    renderer = glBoostContext.createRenderer({canvas : canvas, clearColor: {red: 0.2, green: 0.2, blue: 0.3, alpha: 1}});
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
        zFar: 2000.0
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

    dynamicsWorld = initPhysicsWorld();
    let ground = new Ground(0, -2, 0, 40, 0.4, 40);
    scene.addChild(ground.glboostObj);
    dynamicsWorld.addRigidBody(ground.bulletObj);

    createDominos();
    createShapes();

    expression = glBoostContext.createExpressionAndRenderPasses(1);
    expression.renderPasses[0].scene = scene;
    expression.prepareToRender();

    // One 1/60 s step per displayed frame (real time at 60 fps). A setTimeout loop of 1000 / 60 ms
    // ticked less often than that once the drawing took time, so the chain ran slower than real time.
    function rendering() {
        dynamicsWorld.stepSimulation(1/deltaT, 0);
        for (let i = numObjects; i--;) {
            let obj = objs[i];
            obj.move();
        }

        renderer.clearCanvas();
        syncColliderWireframes();
        renderer.draw(expression);
        requestAnimationFrame(rendering);
    }

    rendering();

}, false);

// The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
// y = -2 (2 x 2 tiles), 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, and a football
// (diameter 1.5) above the first piece of each row. Materials as in the reference: ground friction 1 /
// restitution 1, the dominoes and the balls Babylon's defaults (0.2 / 0.2); every piece weighs 1.
function createDominos() {
    let groundTop = -2 + 0.2;
    for ( let row = 0; row < 16; row++ ) {
        for ( let col = 0; col < 16; col++ ) {
            let x1 = -10 + col * 1.5;
            let y1 = groundTop + 1.8 / 2;
            let z1 = 15 - row * 1.8;
            let color = getRgbColor( dataSet[col + (15 - row) * 16] );
            let box = new Box(x1, y1, z1, 0.2, 1.8, 1.5, 1, color);
            scene.addChild(box.glboostObj);
            dynamicsWorld.addRigidBody(box.bulletObj);
            objs.push(box);
            numObjects++;
        }
    }
}

function createShapes() {
    for ( let row = 0; row < 16; row++ ) {
        let ball = new Ball(-10.5, 1.0 + Math.random() * 0.1, 15 - row * 1.8, 0.75, 1, getRgbColor("白"));
        scene.addChild(ball.glboostObj);
        dynamicsWorld.addRigidBody(ball.bulletObj);
        objs.push(ball);
        numObjects++;
    }
}
});