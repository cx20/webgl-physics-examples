import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';

let world, body;
let camera, scene, renderer, duck, plane;
let wireframeCube;
let showWireframe = true;
let controls;

// Half extents of the duck collider: the reference box is 1.5 x 1.5 x 1.0 around the unscaled model.
const cubeSizeX = 0.75;
const cubeSizeY = 0.75;
const cubeSizeZ = 0.5;

function createWireframeCube(w, h, d) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const material = new THREE.MeshBasicMaterial({ color: 0x00ff00, wireframe: true });
    return new THREE.Mesh(geometry, material);
}

function createPlane(w, h) {
    const geometry = new THREE.PlaneGeometry(w, h);
    // Unlit: the reference ground is a white plane under one hemispheric light of 0.7 from straight
    // above, which renders as a uniform grey of 180 (no shadow, no shading).
    const material = new THREE.MeshBasicMaterial({ color: 0xb4b4b4 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0;
    return mesh;
}

function loadDuck() {
    const loader = new GLTFLoader();
    const url = 'https://rawcdn.githack.com/cx20/gltf-test/5465cc37/sampleModels/Duck/glTF/Duck.gltf';
    loader.load(url, function(data) {
        const object = data.scene;
        object.traverse(function(child) {
            if (child instanceof THREE.Mesh) {
                child.translateY(child.position.y - 100);
            }
        });
        object.scale.set(1, 1, 1);
        duck = object;
        duck.castShadow = true;
        duck.receiveShadow = true;
        scene.add(duck);

        setInterval(() => {
            updatePhysics();
        }, 1000 / 60);

        animate();
    });
}

async function init() {
    await RAPIER.init();

    const w = window.innerWidth;
    const h = window.innerHeight;

    camera = new THREE.PerspectiveCamera(45.84, w / h, 0.1, 1000);
    camera.position.set(0, 14, 15.59);

    scene = new THREE.Scene();

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(w, h);
    renderer.setClearColor(0x33334b, 1);

    const light = new THREE.DirectionalLight(0xffffff, 2);
    light.position.set(10, 10, 10);
    const amb = new THREE.AmbientLight(0x404040);

    plane = createPlane(20, 20);
    plane.rotation.x = -Math.PI / 2;

    wireframeCube = createWireframeCube(cubeSizeX * 2, cubeSizeY * 2, cubeSizeZ * 2);

    scene.add(camera);
    scene.add(light);
    scene.add(amb);
    scene.add(plane);
    scene.add(wireframeCube);

    document.body.appendChild(renderer.domElement);
    renderer.render(scene, camera);

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    controls = new OrbitControls(camera, renderer.domElement);

    controls.target.set(0, 5, 0);

    // Rapier physics
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // Ground
    const groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.1, 0);
    const groundBody = world.createRigidBody(groundBodyDesc);
    world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.1, 10), groundBody);

    // Duck rigid body
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 10, 0)
        // Start with a slight tilt (euler 8, 0, 10 deg) and a spin, as in the reference.
        .setRotation({ x: 0.0695, y: -0.0061, z: 0.0869, w: 0.9938 });
    body = world.createRigidBody(bodyDesc);
    body.setAngvel({ x: 0, y: 0, z: 4.5 }, true);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(cubeSizeX, cubeSizeY, cubeSizeZ)
        .setFriction(0.5)
        .setRestitution(0.2);
    world.createCollider(colliderDesc, body);

    loadDuck();
}

function animate() {
    controls.update();
    requestAnimationFrame(animate);
    renderer.render(scene, camera);
}

function updatePhysics() {
    world.step();

    const position = body.translation();
    const rotation = body.rotation();

    duck.position.set(position.x, position.y, position.z);
    duck.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);

    wireframeCube.position.set(position.x, position.y, position.z);
    wireframeCube.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
}

init();

document.addEventListener('click', function() {
    body.setLinvel({ x: 0, y: 5, z: 0 }, true);
}, false);

function setWireframeVisible(visible) {
    showWireframe = visible;
    if (wireframeCube) {
        wireframeCube.visible = visible;
    }
    const hint = document.getElementById('hint');
    if (hint) {
        hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
    }
}

window.addEventListener('keydown', function (event) {
    if (event.repeat) {
        return;
    }
    if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});
