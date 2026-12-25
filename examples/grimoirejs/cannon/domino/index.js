let timeStep = 1 / 60; // real time at 60 fps, as in the reference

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
    aimCamera(0, 10, 30);
    const scene = gr("#main")("scene").single();
    // The reference scene (mirrored along z for this right-handed view): 16 rows of 16 dominoes
    // (0.2 x 1.8 x 1.5) standing on the ground (top at y = -1.8), and a football (diameter 1.5) above
    // the first piece of each row. The node scale is the half extent / radius.
    for ( let row = 0; row < 16; row++ ) {
        for ( let col = 0; col < 16; col++ ) {
            scene.addChildByName("rigid-cube", {
                albedo: getRgbColor(dataSet[col + (15 - row) * 16]),
                scale: [0.1, 0.9, 0.75],
                position: [-10 + col * 1.5, -1.8 + 0.9, 15 - row * 1.8]
            });
        }
    }
    for ( let row = 0; row < 16; row++ ) {
        scene.addChildByName("rigid-ball", {
            scale: 0.75,
            position: [-10.5, 1.0 + Math.random() * 0.1, 15 - row * 1.8]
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
// the grass is tiled 2 x 2 on each face as in the reference. Declared in index.html, which also gives
// the ground the unlit material: the reference shows the grass as it is.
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
        albedo: color,
        emission: color,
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
    gr.registerComponent("CannonScene", {
        attributes: {
        },
        $awake: function () {
            this.world = new CANNON.World();
            this.world.gravity.set(0, -9.81, 0);
            this.world.broadphase = new CANNON.NaiveBroadphase();
            this.world.solver.iterations = 10;
            this.world.solver.tolerance = 0.1;
        },
        $update: function () {
            this.world.step(timeStep);
        }
    });
    gr.overrideDeclaration("scene", ["CannonScene"]);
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
            // Materials as in the reference: the dominoes and the balls Babylon's defaults
            // (friction 0.2 / restitution 0.2), the ground sets friction 1 / restitution 1 in index.html.
            friction: {
                converter: "Number",
                default: 0.2
            },
            restitution: {
                converter: "Number",
                default: 0.2
            }
        },
        $mount: function () {
            this.__bindAttributes();
            this.transform = this.node.getComponent("Transform");
            const p = this.transform.position;
            const r = this.transform.rotation;
            const s = this.transform.scale;
            let mass = 1.0;
            let shape;
            if (this.shape == "box") {
                shape = new CANNON.Box(new CANNON.Vec3(s.X, s.Y, s.Z));
            }
            else if (this.shape == "sphere") {
                shape = new CANNON.Sphere(s.X);
            }
            // Every piece weighs 1, as in the reference. Cannon multiplies the two bodies' material
            // values when no contact material is defined, as Babylon's CannonJSPlugin does.
            const body = new CANNON.Body({
                mass: this.move ? 1.0 : 0.0,
                position: new CANNON.Vec3(p.X, p.Y, p.Z),
                shape: shape,
                material: new CANNON.Material({ friction: this.friction, restitution: this.restitution })
            });
            this.body = body;
            const cannonScene = this.node.getComponentInAncestor("CannonScene");
            cannonScene.world.addBody(body);
            addColliderWireframe(this.node, this.shape, !this.move);
        },
        $update: function () {
            const p = this.body.position;
            this.transform.setAttribute("position", [p.x, p.y, p.z]);
            const r = this.body.quaternion;
            this.transform.setAttribute("rotation", new Quaternion([r.x, r.y, r.z, r.w]));
        }
    });
    gr.registerNode("rigid-cube", ["Rigid"], {
        color: "#00ff00",
        geometry: "cube",
        shape: "box",
        scale: 1.0
    }, "mesh");
    // The reference footballs are emissive white: the picture as it is.
    gr.registerNode("rigid-ball", ["Rigid"], {
        geometry: "sphere",
        shape: "sphere",
        scale: 1.0,
        texture: "../../../../assets/textures/football.png"
   }, "mesh");
});


//////////////////////////////////////////////
//./cannon.js-0.6.2/src/math/Vec3.js + modified
//////////////////////////////////////////////
/**
 * @method tangents
 * @memberof CANNON.Vec3
 * @brief Compute two artificial tangents to the vector
 * @param CANNON.Vec3 t1 Vector object to save the first tangent in
 * @param CANNON.Vec3 t2 Vector object to save the second tangent in
 */
let Vec3_tangents_n = new CANNON.Vec3();
let Vec3_tangents_randVec = new CANNON.Vec3();
CANNON.Vec3.prototype.tangents = function(t1,t2){
    let norm = this.norm();
    if(norm>0.0){
        let n = Vec3_tangents_n;
        let inorm = 1/norm;
        n.set(this.x*inorm,this.y*inorm,this.z*inorm);
        let randVec = Vec3_tangents_randVec;
        if(Math.abs(n.x) < 0.9){
            randVec.set(1,0,0);
            n.cross(randVec,t1);
        } else {
            //randVec.set(0,1,0);
            randVec.set(0,0,0); // 1→0 に変更
            n.cross(randVec,t1);
        }
        n.cross(t1,t2);
    } else {
        // The normal length is zero, make something up
        t1.set(1, 0, 0);
        t2.set(0, 1, 0);
    }
};
