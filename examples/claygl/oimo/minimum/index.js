// collider wireframe (W key)
let debugMeshes = [];        // all collider wireframes (for the W toggle)
let debugLinks = [];         // wireframe / Oimo body pairs, synced every frame
let showWireframe = true;
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4];
// The outlines are depth-tested and drawn slightly larger than the collider: lines lying exactly
// on the faces of the visible mesh would be hidden by it.
const DEBUG_OUTSET = 1.02;

// Outline of an Oimo body: a 'box' with its full size, or a 'sphere' with its radius in size[0].
function addColliderWireframe(app, type, size, body, isStatic) {
    let color = isStatic ? DEBUG_COLOR_STATIC : DEBUG_COLOR_DYNAMIC;
    let pos = body.getPosition();
    let mesh = type === 'sphere'
        ? addWireframeSphere(app, size[0], [pos.x, pos.y, pos.z], color)
        : addWireframeBox(app, size[0], size[1], size[2], [pos.x, pos.y, pos.z], color);
    mesh.invisible = !showWireframe;
    debugLinks.push({ mesh: mesh, body: body });
    return mesh;
}

function syncColliderWireframes() {
    for (let i = 0; i < debugLinks.length; i++) {
        let pos = debugLinks[i].body.getPosition();
        let rot = debugLinks[i].body.getQuaternion();
        debugLinks[i].mesh.position.set(pos.x, pos.y, pos.z);
        debugLinks[i].mesh.rotation.set(rot.x, rot.y, rot.z, rot.w);
    }
}

// Build a box-edge wireframe (full size w x h x d, centred on the origin) as GL LINES.
// The ground shows the frog as in the Babylon.js reference: head to the left, seen from the
// camera. clay.geometry.Cube maps the picture upright on the top face (top edge away from the
// camera), so turn the UVs of the top face (the vertices with normal +y) a quarter turn.
function rotateTopFaceUV(geometry) {
    const normal = geometry.attributes.normal.value;
    const uv = geometry.attributes.texcoord0.value;
    for (let i = 0; i < normal.length / 3; i++) {
        if (normal[i * 3 + 1] < 0.5) continue;
        const u = uv[i * 2];
        uv[i * 2] = uv[i * 2 + 1];
        uv[i * 2 + 1] = 1 - u;
    }
    geometry.dirty();
}

function addWireframeBox(app, w, h, d, position, color) {
    let x = w / 2, y = h / 2, z = d / 2;
    let c = [
        [-x, -y, -z], [ x, -y, -z], [ x,  y, -z], [-x,  y, -z],
        [-x, -y,  z], [ x, -y,  z], [ x,  y,  z], [-x,  y,  z]
    ];
    let edges = [
        [0, 1], [1, 5], [5, 4], [4, 0], // bottom face
        [3, 2], [2, 6], [6, 7], [7, 3], // top face
        [0, 3], [1, 2], [5, 6], [4, 7]  // verticals
    ];
    let positions = [];
    for (let e = 0; e < edges.length; e++) {
        positions.push(c[edges[e][0]][0], c[edges[e][0]][1], c[edges[e][0]][2]);
        positions.push(c[edges[e][1]][0], c[edges[e][1]][1], c[edges[e][1]][2]);
    }
    return createLineMesh(app, positions, position, color);
}

// Build a sphere wireframe (radius r) as three great circles drawn with GL LINES.
function addWireframeSphere(app, r, position, color) {
    let SEG = 24;
    let positions = [];
    for (let ring = 0; ring < 3; ring++) {
        for (let i = 0; i < SEG; i++) {
            let a0 = (i / SEG) * Math.PI * 2;
            let a1 = ((i + 1) / SEG) * Math.PI * 2;
            let p0, p1;
            if (ring === 0) {
                p0 = [Math.cos(a0) * r, Math.sin(a0) * r, 0];
                p1 = [Math.cos(a1) * r, Math.sin(a1) * r, 0];
            } else if (ring === 1) {
                p0 = [Math.cos(a0) * r, 0, Math.sin(a0) * r];
                p1 = [Math.cos(a1) * r, 0, Math.sin(a1) * r];
            } else {
                p0 = [0, Math.cos(a0) * r, Math.sin(a0) * r];
                p1 = [0, Math.cos(a1) * r, Math.sin(a1) * r];
            }
            positions.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
        }
    }
    return createLineMesh(app, positions, position, color);
}

function createLineMesh(app, positions, position, color) {
    let geometry = new clay.Geometry();
    geometry.attributes.position.value = new Float32Array(positions.map(function(v) { return v * DEBUG_OUTSET; }));
    geometry.dirty();
    let material = new clay.Material({ shader: clay.shader.library.get('clay.basic') });
    material.set('color', color);
    let mesh = app.createMesh(geometry, material);
    mesh.mode = (clay.Mesh.LINES !== undefined ? clay.Mesh.LINES : 1);
    mesh.position.set(position[0], position[1], position[2]);
    debugMeshes.push(mesh);
    return mesh;
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (let i = 0; i < debugMeshes.length; i++) {
        debugMeshes[i].invisible = !visible;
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

let app = clay.application.create('#main', {
    init: function (app) {
        this._world = new OIMO.World({ 
            timestep: 1/60, 
            iterations: 8, 
            broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
            worldscale: 1, // scale full world 
            random: true,  // randomize sample
            info: false,   // calculate statistic or not
            gravity: [0,-9.81,0] 
        });
        
        // Create a orthographic camera
        this._camera = app.createCamera(null, null, 'perspective');
        this._camera.position.set(0, 2, 20);
        this._camera.fov = 45.84;
        app.resize(window.innerWidth, window.innerHeight);
        
        // Create geometry
        let geometryCube  = new clay.geometry.Cube();
        let geometryGround  = new clay.geometry.Cube();
        rotateTopFaceUV(geometryGround);
        geometryCube .generateTangents();
        geometryGround .generateTangents();
        
        let shader = clay.shader.library.get('clay.standard', 'diffuseMap');
        let material = new clay.Material({
            shader: shader
        })
                
        this._oimoCube = this._world.add({
            type: "box",
            size: [5, 5, 5],
            pos: [0, 10, 0],
            rot: [-10, 0, 10], // the reference's 10 degree tilt, mirrored to a right-handed frame
            move: true,
            density: 1 / 125, // mass 1
            friction: 0.2,
            restitution: 0.5
        });
        addColliderWireframe(app, 'box', [5, 5, 5], this._oimoCube, false);
        
        this._oimoGround = this._world.add({
           type: "box",
            size: [20, 0.1, 20],
            pos: [0, -2, 0],
            rot: [0, 0, 0],
            move: false,
            density: 1,
            friction: 0.1,
            restitution: 0.1
        });
        addColliderWireframe(app, 'box', [20, 0.1, 20], this._oimoGround, true);
        
        this._rad = 0;
         
        this._meshCube = app.createMesh(geometryCube, material);
        // clay.geometry.Cube has a base size of 2, so use half the Oimo size (5) as scale.
        this._meshCube.scale.set(2.5, 2.5, 2.5);
        this._meshCube.position.set(0, 10, 0);
        this._meshGround = app.createMesh(geometryGround, material);
        // Keep render scale aligned with Oimo size [20, 0.1, 20].
        this._meshGround.scale.set(10, 0.05, 10);
        this._meshGround.position.set(0, -2, 0);
        let diffuse = new clay.Texture2D;
        diffuse.load("../../../../assets/textures/frog.jpg");
        material.set('diffuseMap', diffuse);
        
        app.createAmbientLight("#fff", 1.0);

        this._control = new clay.plugin.OrbitControl({
            target: this._camera,
            domElement: app.container,
            autoRotateSpeed: 10,
            autoRotate :false
        });
        // Reference view: eye (0, 2, 20) looking at the origin. OrbitControl derives the camera
        // from centre / distance / elevation, so the view is set through it.
        this._control.setOption({ center: [0, 0, 0], distance: Math.hypot(2, 20), alpha: Math.atan2(2, 20) * 180 / Math.PI, beta: 0 });
    },
    loop: function () {
        this._control.update(app.deltaTime);

        this._world.step();
        syncColliderWireframes();
        
        let pos = this._oimoCube.getPosition();
        this._meshCube.position.set(pos.x, pos.y, pos.z);
        let rot = this._oimoCube.getQuaternion();
        this._meshCube.rotation.set(rot.x, rot.y, rot.z, rot.w);
        //this._camera.lookAt( new clay.Vector3(0,0,0), new clay.Vector3(0, 1, 0));
        //this._camera.position.set( 400 * Math.sin(this._rad ), 0, 400 * Math.cos(this._rad ));
        this._rad += Math.PI/180;
     }
});

window.onresize = function () {
    app.resize(window.innerWidth, window.innerHeight);
};
