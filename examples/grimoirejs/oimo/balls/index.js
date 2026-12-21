const Quaternion = gr.lib.math.Quaternion;
const dataSet = [
    {imageFile:"../../../../assets/textures/Basketball.jpg", scale:1.0}, // Basketball.jpg
    {imageFile:"../../../../assets/textures/BeachBall.jpg",  scale:0.9}, // BeachBall.jpg
    {imageFile:"../../../../assets/textures/Football.jpg",   scale:1.0}, // Football.jpg
    {imageFile:"../../../../assets/textures/Softball.jpg",   scale:0.3}, // Softball.jpg
    {imageFile:"../../../../assets/textures/TennisBall.jpg", scale:0.3}, // TennisBall.jpg
];

const GeometryFactory = gr.lib.fundamental.Geometry.GeometryFactory;
const Geometry = gr.lib.fundamental.Geometry.Geometry;

// collider wireframe (W key)
let debugNodes = [];
let showWireframe = true;
// The outline is drawn slightly larger than the collider: lines lying exactly on the faces of the
// visible mesh lose the depth test against it.
const WIRE_OUTSET = 1.03;

// Box-edge wireframe geometry (2-unit cube, matching Grimoire's "cube" so it lines up with
// the rigid-cube collider [scale * 2]). Drawn as GL LINES.
GeometryFactory.addType("collider-box-wire", {}, function(gl, attrs) {
    const geometry = new Geometry(gl);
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

// Sphere wireframe geometry (radius 1, three great circles) drawn as GL LINES.
GeometryFactory.addType("collider-sphere-wire", {}, function(gl, attrs) {
    const geometry = new Geometry(gl);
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

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (let i = 0; i < debugNodes.length; i++) {
        try { debugNodes[i].enabled = visible; } catch (e) {}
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

gr(function() {
    aimCamera(0, 2, 30);
    const scene = gr("#main")("scene").single();
    // As in the reference: 150 balls dropped over the container (x, z in -2.5..2.5, y in 5..15),
    // diameter 1.5 x the scale of the texture. Grimoire's sphere has radius 1, so the node scale
    // is the radius.
    for (let i = 0; i < 150; i++) {
        let idx = Math.floor(Math.random() * dataSet.length);
        scene.addChildByName("rigid-sphere", {
            texture: dataSet[idx].imageFile,
            scale: 1.5 / 2 * dataSet[idx].scale,
            position: [-2.5 + Math.random() * 5, 5 + Math.random() * 10, -2.5 + Math.random() * 5],
        });
    }
});
gr.register(() => {
    gr.registerComponent("OimoScene", {
        attributes: {
        },
        $awake: function() {
            this.world = new OIMO.World({timestep: 1/60, gravity: [0, -9.81, 0]});
        },
        $update: function() {
            this.world.step();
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
            },
            // Materials as in the reference: balls friction 0.4 / restitution 0.6; the ground and
            // the boards set friction 0.6 / restitution 0.5 in index.html.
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
            const oimoScene = this.node.getComponentInAncestor("OimoScene");
            this.body = oimoScene.world.add({
                type: this.shape,
                size: this.shape == "box" ? [s.X*2, s.Y*2, s.Z*2] : [s.X, s.Y, s.Z],
                pos: [p.X, p.Y, p.Z],
                rot: [r.X, r.Y, r.Z],
                move: this.move,
                density: 1,
                friction: this.friction,
                restitution: this.restitution
            });

            // Collider wireframe placed as a sibling (scene child) and synced to the physics
            // transform each frame.
            // The wire geometries are custom types, so they only exist because index.html declares
            // them (<geometry name="collider-box-wire" type="collider-box-wire"/>).
            try {
                const wireName = this.shape === "box" ? "collider-box-wire" : "collider-sphere-wire";
                const parent = this.node.parent || this.node;
                const wireNode = parent.addChildByName(wireName, {
                    scale: [s.X * WIRE_OUTSET, s.Y * WIRE_OUTSET, s.Z * WIRE_OUTSET],
                    position: [p.X, p.Y, p.Z]
                });
                if (wireNode) {
                    try { wireNode.enabled = showWireframe; } catch (e) {}
                    this.wireNode = wireNode;
                    debugNodes.push(wireNode);
                }
            } catch (e) {}
        },
        $update: function() {
            const p = this.body.getPosition();
            this.transform.setAttribute("position", [p.x, p.y, p.z]);
            const r = this.body.getQuaternion();
            this.transform.setAttribute("rotation", new Quaternion([r.x, r.y, r.z, r.w]));
            if (this.wireNode) {
                this.wireNode.setAttribute("position", [p.x, p.y, p.z]);
                this.wireNode.setAttribute("rotation", new Quaternion([r.x, r.y, r.z, r.w]));
            }
            if ( this.move && p.y < -10 ) {
                // A ball that fell off the ground drops again over the container, as in the reference.
                const x = -2.5 + Math.random() * 5;
                const y = 10 + Math.random() * 10;
                const z = -2.5 + Math.random() * 5;
                this.body.resetPosition(x, y, z);
                //this.body.linearVelocity = new OIMO.Vec3((Math.random() - 0.5) * 5, 8, (Math.random() - 0.5) * 5);
            }
        }
    });
    gr.registerNode("rigid-cube", ["Rigid"], {
        geometry: "cube",
        shape: "box",
        scale: [1,1,1],
        transparent:"false"
    }, "mesh");
    gr.registerNode("rigid-sphere", ["Rigid"], {
        geometry: "sphere",
        shape: "sphere",
        scale: [1,1,1],
        transparent:"false"
    }, "mesh");
    gr.registerNode("collider-box-wire", [], {
        geometry: "collider-box-wire",
        albedo: "#44ee88",
        emission: "#44ee88"
    }, "mesh");
    gr.registerNode("collider-sphere-wire", [], {
        geometry: "collider-sphere-wire",
        albedo: "#ff8844",
        emission: "#ff8844"
    }, "mesh");
});
