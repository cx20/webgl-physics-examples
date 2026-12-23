import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let showWireframe = true;
let container;
let camera, scene, renderer;
let meshGround;
let meshCube;
let world;
let shape;
let body;
let controls;
let debugGround, debugCube;

function initCannon() {
    // Setup our world
    world = new CANNON.World();
    world.gravity.set(0, -9.81, 0);
    world.broadphase = new CANNON.NaiveBroadphase();
    world.solver.iterations = 10;

    // Materials as in the reference: the ground friction 0.1 / restitution 0.1, the cube friction 0.2 /
    // restitution 0.5 and mass 1. Cannon multiplies the values of the two materials.
    let groundMaterial = new CANNON.Material({ friction: 0.1, restitution: 0.1 });
    let cubeMaterial = new CANNON.Material({ friction: 0.2, restitution: 0.5 });
    
    // Create a plane
    let groundBody = new CANNON.Body({
        mass: 0, // mass == 0 makes the body static
        position: new CANNON.Vec3(0, -2, 0),
        material: groundMaterial
    });
    let groundShape = new CANNON.Box(new CANNON.Vec3(10, 0.05, 10));
    groundBody.addShape(groundShape);
    world.addBody(groundBody);

    // Create a box
    shape = new CANNON.Box(new CANNON.Vec3(2.5, 2.5, 2.5));
    body = new CANNON.Body({
        mass: 1, // kg
        position: new CANNON.Vec3(0, 10, 0), // m
        shape: shape,
        material: cubeMaterial
    });
    // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
    // this right-handed frame, the angle about x is negative.
    body.quaternion.set(-0.0868241, 0.0075961, 0.0868241, 0.9924039);
    world.addBody(body);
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
    meshCube.rigidBody = body; // THREE.Object3D#rigidBody has a field of CANNON.RigidBody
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
    controls.update();
    requestAnimationFrame(animate);
    render();
}

function updatePhysics() {
    world.step(1/60);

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

initCannon();
initThree();
setWireframeVisible(showWireframe);
animate();
