let world;
let body;

function initOimo() {
    world = new OIMO.World({ 
        timestep: 1/60, 
        iterations: 8, 
        broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
        worldscale: 1, // scale full world 
        random: true,  // randomize sample
        info: false,   // calculate statistic or not
        gravity: [0,-9.81,0] 
    });

    let groundBody = world.add({
        type: "box",
        size: [20, 0.1, 20],
        pos: [0, -2, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 0.1,
        restitution: 0.1
    });
    body = world.add({
        type: "box",
        size: [5, 5, 5],
        pos: [0, 10, 0],
        rot: [-10, 0, 10], // the reference's 10 degree tilt, mirrored to a right-handed frame
        move: true,
        density: 1 / 125, // mass 1
        friction: 0.2,
        restitution: 0.5
    });
}

let renderer;
let context;
let scene;
let camera;
let modelCube;
let modelGround;
let shader;
let controler;
let cameraControler
let wireCube;
let wireGround;

// Collider wireframe overlay; the W key toggles it.
let showWireframe = true;
const colliderWireframes = [];
let wireShader;

// Adds the outline of a box collider of the given size. Static colliders are green, dynamic ones
// orange; the returned model has to follow its body.
function addColliderWireframe(size, isStatic) {
    if (!wireShader) {
        // The grid/axis shader draws coloured lines; slots 1 and 2 of its palette are the two colours.
        wireShader = new CZPG.GridAxisShader(context, camera);
        wireShader.setUniformObj({ u_colors: [0.5, 0.5, 0.5,  0.27, 0.93, 0.53,  1.0, 0.53, 0.27,  0, 0, 1] });
    }
    const colorIndex = isStatic ? 1 : 2;
    const mesh = new CZPG.Mesh('ColliderWire', {
        a_position: { data: [
            -0.5, -0.5,  0.5,   0.5, -0.5,  0.5,   0.5,  0.5,  0.5,  -0.5,  0.5,  0.5,
            -0.5, -0.5, -0.5,   0.5, -0.5, -0.5,   0.5,  0.5, -0.5,  -0.5,  0.5, -0.5
        ] },
        a_color: { data: new Array(8).fill(colorIndex), numComponents: 1 },
        indices: { data: [0, 1, 1, 2, 2, 3, 3, 0,  4, 5, 5, 6, 6, 7, 7, 4,  0, 4, 1, 5, 2, 6, 3, 7] }
    }, { drawMode: CZPG.LINES });
    const model = new CZPG.Model(mesh);
    model.scale = size;
    colliderWireframes.push(model);
    if (showWireframe) {
        scene.add({ shader: wireShader, model: model });
    }
    return model;
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (const model of colliderWireframes) {
        if (visible) {
            scene.add({ shader: wireShader, model: model });
        } else {
            scene.remove({ shader: wireShader, model: model });
        }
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

function initCzpg() {
    renderer = new CZPG.Renderer('c').setSize('100%', '100%').clear(1.0, 1.0, 1.0, 1.0);
    //renderer = new CZPG.Renderer('c').setSize(window.innerWidth, window.innerHeight).clear(1.0, 1.0, 1.0, 1.0);
    context = renderer.context;
    scene = new CZPG.Scene(renderer);
    controler = scene.controler;
    context.canvas.width = window.innerWidth;
    context.canvas.height = window.innerHeight;
    // setSize() above set the viewport while the canvas was still 150 px high (its parent has no
    // height), so the scene was drawn into the bottom strip of the canvas. Set it for the new size.
    context.viewport(0, 0, context.canvas.width, context.canvas.height);
    camera = new CZPG.PerspectiveCamera(45.84, context.canvas.width/context.canvas.height, 0.1, 500);
    camera.position = [0, 2, 20];
    camera.updateViewMatrix(); // lookAt target is [0,0,0] by default
    // Is there need a orbit control? cause it rotate by default...
    cameraControler = new CZPG.OrbitControls(camera, context.canvas, controler);
    cameraControler.enableDamping = true;
    cameraControler.autoRotate = false;
    // Reference view: eye (0, 2, 20) looking at the origin.
    cameraControler.target.set(0, 0, 0);

    const textures = CZPG.createTextures(context, { 
        pic: {
            src : '../../../../assets/textures/frog.jpg',
            min : context.LINEAR_MIPMAP_LINEAR,
            mag : context.LINEAR,
        },
    });

    modelCube = CZPG.Cube.createModel();
    modelCube.scale = [5, 5, 5];
    shader = new CZPG.FlatTextureShader(context, camera, textures.pic);
    scene.add({shader: shader, model: modelCube});

    // CZPG.Cube maps the picture upright on the top face (top edge away from the camera). Build the
    // ground from the same vertex data with the UVs of the top face (vertices 20-23) turned a
    // quarter, so the frog on the ground lies head to the left as seen from the camera, as in the
    // Babylon.js reference.
    const groundArrays = CZPG.Cube.createVertices();
    groundArrays[CZPG.ATTRIB_UV_NAME].data.splice(40, 8, 1, 0, 0, 0, 0, 1, 1, 1);
    modelGround = new CZPG.Model(new CZPG.Mesh('Ground', groundArrays, { cullFace: false }));
    modelGround.position = [0, -2, 0];
    modelGround.scale = [20, 0.1, 20];
    scene.add({shader: shader, model: modelGround});

    wireCube = addColliderWireframe([5, 5, 5], false);
    wireGround = addColliderWireframe([20, 0.1, 20], true);
    wireGround.position = [0, -2, 0];

}

function animate() {
    let resized = false;
    let rad = 0;
    let loop = new CZPG.Render(function(timespan) {
        resized = renderer.clear(1.0, 1.0, 1.0, 1.0).fixCanvasToDisplay(window.devicePixelRatio);
        if(resized) camera.updateProjMatrix( context.canvas.width / context.canvas.height );
        updatePhysics();
        cameraControler.update();
        scene.render();
    }).start();
}    

function updatePhysics() {
    world.step();
    
    let p = body.position;
    let q = body.quaternion;

    modelCube.position = [p.x, p.y, p.z];
    modelCube.quaternion = [q.x, q.y, q.z, q.w];
    wireCube.position = [p.x, p.y, p.z];
    wireCube.quaternion = [q.x, q.y, q.z, q.w];
}

initOimo();
initCzpg();
animate();
