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
    let material = glBoostContext.createClassicMaterial();
    let texture = glBoostContext.createTexture("../../../../assets/textures/football.png");  // Football.png
    material.setTexture(texture);
    let color = this.color;
    let color2 = new GLBoost.Vector4(color.r / 0xff, color.g / 0xff, color.b / 0xff, 1.0);
    let sphere = glBoostContext.createSphere(this.r, 10, 10, color2);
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
    rbInfo.set_m_restitution(0.6); // 反発係数（0～1）
    let body = new Ammo.btRigidBody(rbInfo);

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
    rbInfo.set_m_restitution(0.2); // 反発係数（0～1）
    let body = new Ammo.btRigidBody(rbInfo);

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

function Plane(x, y, z, s, m, color) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.s = s; // size (length of one side of cube)
    this.color = color;
    this.bulletObj = null;
    this.glboostObj = null;
    this.initGlboostObj();
    this.initBulletObj(m);
}

Plane.prototype.destructor = function () {
    // TODO:
};

Plane.prototype.initGlboostObj = function () {
    let s = this.s;
    let material = glBoostContext.createClassicMaterial();
    let texture = glBoostContext.createTexture("../../../../assets/textures/grass.jpg"); // grass.jpg
    material.setTexture(texture);
    let planeGeometry = glBoostContext.createPlane(s, s, 5, 5, null, true);
    let ground = glBoostContext.createMesh(planeGeometry, material);

    this.glboostObj = ground;
    addColliderWireframe('box', [s, 1, s], null, true, [this.x, this.y, this.z]);
};

Plane.prototype.initBulletObj = function (m) {
    let s = this.s;
    let tmpVec = new Ammo.btVector3(s / 2, 1 / 2, s / 2);
    let shape = new Ammo.btBoxShape(tmpVec);
    Ammo.destroy(tmpVec);
    let startTransform = new Ammo.btTransform();
    startTransform.setIdentity();
    tmpVec = new Ammo.btVector3(this.x, this.y, this.z);
    startTransform.setOrigin(tmpVec);
    Ammo.destroy(tmpVec);

    let localInertia = new Ammo.btVector3(0, 0, 0);
    let motionState = new Ammo.btDefaultMotionState(startTransform);
    let rbInfo = new Ammo.btRigidBodyConstructionInfo(m, motionState, shape, localInertia);
    rbInfo.set_m_restitution(1);
    let body = new Ammo.btRigidBody(rbInfo);

    Ammo.destroy(startTransform);
    Ammo.destroy(localInertia);
    Ammo.destroy(rbInfo);

    this.bulletObj = body;
};

Plane.prototype.move = function () {
    // TODO:
};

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

window.addEventListener("load", function () {
    let width = window.innerWidth;
    let height = window.innerHeight;
    let deltaT = 60;

    canvas = document.getElementById("world");
    glBoostContext = new GLBoost.GLBoostMiddleContext(canvas);
    renderer = glBoostContext.createRenderer({canvas : canvas, clearColor: {red: 0.2, green: 0.2, blue: 0.3, alpha: 1}});
    renderer.resize(width, height);
    scene = glBoostContext.createScene();

    // Reference view (eye 10 up / 30 back from a target just off the layout centre) in this cell's units.
    // The camera controller multiplies the centre-to-eye vector by 1 / tan(fovy / 2), so the
    // offset given here is pre-divided by that.
    const eyeScale = Math.tan(45.84 / 2 * Math.PI / 180);
    camera = glBoostContext.createPerspectiveCamera({
        eye: new GLBoost.Vector3(0.33, 1.14 + 6.33 * eyeScale, 0.05 + 19.0 * eyeScale),
        center: new GLBoost.Vector3(0.33, 1.14, 0.05),
        up: new GLBoost.Vector3(0.0, 1.0, 0.0)
    }, {
        fovy: 45.84,
        aspect: window.innerWidth/window.innerHeight,
        zNear: 0.01,
        zFar: 2000.0
    });
    camera.cameraController = glBoostContext.createCameraController();
    scene.addChild(camera);

    let directionalLight1 = glBoostContext.createDirectionalLight(new GLBoost.Vector3(1, 1, 1), new GLBoost.Vector3(30, 30, 30));
    scene.addChild( directionalLight1 );
    let directionalLight2 = glBoostContext.createDirectionalLight(new GLBoost.Vector3(1, 1, 1), new GLBoost.Vector3(-30, -30, -30));
    scene.addChild( directionalLight2 );

    dynamicsWorld = initPhysicsWorld();
    let ground = new Plane(0, 0, 0, 50, 0, 0xdddddd);
    scene.addChild(ground.glboostObj);
    dynamicsWorld.addRigidBody(ground.bulletObj);

    createDominos();
    createShapes();

    expression = glBoostContext.createExpressionAndRenderPasses(1);
    expression.renderPasses[0].scene = scene;
    expression.prepareToRender();

    function rendering() {
        dynamicsWorld.stepSimulation(1/deltaT); // TODO:set actual FPS
        for (let i = numObjects; i--;) {
            let obj = objs[i];
            obj.move();
        }

        renderer.clearCanvas();
        syncColliderWireframes();
        renderer.draw(expression);
        setTimeout(rendering, 1000 / deltaT);
    }

    rendering();

}, false);

function createDominos() {
    let box_size = 1;
    for ( let y = 0; y < 16; y++ ) {
        for ( let x = 0; x < 16; x++ ) {
            let x1 = -6 + x * box_size * 0.95;
            let y1 = box_size * 1;
            let z1 = -8 + y * box_size * 1.2;
            let color = getRgbColor( dataSet[y * 16 + x] );
            let box = new Box(x1, y1, z1, 0.2, 1.2, 1, 10, color);
            scene.addChild(box.glboostObj);
            dynamicsWorld.addRigidBody(box.bulletObj);
            objs.push(box);
            numObjects++;
        }
    }
}

function createShapes() {
    let ball_size = 0.5;
    let box_size = 1;
    for ( let y = 0; y < 16; y++ ) {
        let x1 = -6.2;
        let y1 = 4;
        let z1 = -8 + (15 - y) * box_size * 1.2;
        let color = getRgbColor("白");
        let ball = new Ball(x1, y1, z1, ball_size, 10, color);
        scene.addChild(ball.glboostObj);
        dynamicsWorld.addRigidBody(ball.bulletObj);
        objs.push(ball);
        numObjects++;
    }
}
});