import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';

let showWireframe = true;
let container;
let camera, scene, renderer;
let meshGround, meshCube;
let world, groundBody, boxBody;
let controls;
let debugGround, debugCube;

// Rapier has no Babylon.js plugin, so it takes the reference's effective values: friction combined
// with Min and restitution with Max, as Babylon's HavokPlugin does.
function withReferenceCombineRules(desc, friction, restitution) {
    return desc
        .setFriction(friction)
        .setRestitution(restitution)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
}

async function initRapier() {
    await RAPIER.init();
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    const groundColliderDesc = withReferenceCombineRules(RAPIER.ColliderDesc.cuboid(10, 0.05, 10), 0.1, 0.1);
    const groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -2, 0);
    groundBody = world.createRigidBody(groundBodyDesc);
    world.createCollider(groundColliderDesc, groundBody);

    const boxColliderDesc = withReferenceCombineRules(RAPIER.ColliderDesc.cuboid(2.5, 2.5, 2.5), 0.2, 0.5).setMass(1);
    const boxBodyDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 10, 0);
    boxBody = world.createRigidBody(boxBodyDesc);
    world.createCollider(boxColliderDesc, boxBody);

    // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
    // this right-handed frame, the angle about x is negative.
    boxBody.setRotation({ x: -0.0868241, y: 0.0075961, z: 0.0868241, w: 0.9924039 }, true);
}

function initThree() {
    container = document.getElementById('container');
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.y = 2;
    camera.position.z = 20;
    scene = new THREE.Scene();

    const loader = new THREE.TextureLoader();
    const texture = loader.load('../../../../assets/textures/frog.jpg');
    texture.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out
    const material = new THREE.MeshBasicMaterial({ map: texture });

    const geometryGround = rotateTopFaceUV(new THREE.BoxGeometry(20, 0.1, 20));
    meshGround = new THREE.Mesh(geometryGround, material);
    meshGround.position.y = -2;
    scene.add(meshGround);
    debugGround = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(20, 0.1, 20)),
        new THREE.LineBasicMaterial({ color: 0x44ee88 })
    );
    debugGround.position.y = -2;
    scene.add(debugGround);

    const geometryCube = new THREE.BoxGeometry(5, 5, 5);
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

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);

    setInterval(() => {
        updatePhysics();
    }, 1000 / 60);
}

function updatePhysics() {
    world.step();

    const boxPosition = boxBody.translation();
    const boxRotation = boxBody.rotation();

    meshCube.position.set(boxPosition.x, boxPosition.y, boxPosition.z);
    meshCube.quaternion.set(boxRotation.x, boxRotation.y, boxRotation.z, boxRotation.w);
    if (debugCube) {
        debugCube.position.set(boxPosition.x, boxPosition.y, boxPosition.z);
        debugCube.quaternion.set(boxRotation.x, boxRotation.y, boxRotation.z, boxRotation.w);
    }
}

function animate() {
    controls.update();
    requestAnimationFrame(animate);
    render();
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

initRapier().then(() => {
    initThree();
    setWireframeVisible(showWireframe);
    animate();
});
