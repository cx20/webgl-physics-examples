import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let showWireframe = true;
let container;
let camera, scene, renderer;
let meshGround;
let meshCube;
let world;
let body;
let controls;
let debugGround, debugCube;

function initOimo() {
    world = new OIMO.World();
    world.setGravity(new OIMO.Vec3(0, -9.81, 0)); // assigning world.gravity has no effect
    
    let groundShapec = new OIMO.ShapeConfig();
    groundShapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(10, 0.05, 10));
    // Materials as in the reference: the ground friction 0.1 / restitution 0.1, the cube friction
    // 0.2 / restitution 0.5 and mass 1.
    groundShapec.friction = 0.1;
    groundShapec.restitution = 0.1;
    let groundBodyc = new OIMO.RigidBodyConfig();
    groundBodyc.type = OIMO.RigidBodyType.STATIC;
    groundBodyc.position = new OIMO.Vec3(0, -2, 0);
    let groundBody = new OIMO.RigidBody(groundBodyc);
    groundBody.addShape(new OIMO.Shape(groundShapec));
    world.addRigidBody(groundBody);
    
    let shapec = new OIMO.ShapeConfig();
    shapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(2.5, 2.5, 2.5));
    shapec.density = 1 / 125; // mass 1
    shapec.friction = 0.2;
    shapec.restitution = 0.5;
    let bodyc = new OIMO.RigidBodyConfig();
    bodyc.type = OIMO.RigidBodyType.DYNAMIC;
    bodyc.position = new OIMO.Vec3(0, 10, 0);
    body = new OIMO.RigidBody(bodyc);
    // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
    // this right-handed frame, the angle about x is negative.
    body.setRotationXyz(new OIMO.Vec3(-Math.PI*10/180, 0, Math.PI*10/180));
    body.addShape(new OIMO.Shape(shapec));
    world.addRigidBody(body);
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
    controls.update();
    requestAnimationFrame(animate);
    render();
}

function updatePhysics() {
    world.step(1/60);

    meshCube.position.x = body.getPosition().x;
    meshCube.position.y = body.getPosition().y;
    meshCube.position.z = body.getPosition().z;
    meshCube.quaternion.x = body.getOrientation().x;
    meshCube.quaternion.y = body.getOrientation().y;
    meshCube.quaternion.z = body.getOrientation().z;
    meshCube.quaternion.w = body.getOrientation().w;
    if (debugCube) {
        debugCube.position.set(body.getPosition().x, body.getPosition().y, body.getPosition().z);
        debugCube.quaternion.set(body.getOrientation().x, body.getOrientation().y, body.getOrientation().z, body.getOrientation().w);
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
