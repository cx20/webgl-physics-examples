const dataSet = [
    {imageFile:"../../../../assets/textures/Basketball.jpg", scale:1.0}, // Basketball.jpg
    {imageFile:"../../../../assets/textures/BeachBall.jpg",  scale:0.9}, // BeachBall.jpg
    {imageFile:"../../../../assets/textures/Football.jpg",   scale:1.0}, // Football.jpg
    {imageFile:"../../../../assets/textures/Softball.jpg",   scale:0.3}, // Softball.jpg
    {imageFile:"../../../../assets/textures/TennisBall.jpg", scale:0.3}, // TennisBall.jpg
];
 
let meshSpheres = [];
let oimoSpheres = [];

// collider wireframe (W key)
let debugMeshes = [];        // all collider wireframes (for the W toggle)
let ballDebugMeshes = [];    // per-ball wireframes, parallel to oimoSpheres
let showWireframe = true;
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4];
// The outlines are depth-tested and drawn slightly larger than the collider: lines lying exactly
// on the faces of the visible mesh would be hidden by it.
const DEBUG_OUTSET = 1.02;

let app = clay.application.create('#main', {
    init: function (app) {
        this.initWorld();
        
        this.addGround(app);
        this.addBox(app);
        this.addBall(app);
        
        this._camera = app.createCamera(null, null, 'perspective');
        this._camera.fov = 45.84;
        app.resize(window.innerWidth, window.innerHeight);

        // Lights as in the reference: two directional lights and no ambient term, a weak one pointing
        // down ((0.2, -1, 0.2), intensity 0.2) and the main one travelling down and away from the
        // camera ((-0.5, -0.5, 0.5) in Babylon's left-handed frame, z mirrored here).
        app.createDirectionalLight([0.2, -1, -0.2], "#fff", 0.2);
        this._mainLight = app.createDirectionalLight([-0.5, -0.5, -0.5], "#fff", 1.0);
        this._control = new clay.plugin.OrbitControl({
            target: this._camera,
            domElement: app.container,
            autoRotate: false
        });
        // The reference view: from (0, 2, 30) to the origin. OrbitControl derives the camera from
        // centre / distance / elevation.
        this._control.setOption({ center: [0, 0, 0], distance: Math.hypot(2, 30), alpha: Math.atan2(2, 30) * 180 / Math.PI, beta: 0 });

        setWireframeVisible(showWireframe);
    },
    initWorld: function(app) {
        this._world = new OIMO.World({ 
            timestep: 1/60, 
            iterations: 8, 
            broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
            worldscale: 1, // scale full world 
            random: true,  // randomize sample
            info: false,   // calculate statistic or not
            gravity: [0,-9.81,0] 
        });
    },
    // Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a
    // ball friction 0.4 / restitution 0.8 and mass 1.
    addGround: function(app) {
        let geometryGround  = new clay.geometry.Cube();
        geometryGround.generateTangents();
        
        let shader = clay.shader.library.get('clay.standard', 'diffuseMap');
        let materialGround = new clay.Material({
            shader: shader
        })
        let diffuse = new clay.Texture2D();
        diffuse.load("../../../../assets/textures/grass.jpg"); // grass.jpg

        this._oimoGround = this._world.add({
            type: "box",
            size: [40, 0.4, 40],
            pos: [0, -1.5, 0],
            rot: [0, 0, 0],
            move: false,
            density: 1,
            friction: 0.4,
            restitution: 0.6
        });

        // clay.geometry.Cube spans -1..1, so the scale is half the size.
        this._meshGround = app.createMesh(geometryGround, materialGround);
        this._meshGround.scale.set(20, 0.2, 20);
        this._meshGround.position.set(0, -1.5, 0);
        materialGround.set('diffuseMap', diffuse);
        materialGround.set('uvRepeat', [2, 2]); // 2 x 2 tiles, as in the reference
        materialGround.set('specularColor', [0, 0, 0]); // the reference ground's specular colour is black

        // Collider wireframe (matches the Oimo ground box, full size)
        addWireframeBox(app, 40, 0.4, 40, [0, -1.5, 0], DEBUG_COLOR_STATIC);
    },
    addBox: function(app) {
        // The reference boards are white, lit, emissive 0.5 and half transparent.
        let shader = clay.shader.library.get('clay.standard', 'diffuseMap');
        let materialSurface = new clay.Material({
            shader: shader
        });
        let diffuseSurface = new clay.Texture2D();
        diffuseSurface.load("./white.png"); // white.png
        materialSurface.set('diffuseMap', diffuseSurface);
        materialSurface.set('color', [1, 1, 1]);
        materialSurface.set('emission', [0.5, 0.5, 0.5]);
        materialSurface.depthMask = false;
        materialSurface.transparent = true;
        materialSurface.set('alpha', 0.5);
    
        let boxDataSet = [
            { size:[5, 5,  0.5], pos:[ 0, 1,-2.5], rot:[0,0,0] },
            { size:[5, 5,  0.5], pos:[ 0, 1, 2.5], rot:[0,0,0] },
            { size:[ 0.5, 5, 5], pos:[-2.5, 1, 0], rot:[0,0,0] },
            { size:[ 0.5, 5, 5], pos:[ 2.5, 1, 0], rot:[0,0,0] }
        ];
        let geometrySurface = new clay.geometry.Cube();
        for ( let i = 0; i < boxDataSet.length; i++ ) {
            let size = boxDataSet[i].size;
            let pos  = boxDataSet[i].pos;
            let meshSurface = app.createMesh(
                geometrySurface,
                materialSurface
            );
            meshSurface.position.set(pos[0], pos[1], pos[2]);
            meshSurface.scale.set(size[0]/2, size[1]/2, size[2]/2);
            this._world.add({
                type: "box",
                size: [size[0], size[1], size[2]],
                pos: [pos[0], pos[1], pos[2]],
                rot: [0, 0, 0],
                move: false,
                density: 1,
                friction: 0.4,
                restitution: 0.6
            });

            // Collider wireframe (matches the Oimo wall box, full size)
            addWireframeBox(app, size[0], size[1], size[2], [pos[0], pos[1], pos[2]], DEBUG_COLOR_STATIC);
        }
    },
    addBall: function (app) {
        let shader = clay.shader.library.get('clay.standard', 'diffuseMap');
        let materialSpheres = [];
        for (let i = 0; i < dataSet.length; i++ ) {
            let diffuseSphere = new clay.Texture2D();
            diffuseSphere.load(dataSet[i].imageFile);
            let materialSphere = new clay.Material({
                shader: shader
            });
            materialSphere.set('diffuseMap', diffuseSphere);
            materialSpheres.push(materialSphere);
        }
        
        // clay.geometry.Sphere has radius 1, so a mesh is scaled by the ball's radius.
        let geometrySphere = new clay.geometry.Sphere({ widthSegments: 30, heightSegments: 30 });
        for (let i = 0; i < 150; i++) {
            let x = -2.5 + Math.random() * 5;
            let y = 5 + Math.random() * 10 + i * 0.02;
            let z = -2.5 + Math.random() * 5;
            let pos = Math.floor(Math.random() * dataSet.length);
            let radius = 1.5 * dataSet[pos].scale / 2;
            
            let meshSphere = app.createMesh(
                geometrySphere,
                materialSpheres[pos]
            );
            meshSphere.scale.set(radius, radius, radius);
            meshSphere.position.set(x, y, z);
            meshSpheres.push(meshSphere);
            let oimoSphere = this._world.add({
                type: "sphere",
                size: [radius],
                pos: [x, y, z],
                rot: [0, 0, 0],
                move: true,
                density: 1 / (4 / 3 * Math.PI * radius ** 3), // mass 1, as in the reference
                friction: 0.4,
                restitution: 0.8
            });
            oimoSpheres.push(oimoSphere);

            // Per-ball collider wireframe (matches the Oimo sphere radius)
            let debugMesh = addWireframeSphere(app, radius, [x, y, z], DEBUG_COLOR_DYNAMIC);
            ballDebugMeshes.push(debugMesh);
        }
    },
    loop: function () {
        this._control.update(app.deltaTime);

        this._world.step();
        for ( let i = 0; i < oimoSpheres.length; i++ ) {
            let oimoSphere = oimoSpheres[i];
            let meshSphere = meshSpheres[i];
            let pos = oimoSphere.getPosition();
            meshSphere.position.set(pos.x, pos.y, pos.z);
            let rot = oimoSphere.getQuaternion();
            meshSphere.rotation.set(rot.x, rot.y, rot.z, rot.w);
            let debugMesh = ballDebugMeshes[i];
            if (debugMesh) {
                debugMesh.position.set(pos.x, pos.y, pos.z);
                debugMesh.rotation.set(rot.x, rot.y, rot.z, rot.w);
            }
            if ( meshSphere.position.y < -10 ) {
                let x = -2.5 + Math.random() * 5;
                let y = 10 + Math.random() * 10;
                let z = -2.5 + Math.random() * 5;
                oimoSphere.resetPosition(x, y, z);
            }
        }
    }
});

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

window.onresize = function () {
    app.resize(window.innerWidth, window.innerHeight);
};
