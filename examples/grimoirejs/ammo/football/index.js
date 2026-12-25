
Ammo().then(function(Ammo) {
let update_trans = new Ammo.btTransform();
const zero_vector = new Ammo.btVector3(0, 0, 0);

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
    "BK","BK","BK","BK","BK","BK","BK","BK","BK","BK","BK","BK","BK","BG","BG","BG",
    "BK","BK","BK","BK","BK","BK","RD","RD","RD","RD","RD","BK","BK","BG","BG","BG",
    "BK","BK","BK","BK","BK","RD","RD","RD","RD","RD","RD","RD","RD","RD","BG","BG",
    "BK","BK","BK","BK","BK","BR","BR","BR","BG","BG","BR","BG","BK","RD","RD","RD",
    "BK","BK","BK","BK","BR","BG","BR","BG","BG","BG","BR","BG","BG","RD","RD","RD",
    "BK","BK","BK","BK","BR","BG","BR","BR","BG","BG","BG","BR","BG","BG","BG","RD",
    "BK","BK","BK","BK","BR","BR","BG","BG","BG","BG","BR","BR","BR","BR","RD","BK",
    "BK","BK","BK","BK","BK","BK","BG","BG","BG","BG","BG","BG","BG","RD","BK","BK",
    "BK","BK","RD","RD","RD","RD","RD","BL","RD","RD","RD","BL","RD","BK","BK","BK",
    "BK","RD","RD","RD","RD","RD","RD","RD","BL","RD","RD","RD","BL","BK","BK","BR",
    "BG","BG","RD","RD","RD","RD","RD","RD","BL","BL","BL","BL","BL","BK","BK","BR",
    "BG","BG","BG","BK","BL","BL","RD","BL","BL","YL","BL","BL","YL","BL","BR","BR",
    "BK","BG","BK","BR","BL","BL","BL","BL","BL","BL","BL","BL","BL","BL","BR","BR",
    "BK","BK","BR","BR","BR","BL","BL","BL","BL","BL","BL","BL","BL","BL","BR","BR",
    "BK","BR","BR","BR","BL","BL","BL","BL","BL","BL","BL","BK","BK","BK","BK","BK",
    "BK","BR","BK","BK","BL","BL","BL","BL","BK","BK","BK","BK","BK","BK","BK","BK"
];

function getRgbColor(colorType)
{
    let colorHash = {
        "BK":"#dcaa6b", // black
        "WH":"#FFFFFF", // white
        "BG":"#FFCCCC", // beige
        "BR":"#800000", // brown
        "RD":"#FF0000", // red
        "YL":"#FFFF00", // yellow
        "GN":"#00FF00", // green
        "WT":"#00FFFF", // water
        "BL":"#0000FF", // blue
        "PR":"#800080"  // purple
    };
    return colorHash[colorType];
}

// The reference balls use their colour as emissive as well and are lit by about 0.95 on the side turned
// to the camera: Babylon shows the picture times min(1, colour x 1.95). Drawn unlit with that colour.
function getShownColor(colorType) {
    const hex = getRgbColor(colorType).slice(1);
    return "#" + [0, 2, 4].map((k) => Math.min(255, Math.round(parseInt(hex.slice(k, k + 2), 16) * 1.95)).toString(16).padStart(2, "0")).join("");
}


const Quaternion = gr.lib.math.Quaternion;
// MouseCameraControl builds its orbit frame from a transform that is not updated yet, so the
// camera ends up level and off-axis. Give it the frame of the intended view: eye -> control.center.
function aimCamera(ex, ey, ez) {
    const Vector3 = gr.lib.math.Vector3;
    const Quaternion = gr.lib.math.Quaternion;
    const control = gr("#main")("camera").first().getComponent("MouseCameraControl");
    const offset = new Vector3(ex, ey, ez).subtractWith(control.center);
    control.distance = offset.magnitude;
    control._initialDirection = Vector3.normalize(offset);
    control._initialRotation = Quaternion.multiply(
        Quaternion.angleAxis(Math.atan2(offset.X, offset.Z), Vector3.YUnit),
        Quaternion.angleAxis(-Math.atan2(offset.Y, Math.hypot(offset.X, offset.Z)), Vector3.XUnit));
    control._lastCenter = null; // forces the next $update to re-apply the transform
}

// Grimoire.js uses the size of <goml> both as the canvas buffer and as CSS pixels. Give it device
// pixels; style.css keeps the canvas at the size of the page.
function resizeCanvas() {
    const goml = gr("#main")("goml");
    goml.setAttribute("width", Math.round(window.innerWidth * window.devicePixelRatio));
    goml.setAttribute("height", Math.round(window.innerHeight * window.devicePixelRatio));
}

gr(function() {
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    aimCamera(0, 2, 30);
    const scene = gr("#main")("scene").single();
    // As in the reference: balls of diameter 1.5 on a 1.8 grid from x = -13 and y = 3 (dataSet
    // row 0 is the top row), with 0..0.1 jitter in x and z. Grimoire's sphere has radius 1, so
    // the node scale is the radius.
    for (let i = 0; i < dataSet.length; i++) {
        const x = i % 16;
        const y = 15 - Math.floor(i / 16);
        scene.addChildByName("rigid-ball", {
            color: getShownColor(dataSet[i]),
            scale: 0.75,
            position: [-13 + x * 1.5 * 1.2 + Math.random() * 0.1, 3 + y * 1.5 * 1.2, Math.random() * 0.1]
        });
    }

});

// Collider wireframe overlay; the W key toggles it.
let debugNodes = [];
let showWireframe = true;

// Line geometries for the outlines. A custom geometry type is only built when the goml declares it
// (<geometry name="collider-box-wire" type="collider-box-wire"/> in index.html).
// Box: the 12 edges of Grimoire's 2-unit "cube", so a node scale is the collider half extent.
gr.lib.fundamental.Geometry.GeometryFactory.addType("collider-box-wire", {}, function(gl, attrs) {
    const geometry = new gr.lib.fundamental.Geometry.Geometry(gl);
    const c = [
        [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
        [-1, -1,  1], [1, -1,  1], [1, 1,  1], [-1, 1,  1]
    ];
    const positions = [];
    const normals = [];
    const inv = 1 / Math.sqrt(3);
    for (let i = 0; i < c.length; i++) {
        positions.push(c[i][0], c[i][1], c[i][2]);
        normals.push(c[i][0] * inv, c[i][1] * inv, c[i][2] * inv);
    }
    geometry.addAttributes(new Float32Array(positions), { POSITION: { size: 3 } });
    geometry.addAttributes(new Float32Array(normals), { NORMAL: { size: 3 } });
    geometry.addAttributes(new Float32Array((positions.length / 3) * 2), { TEXCOORD: { size: 2 } });
    const indices = [0,1, 1,5, 5,4, 4,0, 3,2, 2,6, 6,7, 7,3, 0,3, 1,2, 5,6, 4,7];
    geometry.addIndex("default", indices, WebGLRenderingContext.LINES);
    return geometry;
});

// Sphere: three great circles of radius 1.
gr.lib.fundamental.Geometry.GeometryFactory.addType("collider-sphere-wire", {}, function(gl, attrs) {
    const geometry = new gr.lib.fundamental.Geometry.Geometry(gl);
    const SEG = 24;
    const positions = [];
    const normals = [];
    const indices = [];
    let idx = 0;
    for (let ring = 0; ring < 3; ring++) {
        const base = idx;
        for (let i = 0; i < SEG; i++) {
            const a = (i / SEG) * Math.PI * 2;
            let p;
            if (ring === 0) p = [Math.cos(a), Math.sin(a), 0];
            else if (ring === 1) p = [Math.cos(a), 0, Math.sin(a)];
            else p = [0, Math.cos(a), Math.sin(a)];
            positions.push(p[0], p[1], p[2]);
            normals.push(p[0], p[1], p[2]);
            indices.push(base + i, base + ((i + 1) % SEG));
            idx++;
        }
    }
    geometry.addAttributes(new Float32Array(positions), { POSITION: { size: 3 } });
    geometry.addAttributes(new Float32Array(normals), { NORMAL: { size: 3 } });
    geometry.addAttributes(new Float32Array((positions.length / 3) * 2), { TEXCOORD: { size: 2 } });
    geometry.addIndex("default", indices, WebGLRenderingContext.LINES);
    return geometry;
});

// Grimoire's cube (-1..1 on each axis) with the texture coordinates running 0..2 on every face, so
// the grass is tiled 2 x 2 on each face as in the reference. Declared in index.html.
gr.lib.fundamental.Geometry.GeometryFactory.addType("tiled-cube", {}, function(gl, attrs) {
    const geometry = new gr.lib.fundamental.Geometry.Geometry(gl);
    // [normal, u axis, v axis] for each face, with u x v = normal (counter-clockwise from outside).
    const faces = [
        [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
        [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
        [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]]
    ];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const positions = [], normals = [], texcoords = [], indices = [];
    faces.forEach(([n, u, v], f) => {
        for (const [a, b] of corners) {
            for (let k = 0; k < 3; k++) positions.push(n[k] + a * u[k] + b * v[k]);
            normals.push(n[0], n[1], n[2]);
            texcoords.push(a + 1, b + 1);
        }
        indices.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3);
    });
    geometry.addAttributes(new Float32Array(positions), { POSITION: { size: 3 } });
    geometry.addAttributes(new Float32Array(normals), { NORMAL: { size: 3 } });
    geometry.addAttributes(new Float32Array(texcoords), { TEXCOORD: { size: 2 } });
    geometry.addIndex("default", indices);
    return geometry;
});

// The outline is drawn slightly larger than the collider: lines lying exactly on the faces of the
// visible mesh lose the depth test against it.
const WIRE_OUTSET = 1.03;

// Adds the outline of a rigid node's collider as a child of that node: the collider is the node's
// own transform (box half extent / sphere radius = scale), so the child needs no syncing.
// Static colliders are green, dynamic ones orange.
function addColliderWireframe(node, shape, isStatic) {
    const color = isStatic ? "#44ee88" : "#ff8844";
    const wireNode = node.addChildByName("mesh", {
        geometry: shape === "sphere" ? "collider-sphere-wire" : "collider-box-wire",
        color: color,
        scale: WIRE_OUTSET
    });
    wireNode.enabled = showWireframe;
    debugNodes.push(wireNode);
    return wireNode;
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (let i = 0; i < debugNodes.length; i++) {
        debugNodes[i].enabled = visible;
    }
    const hint = document.getElementById('hint');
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

gr.register(() => {
    gr.registerComponent("AmmoScene", {
        attributes: {
        },
        $awake: function() {
            let collisionConfiguration = new Ammo.btDefaultCollisionConfiguration();
            let dispatcher = new Ammo.btCollisionDispatcher(collisionConfiguration);
            let overlappingPairCache = new Ammo.btDbvtBroadphase();
            let solver = new Ammo.btSequentialImpulseConstraintSolver();
            let dynamicsWorld = new Ammo.btDiscreteDynamicsWorld(
                dispatcher, 
                overlappingPairCache, 
                solver, 
                collisionConfiguration
            );
            dynamicsWorld.setGravity(new Ammo.btVector3(0, -9.81, 0));
            this.world = dynamicsWorld;
        },
        $update: function() {
            this.world.stepSimulation(1/60, 0);
        }
    });
    gr.overrideDeclaration("scene", ["AmmoScene"]);
    gr.registerComponent("Rigid", {
        attributes: {
            shape: {
                default: "box",
                converter: "String"
            },
            move: {
                converter: "Boolean",
                default: true
            },
            // Materials as in the reference: balls friction 0.4 / restitution 0.6, the ground sets
            // friction 1 / restitution 1 in index.html.
            friction: {
                converter: "Number",
                default: 0.4
            },
            restitution: {
                converter: "Number",
                default: 0.6
            }
        },
        $mount: function() {
            this.__bindAttributes();
            this.transform = this.node.getComponent("Transform");
            const p = this.transform.position;
            const r = this.transform.rotation;
            const s = this.transform.scale;
            const ammoScene = this.node.getComponentInAncestor("AmmoScene");
            let size = new Ammo.btVector3(s.X, s.Y, s.Z);
            let pos = new Ammo.btVector3(p.X, p.Y, p.Z);
            let form = new Ammo.btTransform();
            form.setIdentity();
            form.setOrigin(pos);
            let shape;
            let mass = this.move ? 1 : 0;
            if ( this.shape == "box" ) {
                shape = new Ammo.btBoxShape(size);
            } else if ( this.shape == "sphere" ) {
                shape = new Ammo.btSphereShape(s.X);
            }
            let localInertia = new Ammo.btVector3(0, 0, 0);
            shape.calculateLocalInertia(mass,localInertia);
            let body = new Ammo.btRigidBody(
                new Ammo.btRigidBodyConstructionInfo(
                    mass,
                    new Ammo.btDefaultMotionState(form),
                    shape,
                    localInertia
                )
            );
            body.setFriction(this.friction);
            body.setRestitution(this.restitution);
            this.body = body;
            ammoScene.world.addRigidBody(body);
            addColliderWireframe(this.node, this.shape, !this.move);
        },
        $update: function() {
            this.body.getMotionState().getWorldTransform(update_trans);
            let p = update_trans.getOrigin();
            if (this.move && p.y() < -10) {
                // A ball that fell off the ground drops again over the centre, as in the reference.
                p.setValue(...[-2.5 + Math.random() * 5, 20 + Math.random() * 10, -2.5 + Math.random() * 5]);
                this.body.setWorldTransform(update_trans);
                this.body.getMotionState().setWorldTransform(update_trans);
                this.body.setLinearVelocity(zero_vector);
                this.body.setAngularVelocity(zero_vector);
                this.body.activate();
            }
            this.transform.setAttribute("position", [p.x(), p.y(), p.z()]);
            const r = update_trans.getRotation();
            this.transform.setAttribute("rotation", [r.x(), r.y(), r.z(), r.w()]);
        }
    });
    gr.registerNode("rigid-cube", ["Rigid"], {
        color: "#00ff00",
        geometry: "cube",
        scale: 0.5
    }, "mesh");
    gr.registerNode("rigid-ball", ["Rigid"], {
        //material:"#GR",
        geometry: "sphere",
        shape: "sphere",
        scale: 0.5,
        texture: "../../../../assets/textures/football.png",
    }, "mesh");
});
});