import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// three var
let camera, scene, light, renderer, container, content;
let controls;

let meshs = [];
let debugMeshs = [];
let grounds = [];
let matSphere, matGround, matGroundTrans;
let matSpheres = [];
let buffgeoSphere, buffgeoBox;
const ToRad = Math.PI / 180;
const ToDeg = 180 / Math.PI;
const FPS = 240;

const dataSet = [
    {imageFile:"../../../../assets/textures/Basketball.jpg", scale:1.0}, // Basketball.jpg
    {imageFile:"../../../../assets/textures/BeachBall.jpg",  scale:0.9}, // BeachBall.jpg
    {imageFile:"../../../../assets/textures/Football.jpg",   scale:1.0}, // Football.jpg
    {imageFile:"../../../../assets/textures/Softball.jpg",   scale:0.3}, // Softball.jpg
    {imageFile:"../../../../assets/textures/TennisBall.jpg", scale:0.3}, // TennisBall.jpg
];
let textures = [];

//oimo var
let world = new OIMO.World();
world.setGravity(new OIMO.Vec3(0, -9.81, 0)); // assigning world.gravity has no effect
let bodys = [];

const SHOW_DEBUG_COLLIDERS = true;
let showWireframe = true;

function init() {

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

    initOimoPhysics();
}

function addStaticBox(size, position, rotation, spec) {
    let mesh;
    if (spec) mesh = new THREE.Mesh(buffgeoBox, matGroundTrans);
    else mesh = new THREE.Mesh(buffgeoBox, matGround);
    mesh.scale.set(size[0], size[1], size[2]);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.rotation.set(rotation[0] * ToRad, rotation[1] * ToRad, rotation[2] * ToRad);
    if (!grounds.length) content.add(mesh);
    else scene.add(mesh);
    grounds.push(mesh);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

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

function initOimoPhysics() {
    let max = 150;

    // Is all the physics setting for rigidbody
    let groundShapec = new OIMO.ShapeConfig();
    groundShapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(40/2, 0.4/2, 40/2));
    // Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a ball
    // friction 0.4 / restitution 0.8 and mass 1.
    groundShapec.friction = 0.4;
    groundShapec.restitution = 0.6;
    let groundBodyc = new OIMO.RigidBodyConfig();
    groundBodyc.type = OIMO.RigidBodyType.STATIC;
    groundBodyc.position = new OIMO.Vec3(0, -1.5, 0);
    let groundBody = new OIMO.RigidBody(groundBodyc);
    groundBody.addShape(new OIMO.Shape(groundShapec));
    world.addRigidBody(groundBody);

    addStaticBox([40, 0.4, 40], [0, -1.5, 0], [0, 0, 0]);

    let boxDataSet = [
        { size:[5, 5,  0.5], pos:[ 0, 1,-2.5], rot:[0,0,0] },
        { size:[5, 5,  0.5], pos:[ 0, 1, 2.5], rot:[0,0,0] },
        { size:[ 0.5, 5, 5], pos:[-2.5, 1, 0], rot:[0,0,0] },
        { size:[ 0.5, 5, 5], pos:[ 2.5, 1, 0], rot:[0,0,0] } 
    ];

    let surfaces = [];
    for (let i = 0; i < boxDataSet.length; i++) {
        let size = boxDataSet[i].size
        let pos = boxDataSet[i].pos;
        let rot = boxDataSet[i].rot;

        let surfaceShapec = new OIMO.ShapeConfig();
        surfaceShapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(size[0]/2, size[1]/2, size[2]/2));
        surfaceShapec.friction = 0.4;
        surfaceShapec.restitution = 0.6;
        let surfaceBodyc = new OIMO.RigidBodyConfig();
        surfaceBodyc.type = OIMO.RigidBodyType.STATIC;
        surfaceBodyc.position = new OIMO.Vec3(pos[0], pos[1], pos[2]);
        let surfaceBody = new OIMO.RigidBody(surfaceBodyc);
        surfaceBody.addShape(new OIMO.Shape(surfaceShapec));
        world.addRigidBody(surfaceBody);
        
        addStaticBox(size, pos, rot, true);
    }

    // now add object
    let i = max;

    while (i--) {
        let x = -2.5 + Math.random() * 5;
        let y = 5 + Math.random() * 10 + i * 0.02;
        let z = -2.5 + Math.random() * 5;

        let pos = Math.floor(Math.random() * dataSet.length);
        let scale = dataSet[pos].scale;
        let w = 1.5 * scale; // diameter

        let ballShapec = new OIMO.ShapeConfig();
        ballShapec.geometry = new OIMO.SphereGeometry(w/2);
        ballShapec.density = 1 / (4 / 3 * Math.PI * (w / 2) ** 3);
        ballShapec.friction = 0.4;
        ballShapec.restitution = 0.8;
        let ballBodyc = new OIMO.RigidBodyConfig();
        ballBodyc.type = OIMO.RigidBodyType.DYNAMIC;
        ballBodyc.position = new OIMO.Vec3(x, y, z);
        let ballBody = new OIMO.RigidBody(ballBodyc);
        ballBody.addShape(new OIMO.Shape(ballShapec));
        world.addRigidBody(ballBody);
        bodys[i] = ballBody;

        meshs[i] = new THREE.Mesh(buffgeoSphere, matSpheres[pos]);
        meshs[i].scale.set(w * 0.5, w * 0.5, w * 0.5);

        meshs[i].castShadow = true;
        meshs[i].receiveShadow = true;

        scene.add(meshs[i]);

        if (SHOW_DEBUG_COLLIDERS) {
            const dbg = new THREE.LineSegments(
                sphereOutlineGeometry(w / 2),
                new THREE.LineBasicMaterial({ color: 0xff8844 })
            );
            scene.add(dbg);
            debugMeshs[i] = dbg;
        }
    }

    setInterval( () => {
        updateOimoPhysics();
    }, 1000/60 );
}

function updateOimoPhysics() {

    world.step(1/60);
    let i = bodys.length;

    while (i--) {
        let body = bodys[i];
        let mesh = meshs[i];

        mesh.position.x = body.getPosition().x;
        mesh.position.y = body.getPosition().y;
        mesh.position.z = body.getPosition().z;
        mesh.quaternion.x = body.getOrientation().x;
        mesh.quaternion.y = body.getOrientation().y;
        mesh.quaternion.z = body.getOrientation().z;
        mesh.quaternion.w = body.getOrientation().w;

        if (SHOW_DEBUG_COLLIDERS && debugMeshs[i]) {
            debugMeshs[i].position.copy(mesh.position);
            debugMeshs[i].quaternion.copy(mesh.quaternion);
        }

        // reset position
        if (mesh.position.y < -10) {
            let x = -2.5 + Math.random() * 5;
            let y = 10 + Math.random() * 10;
            let z = -2.5 + Math.random() * 5;

            body.setAngularVelocity(new OIMO.Vec3(0, 0, 0));
            body.setLinearVelocity(new OIMO.Vec3(0, -9.80665, 0));
            body.setPosition(new OIMO.Vec3(x, y, z));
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
loop();
setWireframeVisible(showWireframe);
