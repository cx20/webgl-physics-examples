import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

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

// The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
// y = -2, 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, 1.5 apart along x and 1.8 apart
// along z, and a football (diameter 1.5) at the left end of every row. The picture's top row is the
// one furthest from the camera. Every piece has mass 1.
const GROUND_SIZE = [40, 0.4, 40];
const GROUND_Y = -2;
const GROUND_TOP = GROUND_Y + GROUND_SIZE[1] / 2;
const DOMINO_W = 0.2;
const DOMINO_H = 1.8;
const DOMINO_D = 1.5;
const BALL_RADIUS = 0.75;
const TIME_STEP = 1 / 60;

let scene;
let camera;
let controls;
let grassTex;
let footballTex;

let world;
const pieces = []; // { body, mesh }
let transform;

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

function getRgbColor( c )
{
    let colorHash = {
        "無":0xDCAA6B,    // 段ボール色
        "白":0xffffff,
        "肌":0xffcccc,
        "茶":0x800000,
        "赤":0xff0000,
        "黄":0xffff00,
        "緑":0x00ff00,
        "水":0x00ffff,
        "青":0x0000ff,
        "紫":0x800080
    };
    return colorHash[ c ];
}

// A rigid body with Babylon's default friction 0.2 / restitution 0.2 (the ground: 1 / 1). Bullet
// multiplies the two materials of a contact. A dynamic body has mass 1 and never sleeps.
function createBody(shape, mass, position, friction, restitution) {
    const startTransform = new Ammo.btTransform();
    startTransform.setIdentity();
    const origin = new Ammo.btVector3(position[0], position[1], position[2]);
    startTransform.setOrigin(origin);
    const localInertia = new Ammo.btVector3(0, 0, 0);
    if (mass > 0) shape.calculateLocalInertia(mass, localInertia);
    const motionState = new Ammo.btDefaultMotionState(startTransform);
    const rbInfo = new Ammo.btRigidBodyConstructionInfo(mass, motionState, shape, localInertia);
    rbInfo.set_m_friction(friction);
    rbInfo.set_m_restitution(restitution);
    const body = new Ammo.btRigidBody(rbInfo);
    if (mass > 0) body.setActivationState(4); // DISABLE_DEACTIVATION
    Ammo.destroy(origin);
    Ammo.destroy(startTransform);
    Ammo.destroy(localInertia);
    Ammo.destroy(rbInfo);
    world.addRigidBody(body);
    return body;
}

function addPiece(shape, position, mesh) {
    const body = createBody(shape, 1, position, 0.2, 0.2);
    mesh.position.set(position[0], position[1], position[2]);
    scene.add(mesh);
    addColliderWireframe(mesh, mesh.geometry, false);
    pieces.push({ body, mesh });
}

function initWorld() {
    let gravity = new Ammo.btVector3(0, -9.81, 0);

    let collisionConfiguration = new Ammo.btDefaultCollisionConfiguration();
    let dispatcher = new Ammo.btCollisionDispatcher(collisionConfiguration);
    let overlappingPairCache = new Ammo.btDbvtBroadphase();
    let solver = new Ammo.btSequentialImpulseConstraintSolver();
    let world = new Ammo.btDiscreteDynamicsWorld(
        dispatcher, overlappingPairCache, solver, collisionConfiguration);
    world.setGravity(gravity);

    return world;
}

function initGround() {
    const halfExtents = new Ammo.btVector3(GROUND_SIZE[0] / 2, GROUND_SIZE[1] / 2, GROUND_SIZE[2] / 2);
    createBody(new Ammo.btBoxShape(halfExtents), 0, [0, GROUND_Y, 0], 1, 1);
    Ammo.destroy(halfExtents);

    const geometry = new THREE.BoxGeometry(GROUND_SIZE[0], GROUND_SIZE[1], GROUND_SIZE[2]);
    // Unlit: the reference ground shows the grass picture as it is.
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: grassTex }));
    mesh.position.y = GROUND_Y;
    scene.add(mesh);
    addColliderWireframe(mesh, geometry, true);
}

function createDominos() {
    const halfExtents = new Ammo.btVector3(DOMINO_W / 2, DOMINO_H / 2, DOMINO_D / 2);
    const dominoShape = new Ammo.btBoxShape(halfExtents);
    Ammo.destroy(halfExtents);
    const ballShape = new Ammo.btSphereShape(BALL_RADIUS);
    for ( let row = 0; row < 16; row++ ) {
        const z1 = -12 + row * 1.8;
        for ( let col = 0; col < 16; col++ ) {
            const color = getRgbColor( dataSet[row * 16 + col] );
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(DOMINO_W, DOMINO_H, DOMINO_D),
                new THREE.MeshLambertMaterial({ color: Math.round(color) })
            );
            addPiece(dominoShape, [-10 + col * 1.5, GROUND_TOP + DOMINO_H / 2, z1], mesh);
        }
        // A football at the left end of the row.
        // Unlit: the reference ball's material is emissive white, so it shows the picture as it is.
        const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 16, 16), new THREE.MeshBasicMaterial({ map: footballTex }));
        addPiece(ballShape, [-10.5, 1.0 + Math.random() * 0.1, z1], ball);
    }
}

function updatePhysics() {
    world.stepSimulation(TIME_STEP, 0);
    for (const { body, mesh } of pieces) {
        body.getMotionState().getWorldTransform(transform);
        const origin = transform.getOrigin();
        const rotation = transform.getRotation();
        mesh.position.set(origin.x(), origin.y(), origin.z());
        mesh.quaternion.set(rotation.x(), rotation.y(), rotation.z(), rotation.w());
    }
}

function init() {
    scene = new THREE.Scene();
    // Reference view: eye (0, 10, 30) looking at the origin.
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 300);
    camera.position.set(0, 10, 30);
    camera.lookAt(new THREE.Vector3(0, 0, 0));

    // Lights as in the reference: a hemispheric light from above (black ground colour) and a
    // directional light travelling down and away from the camera ((0, -1, 0.5) in Babylon's
    // left-handed frame). three.js lights are physical, so intensity PI matches Babylon's 1.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x000000, Math.PI));
    const dirLight = new THREE.DirectionalLight(0xffffff, Math.PI);
    dirLight.position.set(0, 1, 0.5);
    scene.add(dirLight);

    world = initWorld();
    transform = new Ammo.btTransform();
    initGround();
    createDominos();

    let renderer = new THREE.WebGLRenderer();
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x33334b);
    document.body.appendChild(renderer.domElement);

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

    function rendering() {
        controls.update();
        renderer.render(scene, camera);
        requestAnimationFrame(rendering);
    }

    rendering();
}

window.addEventListener("load", function () {
    grassTex = new THREE.TextureLoader().load('../../../../assets/textures/grass.jpg');
    grassTex.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out
    grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(2, 2); // 2 x 2 tiles on each face, as in the reference
    footballTex = new THREE.TextureLoader().load('../../../../assets/textures/football.png');
    footballTex.colorSpace = THREE.SRGBColorSpace;

    Ammo().then(function(Ammo) {
        init();
    });
}, false);
