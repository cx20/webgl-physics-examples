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
        "無":[0xDC/0xFF, 0xAA/0xFF, 0x6B/0xFF],    // 段ボール色
        "白":[0xff/0xFF, 0xff/0xFF, 0xff/0xFF],
        "肌":[0xff/0xFF, 0xcc/0xFF, 0xcc/0xFF],
        "茶":[0x80/0xFF, 0x00/0xFF, 0x00/0xFF],
        "赤":[0xff/0xFF, 0x00/0xFF, 0x00/0xFF],
        "黄":[0xff/0xFF, 0xff/0xFF, 0x00/0xFF],
        "緑":[0x00/0xFF, 0xff/0xFF, 0x00/0xFF],
        "水":[0x00/0xFF, 0xff/0xFF, 0xff/0xFF],
        "青":[0x00/0xFF, 0x00/0xFF, 0xff/0xFF],
        "紫":[0x80/0xFF, 0x00/0xFF, 0x80/0xFF]
    };
    return colorHash[c];
}

let meshCubes = [];
let oimoCubes = [];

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
        this._camera.position.set(-0.33, 4.99, 32.8);
        this._camera.fov = 45.84;
        app.resize(window.innerWidth, window.innerHeight);
        // Create geometry
        let geometryCube  = new clay.geometry.Cube();
        let geometryGround  = new clay.geometry.Cube();
        geometryCube .generateTangents();
        geometryGround .generateTangents();
        
        let shader = clay.shader.library.get('clay.standard', 'diffuseMap');
        let materialGround = new clay.Material({
            shader: shader
        })
        let diffuse = new clay.Texture2D;
        diffuse.load("white.png"); // white.png
        
        this._oimoGround = this._world.add({
           type: "box",
            size: [20*2, 0.4*2, 20*2],
            pos: [0, -8, 0],
            rot: [0, 0, 0],
            move: false,
            density: 1
        });
        addColliderWireframe(app, 'box', [20*2, 0.4*2, 20*2], this._oimoGround, true);
        
        let box_size = 0.8;
        let DOT_SIZE = 0.8;
        let w = DOT_SIZE*0.2;
        let h = DOT_SIZE*1.5;
        let d = DOT_SIZE;
        let y = -2;
        let i = 0;
        for (let x = 0; x < 16; x++) {
            for (let z = 0; z < 16; z++) {
                i = x + z * 16;
                let x1 = -13.75 * DOT_SIZE + x * (DOT_SIZE * 2);
                let y1 = y*(DOT_SIZE*2);
                let z1 = -15 * DOT_SIZE + z * (DOT_SIZE * 2) * 1.2;
                let rgbColor = getRgbColor(dataSet[i]);
                let meshCube = app.createCube({color:rgbColor});
                //meshCube.scale.set(box_size, box_size, box_size);
                meshCube.scale.set(w, h, d);
                meshCube.position.set(x1*2, y1*2, z1*2);
                meshCubes.push(meshCube);
                let oimoCube = this._world.add({
                    type: "box",
                    //size: [box_size*2, box_size*2, box_size*2],
                    size: [w*2, h*2, d*2],
                    pos: [x1, y1, z1],
                    rot: [0, 0, 0],
                    move: true,
                    density: 1
                });
                addColliderWireframe(app, 'box', [w*2, h*2, d*2], oimoCube, false);
                oimoCubes.push(oimoCube);
            }
        }
        for ( i = 0; i < 16; i++ ) 
        {
            w = DOT_SIZE;
            h = DOT_SIZE;
            d = DOT_SIZE;
            x = 0;
            y = 1;
            z = i;
            let x1 = -14.375 * DOT_SIZE + x * (DOT_SIZE * 2);
            let y1 = y*(DOT_SIZE*2);
            let z1 = -15 * DOT_SIZE + z * (DOT_SIZE * 2) * 1.2;
            let meshCube = app.createCube({color:getRgbColor("赤")});
            meshCube.scale.set(w, h, d);
            meshCube.position.set(x1*2, y1*2, z1*2);
            meshCubes.push(meshCube);
            let oimoCube = this._world.add({
                type: "box",
                size: [w*2, h*2, d*2],
                pos: [x1, y1, z1],
                rot: [0, 0, 0],
                move: true,
                density: 1
            });
            addColliderWireframe(app, 'box', [w*2, h*2, d*2], oimoCube, false);
            oimoCubes.push(oimoCube);
        }
        this._rad = 0;
         
        this._meshGround = app.createMesh(geometryGround, materialGround);
        this._meshGround.scale.set(20, 0.4, 20);
        this._meshGround.position.set(0, -8, 0);
        materialGround.set('diffuseMap', diffuse);
        
        app.createAmbientLight("#fff", 0.2);
        this._mainLight = app.createDirectionalLight([-1, -1, -1]);

        this._control = new clay.plugin.OrbitControl({
            target: this._camera,
            domElement: app.container,
            autoRotateSpeed: 10,
            autoRotate :false
        });
        // Reference view (eye 10 up / 30 back from a target just off the layout centre) in this cell's units.
        // OrbitControl derives the camera from centre / distance / elevation, so the view is set through it.
        this._control.setOption({ center: [-0.33, -5.68, 0.8], distance: Math.hypot(10.67, 32), alpha: Math.atan2(10, 30) * 180 / Math.PI, beta: 0 });
    },
    loop: function () {
        this._control.update(app.deltaTime);

        this._world.step();
        syncColliderWireframes();
        
        for ( let i = 0; i < oimoCubes.length; i++ ) {
            let oimoCube = oimoCubes[i];
            let meshCube = meshCubes[i];
            let pos = oimoCube.getPosition();
            meshCube.position.set(pos.x, pos.y, pos.z);
            let rot = oimoCube.getQuaternion();
            meshCube.rotation.set(rot.x, rot.y, rot.z, rot.w);
        }
     }
});