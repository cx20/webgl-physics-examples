import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';

// three.js 用変数
let camera, scene, light, renderer, container, content;
let controls;
let meshs = [];
let debugMeshs = [];
let grounds = [];
let matSphere, matGround, matGroundTrans;
let matSpheres = [];
let buffgeoSphere, buffgeoBox;
const ToRad = Math.PI / 180;
const TIME_STEP = 1 / 30;

const dataSet = [
    {imageFile:"../../../../assets/textures/Basketball.jpg", scale:1.0}, // Basketball.jpg
    {imageFile:"../../../../assets/textures/BeachBall.jpg",  scale:0.9}, // BeachBall.jpg
    {imageFile:"../../../../assets/textures/Football.jpg",   scale:1.0}, // Football.jpg
    {imageFile:"../../../../assets/textures/Softball.jpg",   scale:0.3}, // Softball.jpg
    {imageFile:"../../../../assets/textures/TennisBall.jpg", scale:0.3}, // TennisBall.jpg
];
let textures = [];
let world;
let bodys = [];

const SHOW_DEBUG_COLLIDERS = true;
let showWireframe = true;

async function init() {
    await RAPIER.init();
    
    // Three.js の初期設定
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.01, 300);
    camera.position.set(0, 2, 30);

    scene = new THREE.Scene();

    content = new THREE.Object3D();
    scene.add(content);

    // Lights as in the reference: two directional lights and no ambient term, a weak one pointing
    // down ((0.2, -1, 0.2), intensity 0.2, which casts the shadows) and the main one travelling
    // down and away from the camera ((-0.5, -0.5, 0.5) in Babylon's left-handed frame, z mirrored
    // here). three.js shades in linear space, so no one factor matches Babylon's gamma-space
    // lighting everywhere: 2 x Babylon's intensities gives the reference's ground (0.77 x the grass).
    light = new THREE.DirectionalLight(0xffffff, 0.2 * 2);
    light.position.set(-0.2, 1, 0.2).multiplyScalar(20);
    light.target.position.set(0, 0, 0);
    light.castShadow = true;
    light.shadow.camera = new THREE.OrthographicCamera(-30, 30, 30, -30, 0.1, 1000);
    scene.add(light);
    const mainLight = new THREE.DirectionalLight(0xffffff, 2);
    mainLight.position.set(0.5, 0.5, 0.5);
    scene.add(mainLight);

    buffgeoSphere = new THREE.SphereGeometry(1, 20, 10);
    buffgeoBox = new THREE.BoxGeometry(1, 1, 1);

    let loader = new THREE.TextureLoader();

    for (let i = 0; i < dataSet.length; i++) {
        let imageFile = dataSet[i].imageFile;
        textures[i] = loader.load(imageFile);
        textures[i].colorSpace = THREE.SRGBColorSpace; // the images are sRGB; without this they are drawn washed out
        matSpheres[i] = new THREE.MeshLambertMaterial({
            map: textures[i],
            name: 'sph' + i
        });
    }
    const grassTexture = new THREE.TextureLoader().load('../../../../assets/textures/grass.jpg');
    grassTexture.colorSpace = THREE.SRGBColorSpace;
    grassTexture.wrapS = grassTexture.wrapT = THREE.RepeatWrapping;
    grassTexture.repeat.set(2, 2);
    matGround = new THREE.MeshLambertMaterial({
        map: grassTexture
    });
    // The reference boards: white, lit, emissive 0.5 and half transparent.
    matGroundTrans = new THREE.MeshLambertMaterial({
        color: 0xffffff,
        emissive: 0x808080,
        transparent: true,
        opacity: 0.5
    });

    renderer = new THREE.WebGLRenderer();
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x33334b);
    renderer.shadowMap.enabled = true;

    container = document.getElementById("container");
    container.appendChild(renderer.domElement);

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    controls = new OrbitControls( camera, renderer.domElement );

    // Rapier の物理ワールド初期化
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    initRapierPhysics();

    setInterval( () => {
        updatePhysics();
    }, 1000 / 60);

    setWireframeVisible(showWireframe);
    loop();
}

function addStaticBox(size, position, rotation, spec) {
    const mesh = new THREE.Mesh(buffgeoBox, spec ? matGroundTrans : matGround);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.rotation.set(rotation[0] * ToRad, rotation[1] * ToRad, rotation[2] * ToRad);
    grounds.push(mesh);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    if (SHOW_DEBUG_COLLIDERS) {
        const dbg = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], size[1], size[2])),
            new THREE.LineBasicMaterial({ color: 0x44ee88 })
        );
        dbg.position.set(position[0], position[1], position[2]);
        dbg.rotation.set(rotation[0] * ToRad, rotation[1] * ToRad, rotation[2] * ToRad);
        scene.add(dbg);
    }
}

// Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a ball
// friction 0.4 / restitution 0.8 and mass 1, combined like Babylon's HavokPlugin (friction Min,
// restitution Max).
function withMaterial(colliderDesc, friction, restitution) {
    return colliderDesc
        .setFriction(friction)
        .setRestitution(restitution)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
}

function initRapierPhysics() {
    let groundColliderDesc = withMaterial(RAPIER.ColliderDesc.cuboid(20, 0.2, 20), 0.4, 0.6);
    let groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1.5, 0);
    let groundBody = world.createRigidBody(groundBodyDesc);
    world.createCollider(groundColliderDesc, groundBody);

    addStaticBox([40, 0.4, 40], [0, -1.5, 0], [0, 0, 0]);

    let boxDataSet = [
        { size: [5, 5,  0.5], pos: [ 0, 1, -2.5], rot: [0, 0, 0] },
        { size: [5, 5,  0.5], pos: [ 0, 1,  2.5], rot: [0, 0, 0] },
        { size: [ 0.5, 5, 5], pos: [-2.5, 1,  0], rot: [0, 0, 0] },
        { size: [ 0.5, 5, 5], pos: [ 2.5, 1,  0], rot: [0, 0, 0] }
    ];

    for (let i = 0; i < boxDataSet.length; i++) {
        const { size, pos, rot } = boxDataSet[i];
        const colliderDesc = withMaterial(RAPIER.ColliderDesc.cuboid(size[0] / 2, size[1] / 2, size[2] / 2), 0.4, 0.6);
        const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(pos[0], pos[1], pos[2]);
        const body = world.createRigidBody(bodyDesc);
        world.createCollider(colliderDesc, body);

        addStaticBox(size, pos, rot, true);
    }

    // ボールの初期化
    for (let i = 0; i < 150; i++) {
        const x = -2.5 + Math.random() * 5;
        const y = 5 + Math.random() * 10 + i * 0.02;
        const z = -2.5 + Math.random() * 5;
        const w = 1.5; // diameter of a scale-1 ball

        const pos = Math.floor(Math.random() * dataSet.length);
        const scale = dataSet[pos].scale;
        const radius = w * scale * 0.5;

        const colliderDesc = withMaterial(RAPIER.ColliderDesc.ball(radius), 0.4, 0.8)
            .setDensity(1 / (4 / 3 * Math.PI * radius * radius * radius));
        const bodyDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z);
        const body = world.createRigidBody(bodyDesc);
        world.createCollider(colliderDesc, body);
        bodys[i] = body;

        const mesh = new THREE.Mesh(buffgeoSphere, matSpheres[pos]);
        mesh.scale.set(radius, radius, radius);
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        scene.add(mesh);
        meshs[i] = mesh;

        if (SHOW_DEBUG_COLLIDERS) {
            const dbg = new THREE.LineSegments(
                sphereOutlineGeometry(radius),
                new THREE.LineBasicMaterial({ color: 0xff8844 })
            );
            scene.add(dbg);
            debugMeshs[i] = dbg;
        }
    }
}

function updatePhysics() {
    world.step();

    for (let i = 0; i < bodys.length; i++) {
        const body = bodys[i];
        const mesh = meshs[i];

        const position = body.translation();
        const rotation = body.rotation();

        mesh.position.set(position.x, position.y, position.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);

        if (SHOW_DEBUG_COLLIDERS && debugMeshs[i]) {
            debugMeshs[i].position.copy(mesh.position);
            debugMeshs[i].quaternion.copy(mesh.quaternion);
        }

        // 床を超えて落ちたオブジェクトの位置をリセット
        if (mesh.position.y < -10) {
            const x = -2.5 + Math.random() * 5;
            const y = 10 + Math.random() * 10;
            const z = -2.5 + Math.random() * 5;
            body.setTranslation({ x, y, z }, true);

            // 速度と回転速度をリセット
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
    scene.traverse((object) => {
        if (object.isLineSegments) {
            object.visible = visible;
        }
    });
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

init();
