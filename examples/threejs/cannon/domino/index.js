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

let TIME_STEP = 1 / 60;
let world, camera, scene, renderer;
let controls;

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

// Friction 1 / restitution 1 for the ground and Babylon's default friction 0.2 / restitution 0.2
// for a piece.
let groundMaterial, pieceMaterial;

function init() {
    // initialize cannon.js's world
    world = new CANNON.World();
    world.gravity.set(0, -9.81, 0);
    world.broadphase = new CANNON.NaiveBroadphase();
    world.solver.iterations = 10;
    world.defaultContactMaterial.frictionEquationStiffness = 100; // See: https://github.com/pmndrs/cannon-es/issues/94#issuecomment-890584298
    groundMaterial = new CANNON.Material({ friction: 1, restitution: 1 });
    pieceMaterial = new CANNON.Material({ friction: 0.2, restitution: 0.2 });

    // initialize three.js's scene, camera and renderer
    renderer = new THREE.WebGLRenderer();
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x33334b);
    document.body.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    // Reference view: eye (0, 10, 30) looking at the origin.
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 300);
    camera.position.set(0, 10, 30);
    camera.lookAt(new THREE.Vector3(0, 0, 0));

    initLights();
    initGround();

    createDominos();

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

// initialize lights
function initLights() {
    // Lights as in the reference: a hemispheric light from above (black ground colour) and a
    // directional light travelling down and away from the camera ((0, -1, 0.5) in Babylon's
    // left-handed frame). three.js lights are physical, so intensity PI matches Babylon's 1.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x000000, Math.PI));
    const dirLight = new THREE.DirectionalLight(0xffffff, Math.PI);
    dirLight.position.set(0, 1, 0.5);
    scene.add(dirLight);
}

// ground
function initGround() {
    let groundBody = new CANNON.Body({ mass: 0, material: groundMaterial });
    groundBody.addShape(new CANNON.Box(new CANNON.Vec3(GROUND_SIZE[0] / 2, GROUND_SIZE[1] / 2, GROUND_SIZE[2] / 2)));
    groundBody.position.set(0, GROUND_Y, 0);
    world.add(groundBody);

    // initialize Object3D
    const grassTex = new THREE.TextureLoader().load('../../../../assets/textures/grass.jpg');
    grassTex.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out
    grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(2, 2); // 2 x 2 tiles on each face, as in the reference
    let geometry = new THREE.BoxGeometry(GROUND_SIZE[0], GROUND_SIZE[1], GROUND_SIZE[2]);
    // Unlit: the reference ground shows the grass picture as it is.
    let mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: grassTex }));
    mesh.position.y = GROUND_Y;
    scene.add(mesh);
    addColliderWireframe(mesh, geometry, true);
}

const footballTex = new THREE.TextureLoader().load('../../../../assets/textures/football.png');
footballTex.colorSpace = THREE.SRGBColorSpace;

// Football pusher, as in the reference. Every piece has mass 1.
function createBall(x, y, z, radius) {
    let body = new CANNON.Body({ mass: 1, material: pieceMaterial });
    body.addShape(new CANNON.Sphere(radius));
    body.position.set(x, y, z);
    world.add(body);

    // initialize Object3D
    let geometry = new THREE.SphereGeometry(radius, 16, 16);
    // Unlit: the reference ball's material is emissive white, so it shows the picture as it is.
    let mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: footballTex }));
    mesh.rigidBody = body;
    scene.add(mesh);
    addColliderWireframe(mesh, geometry, false);
}

function createDomino(x, y, z, w, h, d, color) {
    // initialize rigid body
    let body = new CANNON.Body({ mass: 1, material: pieceMaterial });
    body.addShape(new CANNON.Box(new CANNON.Vec3(w/2, h/2, d/2)));
    body.position.set(x, y, z);
    world.add(body);

    // initialize Object3D
    let geometry = new THREE.BoxGeometry(w, h, d);
    let material = new THREE.MeshLambertMaterial({
        color: Math.round(color)
    });
    let mesh = new THREE.Mesh(geometry, material);
    mesh.rigidBody = body;
    scene.add(mesh);
    addColliderWireframe(mesh, geometry, false);
}

function createDominos() {
    for ( let row = 0; row < 16; row++ ) {
        let z1 = -12 + row * 1.8;
        for ( let col = 0; col < 16; col++ ) {
            let x1 = -10 + col * 1.5;
            let y1 = GROUND_TOP + DOMINO_H / 2;
            let color = getRgbColor( dataSet[row * 16 + col] );
            createDomino(x1, y1, z1, DOMINO_W, DOMINO_H, DOMINO_D, color);
        }
        createBall(-10.5, 1.0 + Math.random() * 0.1, z1, BALL_RADIUS);
    }
}

function animate() {
    controls.update();

	// render graphical object
    renderer.render(scene, camera);

    // request next frame
    requestAnimationFrame(animate);
}

function updatePhysics() {
    // step physical simulation
    world.step(TIME_STEP);

    // position graphical object on physical object recursively
    (function updateObject3D(mesh) {
        if (mesh.rigidBody) {
            mesh.position.x = mesh.rigidBody.position.x;
            mesh.position.y = mesh.rigidBody.position.y;
            mesh.position.z = mesh.rigidBody.position.z;
            mesh.quaternion.x = mesh.rigidBody.quaternion.x;
            mesh.quaternion.y = mesh.rigidBody.quaternion.y;
            mesh.quaternion.z = mesh.rigidBody.quaternion.z;
            mesh.quaternion.w = mesh.rigidBody.quaternion.w;
        }
        if (mesh.children) {
            mesh.children.map(updateObject3D);
        }
    })(scene);
}

init();
animate();
