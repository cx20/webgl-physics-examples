import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';

// Collider wireframe overlay; the W key toggles it.
let showWireframe = true;
const colliderWireframes = [];

// Adds the outline of a collider `geometry` under `parent` (a mesh follows its body, so the outline
// does too). Static colliders are green, dynamic ones orange.
function addColliderWireframe(parent, geometry, isStatic) {
    const lineGeometry = geometry.type === 'SphereGeometry'
        ? sphereOutlineGeometry(geometry.parameters.radius)
        : new THREE.EdgesGeometry(geometry);
    const lines = new THREE.LineSegments(
        lineGeometry,
        new THREE.LineBasicMaterial({ color: isStatic ? 0x44ee88 : 0xff8844 })
    );
    lines.visible = showWireframe;
    parent.add(lines);
    colliderWireframes.push(lines);
    return lines;
}

// Outline of a sphere: three great circles, drawn slightly larger than the sphere. (A coarse
// wireframe sphere of the same radius has its chords inside a smooth ball mesh, which hides it.)
function sphereOutlineGeometry(radius, segments = 32) {
    const r = radius * 1.01;
    const points = [];
    for (let axis = 0; axis < 3; axis++) {
        for (let i = 0; i < segments; i++) {
            for (const k of [i, i + 1]) {
                const t = (k / segments) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r;
                if (axis === 0) points.push(0, c, s);
                else if (axis === 1) points.push(c, 0, s);
                else points.push(c, s, 0);
            }
        }
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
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

let camera, scene, light, renderer, container;
let controls;
let world;

const meshes = [];
const bodies = [];

const CONE_COUNT = 200;
const CONE_HALF_HEIGHT = 2;
const CONE_RADIUS = 1;

let buffgeoCone, buffgeoBox;
let matCone, matGround, matGroundTrans;

function addStaticBox(size, position, transparent = false) {
    const mat = transparent ? matGroundTrans : matGround;
    const mesh = new THREE.Mesh(buffgeoBox, mat);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.receiveShadow = true;
    scene.add(mesh);
    addColliderWireframe(mesh, buffgeoBox, true);
}

async function init() {
    await RAPIER.init();

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 1000);
    camera.position.set(18, 20, 30);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x3d4047);
    // The lights of the Babylon.js + Havok reference: hemispheric 0.8 from (1, 1, 0), directional
    // 1.2 from (0.4, 1, 0.3). Like the camera, they keep the x of the left-handed reference, so they
    // light the same sides of the slab. The factor 2 is for the linear colour space.
    const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.8 * 2);
    hemi.position.set(1, 1, 0);
    scene.add(hemi);

    light = new THREE.DirectionalLight(0xffffff, 1.2 * 2);
    light.position.set(20, 50, 15);
    light.castShadow = true;
    // The shadow camera covers the whole slab.
    light.shadow.camera.left = light.shadow.camera.bottom = -30;
    light.shadow.camera.right = light.shadow.camera.top = 30;
    light.shadow.camera.far = 120;
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.normalBias = 0.05;
    scene.add(light);

    buffgeoCone = new THREE.CylinderGeometry(0.1, CONE_RADIUS, CONE_HALF_HEIGHT * 2, 20);
    buffgeoBox = new THREE.BoxGeometry(1, 1, 1);

    const loader = new THREE.TextureLoader();
    const texture = loader.load('../../../../assets/textures/carrot.jpg');
    texture.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it looks washed out

    matCone = new THREE.MeshLambertMaterial({ map: texture });
    // Under these lights the slab's top shows the reference's grey-blue (about 106, 112, 124).
    matGround = new THREE.MeshLambertMaterial({ color: 0x666a77 });
    matGroundTrans = new THREE.MeshLambertMaterial({ color: 0x4a4d55, transparent: true, opacity: 0.6 });

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;

    container = document.getElementById('container');
    container.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);

    // Rapier physics world
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // Ground
    const groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -2, 0);
    const groundBody = world.createRigidBody(groundBodyDesc);
    world.createCollider(
        RAPIER.ColliderDesc.cuboid(20, 2, 20).setFriction(0.6).setRestitution(0.2),
        groundBody
    );
    addStaticBox([40, 4, 40], [0, -2, 0]);

    // Walls
    const wallData = [
        { size: [10, 10,  1], pos: [ 0, 5, -5], half: [5, 5, 0.5] },
        { size: [10, 10,  1], pos: [ 0, 5,  5], half: [5, 5, 0.5] },
        { size: [ 1, 10, 10], pos: [-5, 5,  0], half: [0.5, 5, 5] },
        { size: [ 1, 10, 10], pos: [ 5, 5,  0], half: [0.5, 5, 5] },
    ];

    for (const wall of wallData) {
        addStaticBox(wall.size, wall.pos, true);
        const wallBodyDesc = RAPIER.RigidBodyDesc.fixed()
            .setTranslation(wall.pos[0], wall.pos[1], wall.pos[2]);
        const wallBody = world.createRigidBody(wallBodyDesc);
        world.createCollider(
            RAPIER.ColliderDesc.cuboid(wall.half[0], wall.half[1], wall.half[2]),
            wallBody
        );
    }

    // Cones
    for (let i = 0; i < CONE_COUNT; i++) {
        const x = -3.5 + Math.random() * 7;
        const y = 20 + Math.random() * 10;
        const z = -3.5 + Math.random() * 7;

        const bodyDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z);
        const body = world.createRigidBody(bodyDesc);
        world.createCollider(
            RAPIER.ColliderDesc.cone(CONE_HALF_HEIGHT, CONE_RADIUS)
                .setFriction(0.6)
                .setRestitution(0.2),
            body
        );

        const mesh = new THREE.Mesh(buffgeoCone, matCone);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        addColliderWireframe(mesh, new THREE.ConeGeometry(CONE_RADIUS, CONE_HALF_HEIGHT * 2, 8), false);

        bodies.push(body);
        meshes.push(mesh);
    }

    setInterval(updatePhysics, 1000 / 60);
    window.addEventListener('resize', onWindowResize, false);
    loop();
}

function updatePhysics() {
    world.step();

    for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        const mesh = meshes[i];

        const position = body.translation();
        const rotation = body.rotation();
        mesh.position.set(position.x, position.y, position.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);

        if (mesh.position.y < -10) {
            const x = -3.5 + Math.random() * 7;
            const y = 20 + Math.random() * 10;
            const z = -3.5 + Math.random() * 7;
            body.setTranslation({ x, y, z }, true);
            body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
    }
}

function loop() {
    renderer.render(scene, camera);
    controls.update();
    requestAnimationFrame(loop);
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

init();
