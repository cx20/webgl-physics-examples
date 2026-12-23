import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let showWireframe = true;
let container;
let camera, scene, renderer;
let controls;
let meshGround;
let meshCube;
let world;
let body;
let debugGround, debugCube;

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

function initThree() {
    container = document.getElementById('container');
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.y = 2;
    camera.position.z = 20;
    scene = new THREE.Scene();

    let loader = new THREE.TextureLoader();
    let texture = loader.load('../../../../assets/textures/frog.jpg');  // frog.jpg
    texture.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out

    let material = new THREE.MeshBasicMaterial({map: texture});
    let geometryGround = rotateTopFaceUV(new THREE.BoxGeometry(20, 0.1, 20));
    meshGround = new THREE.Mesh(geometryGround, material);
    meshGround.position.y = -2;
    scene.add(meshGround);
    debugGround = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(20, 0.1, 20)),
        new THREE.LineBasicMaterial({ color: 0x44ee88 })
    );
    debugGround.position.y = -2;
    scene.add(debugGround);

    let geometryCube = new THREE.BoxGeometry(5, 5, 5);
    meshCube = new THREE.Mesh(geometryCube, material);
    scene.add(meshCube);
    debugCube = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(5, 5, 5)),
        new THREE.LineBasicMaterial({ color: 0xff8844 })
    );
    debugCube.position.set(0, 10, 0);
    scene.add(debugCube);

    renderer = new THREE.WebGLRenderer();
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0xffffff);
    renderer.setSize(window.innerWidth, window.innerHeight);
    container.appendChild(renderer.domElement);

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    controls = new OrbitControls( camera, renderer.domElement );
    controls.target.set(0, 0, 0);

    setInterval( () => {
        updatePhysics();
    }, 1000/60 );
}

function animate() {
    requestAnimationFrame(animate);
    controls.update();
    render();
}

function updatePhysics() {
    world.step();

    meshCube.position.x = body.position.x;
    meshCube.position.y = body.position.y;
    meshCube.position.z = body.position.z;
    meshCube.quaternion.x = body.quaternion.x;
    meshCube.quaternion.y = body.quaternion.y;
    meshCube.quaternion.z = body.quaternion.z;
    meshCube.quaternion.w = body.quaternion.w;
    if (debugCube) {
        debugCube.position.set(body.position.x, body.position.y, body.position.z);
        debugCube.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    }
}

function render() {
    renderer.render(scene, camera);
}

// The ground shows the frog as in the Babylon.js reference: head to the left, seen from the
// camera. BoxGeometry maps the image upright on the top face (top edge away from the camera), so
// turn the UVs of the top face (vertices 8-11) a quarter turn.
function rotateTopFaceUV(geometry) {
    const uv = geometry.attributes.uv;
    for (let i = 8; i < 12; i++) {
        const u = uv.getX(i);
        const v = uv.getY(i);
        uv.setXY(i, v, 1 - u);
    }
    uv.needsUpdate = true;
    return geometry;
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    if (debugGround) debugGround.visible = visible;
    if (debugCube) debugCube.visible = visible;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
}

window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});

initOimo();
initThree();
setWireframeVisible(showWireframe);
animate();
