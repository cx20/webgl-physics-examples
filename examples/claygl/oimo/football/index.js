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

let meshSpheres = [];
let oimoSpheres = [];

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
        this._camera.position.set(0, 2, 30);
        this._camera.fov = 45.84;
        app.resize(window.innerWidth, window.innerHeight);
        // Create geometry
        let geometrySphere  = new clay.geometry.Sphere();
        let geometryGround  = new clay.geometry.Cube();
        geometrySphere.generateTangents();
        geometryGround.generateTangents();
        
        // The reference ground shows the grass picture as it is, so it is not lit.
        let shader = clay.shader.library.get('clay.basic', 'diffuseMap');
        let materialGround = new clay.Material({
            shader: shader
        })
        let diffuse = new clay.Texture2D();
        diffuse.load("../../../../assets/textures/grass.jpg"); // grass.jpg

        let diffuseFootball = new clay.Texture2D();
        diffuseFootball.load("../../../../assets/textures/football.png"); // Football.png
        
        // The reference scene: a 40 x 0.4 x 40 grass slab at y = -2 (2 x 2 tiles), balls of diameter
        // 1.5 on a 1.8 grid from x = -13 and y = 3, with 0..0.1 jitter in x and z. Oimo box sizes are
        // full extents; clay.geometry.Cube spans -1..1, so its scale is the half extent.
        // Materials as in the reference: ground friction 1 / restitution 1, balls friction 0.4 /
        // restitution 0.6.
        this._oimoGround = this._world.add({
           type: "box",
            size: [40, 0.4, 40],
            pos: [0, -2, 0],
            rot: [0, 0, 0],
            move: false,
            density: 1,
            friction: 1.0,
            restitution: 1.0
        });
        addColliderWireframe(app, 'box', [40, 0.4, 40], this._oimoGround, true);
        
        let box_size = 0.75;
        let i = 0;
        for (let y = 0; y < 16; y++) {
            for (let x = 0; x < 16; x++) {
                //i = (15 - x) + (15 - y) * 16;
                i = x + (15 - y) * 16;
                let x1 = -13 + x * box_size * 2 * 1.2 + Math.random() * 0.1;
                let y1 = 3 + y * box_size * 2 * 1.2;
                let z1 = Math.random() * 0.1;
                let rgbColor = getRgbColor(dataSet[i]);
                let meshSphere = app.createSphere({color:rgbColor, diffuseMap:diffuseFootball});
                meshSphere.scale.set(box_size, box_size, box_size);
                meshSphere.position.set(x1, y1, z1);
                meshSpheres.push(meshSphere);
                let oimoSphere = this._world.add({
                    type: "sphere",
                    size: [box_size, box_size, box_size],
                    pos: [x1, y1, z1],
                    rot: [0, 0, 0],
                    move: true,
                    density: 1,
                    friction: 0.4,
                    restitution: 0.6
                });
                addColliderWireframe(app, 'sphere', [box_size, box_size, box_size], oimoSphere, false);
                oimoSpheres.push(oimoSphere);
            }
        }
        this._rad = 0;
         
        this._meshGround = app.createMesh(geometryGround, materialGround);
        this._meshGround.scale.set(20, 0.2, 20);
        this._meshGround.position.set(0, -2, 0);
        materialGround.set('diffuseMap', diffuse);
        materialGround.set('uvRepeat', [2, 2]);
        
        // Lights: the reference has a hemispheric light from above (black ground colour) and a directional
        // light travelling down and away from the camera ((0, -1, 0.5) in Babylon's left-handed frame).
        // With no hemispheric light here, an ambient light of 0.5 and a light of 0.5 from straight above
        // stand in for it (0.5 + 0.5 n.y for the faces that do not point down).
        // The balls also use their colour as emissive in the reference: 1 more of ambient light.
        app.createAmbientLight("#fff", 1.5);
        app.createDirectionalLight([0, -1, 0], "#fff", 0.5);
        this._mainLight = app.createDirectionalLight([0, -1, -0.5], "#fff", 1.0);

        this._control = new clay.plugin.OrbitControl({
            target: this._camera,
            domElement: app.container,
            autoRotateSpeed: 10,
            autoRotate :false
        });
        // Reference view: eye (0, 2, 30) looking at the origin. OrbitControl derives the camera
        // from centre / distance / elevation, so the view is set through it.
        this._control.setOption({ center: [0, 0, 0], distance: Math.hypot(2, 30), alpha: Math.atan2(2, 30) * 180 / Math.PI, beta: 0 });
    },
    loop: function () {
        this._control.update(app.deltaTime);

        this._world.step();
        syncColliderWireframes();
        
        for ( let i = 0; i < oimoSpheres.length; i++ ) {
            let oimoSphere = oimoSpheres[i];
            let meshSphere = meshSpheres[i];
            let pos = oimoSphere.getPosition();
            if (pos.y < -10) {
                // A ball that fell off the ground drops again over the centre, as in the reference.
                oimoSphere.resetPosition(-2.5 + Math.random() * 5, 20 + Math.random() * 10, -2.5 + Math.random() * 5);
                pos = oimoSphere.getPosition();
            }
            meshSphere.position.set(pos.x, pos.y, pos.z);
            let rot = oimoSphere.getQuaternion();
            meshSphere.rotation.set(rot.x, rot.y, rot.z, rot.w);
        }
     }
});

window.onresize = function () {
    app.resize(window.innerWidth, window.innerHeight);
};
