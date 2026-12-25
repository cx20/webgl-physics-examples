const Quaternion = gr.lib.math.Quaternion;
// Spawn 200 erasers at once over the small floor, matching the other eraser samples
// (x,z in +/-6, y in 14..28). They are recycled in the Rigid $update when they fall off.
const ERASER_COUNT = 200;
function spawnPosition() {
    return [Math.random() * 12 - 6, 14 + Math.random() * 14, Math.random() * 12 - 6];
}
// Grimoire.js uses the size of <goml> both as the canvas buffer and as CSS pixels. Give it device
// pixels; style.css keeps the canvas at the size of the page.
function resizeCanvas() {
    const goml = gr("#main")("goml");
    goml.setAttribute("width", Math.round(window.innerWidth * window.devicePixelRatio));
    goml.setAttribute("height", Math.round(window.innerHeight * window.devicePixelRatio));
}

// MouseCameraControl of this older Grimoire.js (1.9.28) has no touch support. Orbit on a one-finger
// drag and zoom on a pinch, at the speeds of the newer version that the other samples use.
function addTouchControl() {
    const control = gr("#main")("camera").first().getComponent("MouseCameraControl");
    const canvas = document.querySelector("canvas");
    let last = null;
    const read = function(e) {
        const a = e.touches[0], b = e.touches[1];
        return { count: e.touches.length, x: a.pageX, y: a.pageY, pinch: b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0 };
    };
    const start = function(e) {
        e.preventDefault();
        last = e.touches.length ? read(e) : null;
    };
    canvas.addEventListener("touchstart", start, { passive: false });
    canvas.addEventListener("touchend", start, { passive: false });
    canvas.addEventListener("touchmove", function(e) {
        e.preventDefault();
        const now = read(e);
        if (last && now.count === last.count) {
            if (now.count === 1) {
                control._xsum += now.x - last.x;
                control._ysum = Math.max(-Math.PI * 50, Math.min(Math.PI * 50, control._ysum + now.y - last.y));
            } else {
                control.distance = Math.max(1, control.distance + (last.pinch - now.pinch) * 0.025);
            }
            control._updated = true;
        }
        last = now;
    }, { passive: false });
}

gr(function() {
    resizeCanvas();
    window.addEventListener("resize", resizeCanvas);
    addTouchControl();
    const scene = gr("#main")("scene").single();
    for (let i = 0; i < ERASER_COUNT; i++) {
        scene.addChildByName("rigid-eraser", { position: spawnPosition() });
    }
});

let GeometryFactory = gr.lib.fundamental.Geometry.GeometryFactory;
let Geometry = gr.lib.fundamental.Geometry.Geometry;
GeometryFactory.addType("custom", {}, function(gl,attrs){
  let geometry = new Geometry(gl);
  let positions = new Float32Array([
    // Front face
    -0.5*2, -0.5*2,  0.5*2, // v0
     0.5*2, -0.5*2,  0.5*2, // v1
     0.5*2,  0.5*2,  0.5*2, // v2
    -0.5*2,  0.5*2,  0.5*2, // v3
    // Back face
    -0.5*2, -0.5*2, -0.5*2, // v4
     0.5*2, -0.5*2, -0.5*2, // v5
     0.5*2,  0.5*2, -0.5*2, // v6
    -0.5*2,  0.5*2, -0.5*2, // v7
    // Top face
     0.5*2,  0.5*2,  0.5*2, // v2
    -0.5*2,  0.5*2,  0.5*2, // v3
    -0.5*2,  0.5*2, -0.5*2, // v7
     0.5*2,  0.5*2, -0.5*2, // v6
    // Bottom face
    -0.5*2, -0.5*2,  0.5*2, // v0
     0.5*2, -0.5*2,  0.5*2, // v1
     0.5*2, -0.5*2, -0.5*2, // v5
    -0.5*2, -0.5*2, -0.5*2, // v4
    // Right face
     0.5*2, -0.5*2,  0.5*2, // v1
     0.5*2,  0.5*2,  0.5*2, // v2
     0.5*2,  0.5*2, -0.5*2, // v6
     0.5*2, -0.5*2, -0.5*2, // v5
    // Left face
    -0.5*2, -0.5*2,  0.5*2, // v0
    -0.5*2,  0.5*2,  0.5*2, // v3
    -0.5*2,  0.5*2, -0.5*2, // v7
    -0.5*2, -0.5*2, -0.5*2  // v4
  ]);
  // Data of texture
  //  (0, 1)                  (1, 1)
  //   t +-----+-----+-----+----+
  //     | [1] | [2] | [3] |    |
  //     +-----+-----+-----+----+
  //     | [4] | [5] | [6] |    |
  //     +-----+-----+-----+----+ -> s
  //  (0, 0)                  (1, 0)
  //
  let texcoords = new Float32Array([
    // Front face
    0.5,  0.5, // v0
    0.75, 0.5, // v1
    0.75, 1.0, // v2
    0.5,  1.0, // v3

    // Back face
    0.25, 0.5, // v4
    0.5,  0.5, // v5
    0.5,  1.0, // v6
    0.25, 1.0, // v7

    // Top face
    0.75, 0.5, // v2
    0.5,  0.5, // v3
    0.5,  0.0, // v7
    0.75, 0.0, // v6

    // Bottom face
    0.0,  0.5, // v0
    0.25, 0.5, // v1
    0.25, 1.0, // v5
    0.0,  1.0, // v4

    // Right face
    0.0,  0.5, // v1
    0.0,  0.0, // v2
    0.25, 0.0, // v6
    0.25, 0.5, // v5

    // Left face
    0.5,  0.5, // v0
    0.5,  0.0, // v3
    0.25, 0.0, // v7
    0.25, 0.5  // v4
  ]);
  geometry.addAttributes(positions, {
    POSITION:{
      size: 3
    }
  });
  geometry.addAttributes(texcoords, {
    TEXCOORD:{
      size: 2
    }
  });
  let indices = [
     0,  1,  2,    0,  2 , 3,  // Front face
     4,  5,  6,    4,  6 , 7,  // Back face
     8,  9, 10,    8, 10, 11,  // Top face
    12, 13, 14,   12, 14, 15,  // Bottom face
    16, 17, 18,   16, 18, 19,  // Right face
    20, 21, 22,   20, 22, 23   // Left face
  ];
  geometry.addIndex("default", indices, WebGLRenderingContext.TRIANGLES);
  return geometry;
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
        // This sample loads grimoirejs-preset-basic 1.9.28, whose default material takes `color`
        // (albedo / emission are ignored there and the lines come out white).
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
        $awake: function() {
            // Configure the world like the other Oimo eraser samples (glboost/oimo). A bare
            // `new OIMO.World()` keeps Oimo's defaults (notably worldscale 100), which runs the
            // simulation in 1/100-scale space and never settles the dense pile.
            this.world = new OIMO.World({
                timestep: 1 / 60,
                iterations: 8,
                broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
                worldscale: 1,
                random: true,
                info: false,
                gravity: [0, -9.81, 0]
            });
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
                size: [s.X * 2, s.Y * 2, s.Z * 2],
                pos: [p.X, p.Y, p.Z],
                rot: [r.X, r.Y, r.Z],
                move: this.move,
                density: 1,
                friction: 0.5,
                restitution: 0.1
            });
            addColliderWireframe(this.node, this.shape, !this.move);
        },
        $update: function() {
            // Recycle movable erasers that fall off the small floor back to the top.
            if (this.move) {
                const cur = this.body.getPosition();
                if (cur.y < -15) {
                    const sp = spawnPosition();
                    this.body.resetPosition(sp[0], sp[1], sp[2]);
                }
            }
            const p = this.body.getPosition();
            this.transform.setAttribute("position", [p.x, p.y, p.z]);
            const r = this.body.getQuaternion();
            this.transform.setAttribute("rotation", new Quaternion([r.x, r.y, r.z, r.w]));
        }
    });
    gr.registerNode("rigid-cube", ["Rigid"], {
        material:"#green",
        geometry: "cube",
        scale: 0.5
    }, "mesh");
    gr.registerNode("rigid-eraser", ["Rigid"], {
        material: "new(textureShader)",
        geometry: "c1",
        texture: "../../../../assets/textures/eraser_001/eraser.png",
        // Eraser full size [4.0, 0.8, 2.0] (c1 geometry is 2 units, so scale = size / 2),
        // matching the other Oimo eraser samples (glboost/oimo, babylonjs/oimo).
        scale: [2.0, 0.4, 1.0]
    }, "mesh");
});