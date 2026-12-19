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

// ‥‥‥‥‥‥‥‥‥‥‥‥‥□□□
// ‥‥‥‥‥‥〓〓〓〓〓‥‥□□□
// ‥‥‥‥‥〓〓〓〓〓〓〓〓〓□□
// ‥‥‥‥‥■■■□□■□‥■■■
// ‥‥‥‥■□■□□□■□□■■■
// ‥‥‥‥■□■■□□□■□□□■
// ‥‥‥‥■■□□□□■■■■■‥
// ‥‥‥‥‥‥□□□□□□□■‥‥
// ‥‥■■■■■〓■■■〓■‥‥‥
// ‥■■■■■■■〓■■■〓‥‥■
// □□■■■■■■〓〓〓〓〓‥‥■
// □□□‥〓〓■〓〓□〓〓□〓■■
// ‥□‥■〓〓〓〓〓〓〓〓〓〓■■
// ‥‥■■■〓〓〓〓〓〓〓〓〓■■
// ‥■■■〓〓〓〓〓〓〓‥‥‥‥‥
// ‥■‥‥〓〓〓〓‥‥‥‥‥‥‥‥
let dataSet = [
    "無","無","無","無","無","無","無","無","無","無","無","無","無","肌","肌","肌",
    "無","無","無","無","無","無","赤","赤","赤","赤","赤","無","無","肌","肌","肌",
    "無","無","無","無","無","赤","赤","赤","赤","赤","赤","赤","赤","赤","肌","肌",
    "無","無","無","無","無","茶","茶","茶","肌","肌","茶","肌","無","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","肌","肌","肌","茶","肌","肌","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","茶","肌","肌","肌","茶","肌","肌","肌","赤",
    "無","無","無","無","茶","茶","肌","肌","肌","肌","茶","茶","茶","茶","赤","無",
    "無","無","無","無","無","無","肌","肌","肌","肌","肌","肌","肌","赤","無","無",
    "無","無","赤","赤","赤","赤","赤","青","赤","赤","赤","青","赤","無","無","無",
    "無","赤","赤","赤","赤","赤","赤","赤","青","赤","赤","赤","青","無","無","茶",
    "肌","肌","赤","赤","赤","赤","赤","赤","青","青","青","青","青","無","無","茶",
    "肌","肌","肌","無","青","青","赤","青","青","黄","青","青","黄","青","茶","茶",
    "無","肌","無","茶","青","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","無","茶","茶","茶","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","茶","茶","茶","青","青","青","青","青","青","青","無","無","無","無","無",
    "無","茶","無","無","青","青","青","青","無","無","無","無","無","無","無","無"
];

function getRgbColor(c) {
    let colorHash = {
        "無": 0xDCAA6B,  // 段ボール色
        "白": 0xffffff,
        "肌": 0xffcccc,
        "茶": 0x800000,
        "赤": 0xff0000,
        "黄": 0xffff00,
        "緑": 0x00ff00,
        "水": 0x00ffff,
        "青": 0x0000ff,
        "紫": 0x800080
    };
    return colorHash[c];
}

let TIME_STEP = 1 / 30;
let world, camera, scene, renderer, controls;

async function init() {
    await RAPIER.init();

    // Three.js シーンの初期化
    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 300);
    // Reference view (eye 10 up / 30 back from a target just off the layout centre), in this cell's units.
    camera.position.set(-2.7, 15.7, 40);
    camera.lookAt(new THREE.Vector3(-2.7, 2.4, 0));

    renderer = new THREE.WebGLRenderer();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x33334b);
    document.body.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(-2.7, 2.4, 0);

    // Rapier の物理ワールド初期化
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    initLights();
    initGround();
    createDominos();
    createShapes();

    setInterval(() => {
        updatePhysics();
    }, 1000 / 60);

    animate();
}

function initLights() {
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
    directionalLight.position.set(0.4, 1, 0.3);
    scene.add(directionalLight);

    const ambientLight = new THREE.AmbientLight(0x101020);
    scene.add(ambientLight);
}

function initGround() {
    // Rapier で床を設定
    const groundColliderDesc = RAPIER.ColliderDesc.cuboid(50, 0.1, 50);
    const groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0, 0);
    const groundBody = world.createRigidBody(groundBodyDesc);
    world.createCollider(groundColliderDesc, groundBody);

    // Three.js で床を作成
    const plane = createPlane(100, 100);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0;
    scene.add(plane);
    addColliderWireframe(scene, new THREE.BoxGeometry(100, 0.2, 100), true);
}

function createPlane(w, h) {
    const loader = new THREE.TextureLoader();
    const texture = loader.load('../../../../assets/textures/grass.jpg');
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(5, 5);
    const material = new THREE.MeshLambertMaterial({ color: 0x777777, map: texture });
    const geometry = new THREE.PlaneGeometry(w, h);
    return new THREE.Mesh(geometry, material);
}

function createShape(x, y, z, w, h, d, mass, color) {
    const geometry = new THREE.SphereGeometry(w, 10, 10);
    const material = new THREE.MeshLambertMaterial({
        color: Math.round(color),
        map: new THREE.TextureLoader().load('../../../../assets/textures/football.png')
    });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    addColliderWireframe(mesh, geometry, false);

    const colliderDesc = RAPIER.ColliderDesc.ball(w);
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z);
    const body = world.createRigidBody(bodyDesc);
    world.createCollider(colliderDesc, body);

    mesh.userData.physicsBody = body;
}

function createDomino(x, y, z, w, h, d, mass, color) {
    const geometry = new THREE.BoxGeometry(w, h, d);
    const material = new THREE.MeshLambertMaterial({ color: Math.round(color) });
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    addColliderWireframe(mesh, geometry, false);

    const colliderDesc = RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2);
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z);
    const body = world.createRigidBody(bodyDesc);
    world.createCollider(colliderDesc, body);

    mesh.userData.physicsBody = body;
}

function createDominos() {
    const box_size = 2;
    const w = box_size * 0.15;
    const h = box_size * 1.5;
    const d = box_size * 1.0;
    const mass = 1;
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            const x1 = -8 * box_size + x * box_size * 1.0;
            const y1 = box_size;
            const z1 = -8 * box_size + y * box_size * 1.2;
            const color = getRgbColor(dataSet[y * 16 + x]);
            createDomino(x1, y1, z1, w, h, d, mass, color);
        }
    }
}

function createShapes() {
    const box_size = 2;
    const w = box_size / 2;
    const h = box_size / 2;
    const d = box_size / 2;
    const mass = 1;
    for (let y = 0; y < 16; y++) {
        const x1 = -8 * box_size - 0.5;
        const y1 = 8;
        const z1 = -8 * box_size + (15 - y) * box_size * 1.2;
        const color = getRgbColor("白");
        createShape(x1, y1, z1, w, h, d, mass, color);
    }
}

function animate() {
    controls.update();
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
}

function updatePhysics() {
    world.step();
    scene.traverse((mesh) => {
        if (mesh.userData.physicsBody) {
            const body = mesh.userData.physicsBody;
            const position = body.translation();
            const rotation = body.rotation();
            mesh.position.set(position.x, position.y, position.z);
            mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
        }
    });
}

init();
