import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const deltaT = 60;

let showWireframe = true;
let scene;
let controls;
let loader;
let texture;

let world;
let objs = [];
let numObjects = 0;
let debugGround, debugCube;

class Box {
    constructor(x, y, z, w, h, d, m) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.w = w;
        this.h = h;
        this.d = d;
        this.bulletObj = null;
        this.threeObj = null;
        this._trans = new Ammo.btTransform();
        this.initThreeObj();
        this.initBulletObj(m);
    }

    initThreeObj() {
        let w = this.w;
        let h = this.h;
        let d = this.d;
        let geometry = new THREE.BoxGeometry(w, h, d);
        let material = new THREE.MeshBasicMaterial({
            map: texture
        });
        let box = new THREE.Mesh(geometry, material);
        box.position.x = this.x;
        box.position.y = this.y;
        box.position.z = this.z;

        this.threeObj = box;
    }

    initBulletObj(m) {
        let startTransform = new Ammo.btTransform();
        startTransform.setIdentity();
        let origin = startTransform.getOrigin();
        origin.setX(this.x);
        origin.setY(this.y);
        origin.setZ(this.z);
        // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
        // this right-handed frame, the angle about x is negative.
        let quaternion = new Ammo.btQuaternion(-0.0868241, 0.0075961, 0.0868241, 0.9924039);
        startTransform.setRotation(quaternion);

        let w = this.w;
        let h = this.h;
        let d = this.d;
        let tmpVec = new Ammo.btVector3(w / 2, h / 2, d / 2);
        let shape = new Ammo.btBoxShape(tmpVec);
        let localInertia = new Ammo.btVector3(0, 0, 0);
        shape.calculateLocalInertia(m, localInertia);

        let motionState = new Ammo.btDefaultMotionState(startTransform);
        let rbInfo = new Ammo.btRigidBodyConstructionInfo(m, motionState, shape, localInertia);
        // Materials as in the reference. Bullet multiplies the two bodies' values.
        rbInfo.set_m_friction(0.2);
        rbInfo.set_m_restitution(0.5);
        let body = new Ammo.btRigidBody(rbInfo);

        Ammo.destroy(quaternion);
        Ammo.destroy(startTransform);
        Ammo.destroy(localInertia);
        Ammo.destroy(rbInfo);

        this.bulletObj = body;
    }

    move() {
        let quat = new THREE.Quaternion;
        let pos = [0, 0, 0];

        this.bulletObj.getMotionState().getWorldTransform(this._trans);
        let origin = this._trans.getOrigin();
        pos[0] = origin.x();
        pos[1] = origin.y();
        pos[2] = origin.z();
        let rotation = this._trans.getRotation();
        quat.x = rotation.x();
        quat.y = rotation.y();
        quat.z = rotation.z();
        quat.w = rotation.w();

        this.threeObj.position.x = pos[0];
        this.threeObj.position.y = pos[1];
        this.threeObj.position.z = pos[2];
        this.threeObj.quaternion.copy(quat);
    }
}

class Plane {
    constructor(x, y, z, s, m) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.s = s; // size (length of one side of cube)
        this.bulletObj = null;
        this.threeObj = null;
        this.initThreeObj();
        this.initBulletObj(m);
    }

    initThreeObj() {
        let s = this.s;
        let geometry = rotateTopFaceUV(new THREE.BoxGeometry(s, 0.1, s));
        let material = new THREE.MeshBasicMaterial({
            map: texture
        });
        let ground = new THREE.Mesh(geometry, material);
        ground.position.x = this.x;
        ground.position.y = this.y;
        ground.position.z = this.z;

        this.threeObj = ground;
    }

    initBulletObj(m) {
        let s = this.s;
        let tmpVec = new Ammo.btVector3(s / 2, 0.05, s / 2);
        let shape = new Ammo.btBoxShape(tmpVec);
        Ammo.destroy(tmpVec);
        let startTransform = new Ammo.btTransform();
        startTransform.setIdentity();
        tmpVec = new Ammo.btVector3(this.x, this.y, this.z);
        startTransform.setOrigin(tmpVec);
        Ammo.destroy(tmpVec);

        let localInertia = new Ammo.btVector3(0, 0, 0);
        let motionState = new Ammo.btDefaultMotionState(startTransform);
        let rbInfo = new Ammo.btRigidBodyConstructionInfo(m, motionState, shape, localInertia);
        rbInfo.set_m_friction(0.1);
        rbInfo.set_m_restitution(0.1);
        let body = new Ammo.btRigidBody(rbInfo);

        Ammo.destroy(startTransform);
        Ammo.destroy(localInertia);
        Ammo.destroy(rbInfo);

        this.bulletObj = body;
    }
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

function init() {
    let width = window.innerWidth;
    let height = window.innerHeight;

    let camera = new THREE.PerspectiveCamera(45.84, width / height, 0.1, 1000);
    camera.position.x = 0;
    camera.position.y = 2;
    camera.position.z = 20;

    scene = new THREE.Scene();

    world = initWorld();
    let ground = new Plane(0, -2, 0, 20, 0, 0xdddddd);
    scene.add(ground.threeObj);
    world.addRigidBody(ground.bulletObj);
    debugGround = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(20, 0.1, 20)),
        new THREE.LineBasicMaterial({ color: 0x44ee88 })
    );
    debugGround.position.y = -2;
    scene.add(debugGround);

    createBox();

    let renderer = new THREE.WebGLRenderer();
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0xffffff);
    renderer.setSize(width, height);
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

    rendering();

    function rendering() {
        controls.update();
        renderer.render(scene, camera);
        requestAnimationFrame(rendering);
    }
    
    function updatePhysics() {
        world.stepSimulation(1/deltaT); // TODO:set actual FPS

        for (let i = numObjects; i--;) {
            let obj = objs[i];
            obj.move();
        }
        if (objs[0] && debugCube) {
            debugCube.position.copy(objs[0].threeObj.position);
            debugCube.quaternion.copy(objs[0].threeObj.quaternion);
        }
    }

}

function createBox() {
    let z = 0;
    let x1 = 0;
    let y1 = 10;
    let z1 = 0;
    let w = 5;
    let h = 5;
    let d = 5;
    let box = new Box(x1, y1, z1, w, h, d, 1);
    scene.add(box.threeObj);
    world.addRigidBody(box.bulletObj);
    debugCube = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
        new THREE.LineBasicMaterial({ color: 0xff8844 })
    );
    debugCube.position.set(x1, y1, z1);
    scene.add(debugCube);
    objs.push(box);
    numObjects++;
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

window.addEventListener("load", function() {
    loader = new THREE.TextureLoader();
    texture = loader.load('../../../../assets/textures/frog.jpg');
    texture.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out

    Ammo().then(function(Ammo) {
        init();
        setWireframeVisible(showWireframe);
    });
}, false);
