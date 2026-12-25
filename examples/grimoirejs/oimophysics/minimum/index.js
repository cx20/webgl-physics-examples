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
    aimCamera(0, 2, 20);
    const scene = gr("#main")("scene").single();
    const n = scene.addChildByName("rigid-cube", {
        position: [0, 10, 0],
        // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored
        // to this right-handed frame, the angle about x is negative.
        rotation: new Quaternion([-0.0868241, 0.0075961, 0.0868241, 0.9924039])
    });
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

// The ground: a 2-unit box like Grimoire's "cube", but with the top face's picture turned a quarter,
// so the frog on the ground lies head to the left as seen from the camera, as in the Babylon.js
// reference (the built-in cube shows it with its top edge away from the camera). Declared in
// index.html as <geometry name="frog-ground" type="frog-ground"/>.
gr.lib.fundamental.Geometry.GeometryFactory.addType("frog-ground", {}, function(gl, attrs) {
    const geometry = new gr.lib.fundamental.Geometry.Geometry(gl);
    // Each face: its normal, and the directions of the picture's right (r) and up (u) edges.
    const faces = [
        { n: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0] },   // front
        { n: [0, 0, -1], r: [-1, 0, 0], u: [0, 1, 0] }, // back
        { n: [1, 0, 0], r: [0, 0, -1], u: [0, 1, 0] },  // right
        { n: [-1, 0, 0], r: [0, 0, 1], u: [0, 1, 0] },  // left
        { n: [0, 1, 0], r: [0, 0, -1], u: [-1, 0, 0] }, // top: right edge away from the camera, top edge to the left
        { n: [0, -1, 0], r: [1, 0, 0], u: [0, 0, 1] }   // bottom
    ];
    const positions = [];
    const normals = [];
    const texcoords = [];
    const indices = [];
    faces.forEach(function(f, i) {
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function(c) {
            for (let k = 0; k < 3; k++) positions.push(f.n[k] + c[0] * f.r[k] + c[1] * f.u[k]);
            normals.push(f.n[0], f.n[1], f.n[2]);
            texcoords.push((c[0] + 1) / 2, (c[1] + 1) / 2);
        });
        indices.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    geometry.addAttributes(new Float32Array(positions), { POSITION: { size: 3 } });
    geometry.addAttributes(new Float32Array(normals), { NORMAL: { size: 3 } });
    geometry.addAttributes(new Float32Array(texcoords), { TEXCOORD: { size: 2 } });
    geometry.addIndex("default", indices, WebGLRenderingContext.TRIANGLES);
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
    gr.registerComponent("OimoScene", {
        attributes: {
        },
        $awake: function() {
            this.world = new OIMO.World();
            this.world.setGravity(new OIMO.Vec3(0, -9.81, 0)); // assigning world.gravity has no effect
        },
        $update: function() {
            this.world.step(1/60);
        }
    });
    gr.overrideDeclaration("scene", ["OimoScene"]);
    gr.registerComponent("Rigid", {
        attributes: {
            shape: {
                default: "box",
                converter: "String"
            },
            move: {
                converter: "Boolean",
                default: true
            }
        },
        $mount: function() {
            this.__bindAttributes();
            this.transform = this.node.getComponent("Transform");
            const p = this.transform.position;
            const r = this.transform.rotation;
            const s = this.transform.scale;
            const oimoScene = this.node.getComponentInAncestor("OimoScene");
            const shapec = new OIMO.ShapeConfig();
            shapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(s.X, s.Y, s.Z));
            // Materials as in the reference: the ground friction 0.1 / restitution 0.1, the cube
            // friction 0.2 / restitution 0.5 and mass 1.
            shapec.density = 1 / (8 * s.X * s.Y * s.Z);
            shapec.friction = this.move ? 0.2 : 0.1;
            shapec.restitution = this.move ? 0.5 : 0.1;
            const bodyc = new OIMO.RigidBodyConfig();
            bodyc.type = this.move ? OIMO.RigidBodyType.DYNAMIC : OIMO.RigidBodyType.STATIC;
            bodyc.position = new OIMO.Vec3(p.X, p.Y, p.Z);
            this.body = new OIMO.RigidBody(bodyc);
            this.body.setOrientation(new OIMO.Quat(r.X, r.Y, r.Z, r.W));
            this.body.addShape(new OIMO.Shape(shapec));
            oimoScene.world.addRigidBody(this.body);
            addColliderWireframe(this.node, this.shape, !this.move);
        },
        $update: function() {
            const p = this.body.getPosition();
            this.transform.setAttribute("position", [p.x, p.y, p.z]);
            const r = this.body.getOrientation();
            this.transform.setAttribute("rotation", new Quaternion([r.x, r.y, r.z, r.w]));
        }
    });
    // Drawn with preset-basic's default unlit material: the reference's frog is emissive white, so
    // its look does not depend on the lights. (Lit by forward-shading, the floor's top came out black.)
    gr.registerNode("rigid-cube", ["Rigid"], {
        geometry: "cube",
        scale: 2.5,
        texture: "../../../../assets/textures/frog.jpg"
    }, "mesh");
});