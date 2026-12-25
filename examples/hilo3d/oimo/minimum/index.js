// Hilo3d variable
let camera;
let stage;
let meshGround;
let meshBox;
let ticker;

// oimo variable
let world;
let oimoGround;
let oimoBox;
let rad = 0;

// Collider wireframe overlay; the W key toggles it.
let showWireframe = true;
const colliderWireframes = [];
let colliderWireGeometry;
const colliderWireMaterials = {};

// Adds the outline of a box collider under `parent`. The mesh is a unit box whose scale is the
// collider size and which follows its body, so a unit outline under it matches the collider.
// Static colliders are green, dynamic ones orange.
function addColliderWireframe(parent, isStatic) {
    if (!colliderWireGeometry) {
        colliderWireGeometry = new Hilo3d.Geometry({
            mode: Hilo3d.constants.LINES,
            vertices: new Hilo3d.GeometryData(new Float32Array([
                -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5,
                -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5,  0.5, -0.5,  -0.5,  0.5, -0.5
            ]), 3),
            indices: new Hilo3d.GeometryData(new Uint16Array([
                0, 1, 1, 2, 2, 3, 3, 0,  4, 5, 5, 6, 6, 7, 7, 4,  0, 4, 1, 5, 2, 6, 3, 7
            ]), 1)
        });
    }
    const key = isStatic ? 'static' : 'dynamic';
    if (!colliderWireMaterials[key]) {
        colliderWireMaterials[key] = new Hilo3d.BasicMaterial({
            lightType: 'NONE',
            diffuse: isStatic ? new Hilo3d.Color(0.27, 0.93, 0.53) : new Hilo3d.Color(1.0, 0.53, 0.27)
        });
    }
    const lines = new Hilo3d.Mesh({
        geometry: colliderWireGeometry,
        material: colliderWireMaterials[key],
        visible: showWireframe
    });
    parent.addChild(lines);
    colliderWireframes.push(lines);
    return lines;
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (const lines of colliderWireframes) {
        lines.visible = visible;
    }
    const hint = document.getElementById('hint');
    if (hint) {
        hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
    }
}

window.addEventListener('keydown', (event) => {
    if (event.repeat) {
        return;
    }
    if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});

function initScene() {
    camera = new Hilo3d.PerspectiveCamera({
        aspect: innerWidth / innerHeight,
        far: 500,
        near: 0.1,
        x: 0,
        fov: 45.84,
        y: 2,
        z: 20
    });

    stage = new Hilo3d.Stage({
        container: document.getElementById('container'),
        camera: camera,
        clearColor: new Hilo3d.Color(1.0, 1.0, 1.0),
        width: innerWidth,
        height: innerHeight,
        // By default Hilo3d keeps the canvas at about 1024 pixels, which is blurry on a phone.
        pixelRatio: devicePixelRatio
    });

    window.addEventListener('resize', () => {
        camera.aspect = innerWidth / innerHeight;
        stage.resize(innerWidth, innerHeight, devicePixelRatio);
    });
}

function initWorld() {
    world = new OIMO.World({ 
        timestep: 1/60, 
        iterations: 8, 
        broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
        worldscale: 1, // scale full world 
        random: true,  // randomize sample
        info: false,   // calculate statistic or not
        gravity: [0,-9.81,0] 
    });
}

function addGround() {
    let geometryGround = new Hilo3d.BoxGeometry();
    geometryGround.setAllRectUV([[0, 1], [1, 1], [1, 0], [0, 0]]);
    // The top face turned a quarter: the frog on the ground lies head to the left as seen from the
    // camera, as in the Babylon.js reference.
    geometryGround.setTopUV([[0, 0], [0, 1], [1, 1], [1, 0]]);

    meshGround = new Hilo3d.Mesh({
        scaleX: 20,
        scaleY: 0.1,
        scaleZ: 20,
        x: 0,
        y: -2,
        z: 0,
        geometry: geometryGround,
        material: new Hilo3d.BasicMaterial({
                lightType: 'NONE',
                diffuse:new Hilo3d.LazyTexture({
                src:'../../../../assets/textures/frog.jpg'
            })
        }),
    });

    oimoGround = world.add({
        type: "box",
        size: [20, 0.1, 20],
        pos: [0, -2, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 0.1,
        restitution: 0.1
    });
    stage.addChild(meshGround);
    addColliderWireframe(meshGround, true);

    let orbitControls = new OrbitControls(stage, {
        isLockMove:true,
        isLockZ:true,
    });
}

function addBox() {
    let geometryBox = new Hilo3d.BoxGeometry();
    geometryBox.setAllRectUV([[0, 1], [1, 1], [1, 0], [0, 0]]);

    meshBox = new Hilo3d.Mesh({
        scaleX: 5,
        scaleY: 5,
        scaleZ: 5,
        x: 0,
        y: 10,
        z: 0,
        geometry: geometryBox,
        material: new Hilo3d.BasicMaterial({
            lightType: 'NONE',
            diffuse:new Hilo3d.LazyTexture({
                src:'../../../../assets/textures/frog.jpg'
            })
        }),
        onUpdate: function() {
        }
    });

    oimoBox = world.add({
        type: "box",
        size: [5, 5, 5],
        pos: [0, 10, 0],
        rot: [-10, 0, 10], // the reference's 10 degree tilt, mirrored to a right-handed frame
        move: true,
        density: 1 / 125, // mass 1
        friction: 0.2,
        restitution: 0.5
    });

    stage.addChild(meshBox);

    addColliderWireframe(meshBox, false);
}

function animate() {
    meshGround.onUpdate = function() {
        world.step();

        let pos = oimoBox.getPosition();
        meshBox.setPosition(pos.x, pos.y, pos.z);
        let rot = oimoBox.getQuaternion();
        meshBox.quaternion.set(rot.x, rot.y, rot.z, rot.w);
        
        camera.setPosition(0, 2, 20);
        camera.lookAt(new Hilo3d.Vector3(0, 0, 0));

    };

    ticker = new Hilo3d.Ticker(60);
    ticker.addTick(stage);
    ticker.start(true);
}

initScene();
initWorld();
addGround();
addBox();
animate();
