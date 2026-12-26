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

const PIECE_COUNT = 300;

function createShogiGeometry(w, h, d) {
    const positions = [
        // Front face
        -0.5 * w, -0.5 * h,  0.7 * d,
         0.5 * w, -0.5 * h,  0.7 * d,
         0.35 * w, 0.5 * h,  0.4 * d,
        -0.35 * w, 0.5 * h,  0.4 * d,

        // Back face
        -0.5 * w, -0.5 * h, -0.7 * d,
         0.5 * w, -0.5 * h, -0.7 * d,
         0.35 * w, 0.5 * h, -0.4 * d,
        -0.35 * w, 0.5 * h, -0.4 * d,

        // Top face
         0.35 * w, 0.5 * h,  0.4 * d,
        -0.35 * w, 0.5 * h,  0.4 * d,
        -0.35 * w, 0.5 * h, -0.4 * d,
         0.35 * w, 0.5 * h, -0.4 * d,

        // Bottom face
        -0.5 * w, -0.5 * h,  0.7 * d,
         0.5 * w, -0.5 * h,  0.7 * d,
         0.5 * w, -0.5 * h, -0.7 * d,
        -0.5 * w, -0.5 * h, -0.7 * d,

        // Right face
         0.5 * w, -0.5 * h,  0.7 * d,
         0.35 * w, 0.5 * h,  0.4 * d,
         0.35 * w, 0.5 * h, -0.4 * d,
         0.5 * w, -0.5 * h, -0.7 * d,

        // Left face
        -0.5 * w, -0.5 * h,  0.7 * d,
        -0.35 * w, 0.5 * h,  0.4 * d,
        -0.35 * w, 0.5 * h, -0.4 * d,
        -0.5 * w, -0.5 * h, -0.7 * d,

        // Front2 face
        -0.35 * w, 0.5 * h,  0.4 * d,
         0.35 * w, 0.5 * h,  0.4 * d,
         0.0 * w,  0.6 * h,  0.35 * d,

        // Back2 face
        -0.35 * w, 0.5 * h, -0.4 * d,
         0.35 * w, 0.5 * h, -0.4 * d,
         0.0 * w,  0.6 * h, -0.35 * d,

        // Right2 Face
         0.35 * w, 0.5 * h,  0.4 * d,
         0.35 * w, 0.5 * h, -0.4 * d,
         0.0 * w,  0.6 * h, -0.35 * d,
         0.0 * w,  0.6 * h,  0.35 * d,

        // Left2 Face
        -0.35 * w, 0.5 * h,  0.4 * d,
        -0.35 * w, 0.5 * h, -0.4 * d,
         0.0 * w,  0.6 * h, -0.35 * d,
         0.0 * w,  0.6 * h,  0.35 * d,
    ];

    const texcoords = [
        // Front face
        0.5,          0.5,
        0.75,         0.5,
        0.75 - 0.25 / 8, 1.0,
        0.5  + 0.25 / 8, 1.0,

        // Back face
        0.5,          0.5,
        0.25,         0.5,
        0.25 + 0.25 / 8, 1.0,
        0.5  - 0.25 / 8, 1.0,

        // Top face
        0.75, 0.5,
        0.5,  0.5,
        0.5,  0.0,
        0.75, 0.0,

        // Bottom face
        0.0,  0.5,
        0.25, 0.5,
        0.25, 1.0,
        0.0,  1.0,

        // Right face
        0.0,  0.5,
        0.0,  0.0,
        0.25, 0.0,
        0.25, 0.5,

        // Left face
        0.5,  0.5,
        0.5,  0.0,
        0.25, 0.0,
        0.25, 0.5,

        // Front2 face
        0.75,  0.0,
        1.0,   0.0,
        1.0,   0.5,

        // Back2 face
        0.75,  0.0,
        1.0,   0.0,
        1.0,   0.5,

        // Right2 Face
        0.75,  0.0,
        1.0,   0.0,
        1.0,   0.5,
        0.75,  0.5,

        // Left2 Face
        0.75,  0.0,
        1.0,   0.0,
        1.0,   0.5,
        0.75,  0.5,
    ];

    const indices = [
         0,  1,  2,    0,  2,  3,
         4,  5,  6,    4,  6,  7,
         8,  9, 10,    8, 10, 11,
        12, 13, 14,   12, 14, 15,
        16, 17, 18,   16, 18, 19,
        20, 21, 22,   20, 22, 23,
        24, 25, 26,
        27, 28, 29,
        30, 33, 31,   33, 32, 31,
        34, 35, 36,   34, 36, 37,
    ];

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(texcoords, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}

function addStaticBox(size, position, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    addColliderWireframe(mesh, mesh.geometry, true);
}

function randomQuaternion() {
    const euler = new THREE.Euler(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI
    );
    return new THREE.Quaternion().setFromEuler(euler);
}

async function init() {
    await RAPIER.init();

    camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 0, 40);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x2b2f38);
    // The lights of the Babylon.js + Havok reference (hemispheric 0.9 from (1, 1, 0), directional
    // 1.4 from (0.4, 1, 0.3)), with x mirrored because Babylon.js is left-handed. The factor 2 is
    // for the linear colour space: it gives lit faces the brightness of the reference.
    const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.9 * 2);
    hemi.position.set(-1, 1, 0);
    scene.add(hemi);

    light = new THREE.DirectionalLight(0xffffff, 1.4 * 2);
    light.position.set(-20, 50, 15);
    light.castShadow = true;
    // The default shadow camera (10 x 10) covers only a part of the heap.
    light.shadow.camera.left = light.shadow.camera.bottom = -20;
    light.shadow.camera.right = light.shadow.camera.top = 20;
    light.shadow.camera.far = 100;
    light.shadow.mapSize.set(2048, 2048);
    // Not normalBias: it would push the faces wound clockwise into their own shadow.
    light.shadow.bias = -0.001;
    scene.add(light);

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;

    container = document.getElementById('container');
    container.appendChild(renderer.domElement);

    const loader = new THREE.TextureLoader();
    const shogiTexture = loader.load('../../../../assets/textures/shogi_001/shogi.png');
    shogiTexture.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it looks washed out
    shogiTexture.wrapS = THREE.ClampToEdgeWrapping;
    shogiTexture.wrapT = THREE.ClampToEdgeWrapping;
    shogiTexture.flipY = false;
    shogiTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const shogiMaterial = new THREE.MeshLambertMaterial({
        map: shogiTexture,
        side: THREE.DoubleSide
    });

    controls = new OrbitControls(camera, renderer.domElement);
    controls.autoRotate = false;

    // Rapier physics world
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // Ground
    const groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -10, 0);
    const groundBody = world.createRigidBody(groundBodyDesc);
    world.createCollider(RAPIER.ColliderDesc.cuboid(6.5, 0.05, 6.5), groundBody);
    // Under these lights the colour gives the top the (124, 129, 144) of the reference.
    addStaticBox([13, 0.1, 13], [0, -10, 0], new THREE.MeshLambertMaterial({ color: 0x6f7380 }));

    const pieceW = 1.6;
    const pieceH = 1.6;
    const pieceD = 0.32;

    const pieceGeometry = createShogiGeometry(pieceW, pieceH, pieceD);

    for (let i = 0; i < PIECE_COUNT; i++) {
        const x = (Math.random() - 0.5) * 15;
        const y = (Math.random() + 1.0) * 15;
        const z = (Math.random() - 0.5) * 15;
        const q = randomQuaternion();

        const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(x, y, z)
            .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
        const body = world.createRigidBody(bodyDesc);
        world.createCollider(
            RAPIER.ColliderDesc.cuboid(pieceW * 0.5, pieceH * 0.5, pieceD * 0.7),
            body
        );

        const mesh = new THREE.Mesh(pieceGeometry, shogiMaterial);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        addColliderWireframe(mesh, new THREE.BoxGeometry(pieceW, pieceH, pieceD * 1.4), false);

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

        if (mesh.position.y < -15) {
            const x = (Math.random() - 0.5) * 8;
            const y = 12 + Math.random() * 26;
            const z = (Math.random() - 0.5) * 8;
            const q = randomQuaternion();
            body.setTranslation({ x, y, z }, true);
            body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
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
