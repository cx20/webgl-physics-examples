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

// three var
let camera, scene, light, renderer, container, content;
let controls;

let meshs = [];
let grounds = [];
let matCylinder, matGround, matGroundTrans;
let matCylinders = [];
let buffgeoCylinder, buffgeoBox;
const ToRad = Math.PI / 180;
const ToDeg = 180 / Math.PI;
const dataSet = [
    {imageFile:"../../../../assets/textures/carrot.jpg", scale:1.0}, // carrot.jpg
];
let textures = [];
const SCALE = 1;

//oimo var
let world = new OIMO.World();
world.setGravity(new OIMO.Vec3(0, -9.81, 0)); // assigning world.gravity has no effect
let bodys = [];

function init() {

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 1000);
    camera.position.set(18, 20, 30);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x3d4047);

    content = new THREE.Object3D();
    scene.add(content);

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

    buffgeoCylinder = new THREE.CylinderGeometry(0.1,1,4,20);
    buffgeoBox = new THREE.BoxGeometry(1, 1, 1);

    let loader = new THREE.TextureLoader();

    for (let i = 0; i < dataSet.length; i++) {
        let imageFile = dataSet[i].imageFile;
        textures[i] = loader.load(imageFile);
        textures[i].colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it looks washed out
        matCylinders[i] = new THREE.MeshLambertMaterial({
            map: textures[i],
            name: 'sph' + i
        });
    }
    // Under these lights the slab's top shows the reference's grey-blue (about 106, 112, 124).
    matGround = new THREE.MeshLambertMaterial({
        color: 0x666a77,
        transparent: false
    });
    matGroundTrans = new THREE.MeshLambertMaterial({
        color: 0x4a4d55,
        transparent: true,
        opacity: 0.6
    });

    renderer = new THREE.WebGLRenderer();
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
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
    addColliderWireframe(mesh, buffgeoBox, true);
    mesh.receiveShadow = true;
}

function initOimoPhysics() {
    let max = 200;

    // Is all the physics setting for rigidbody
    var groundShapec = new OIMO.ShapeConfig();
    groundShapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(40/2, 4/2, 40/2));
    groundShapec.friction  = 0.6;
    groundShapec.restitution  = 0.2;
    var groundBodyc = new OIMO.RigidBodyConfig();
    groundBodyc.type = OIMO.RigidBodyType.STATIC;
    groundBodyc.position = new OIMO.Vec3(0, -2, 0);
    var groundBody = new OIMO.RigidBody(groundBodyc);
    groundBody.addShape(new OIMO.Shape(groundShapec));
    world.addRigidBody(groundBody);

    addStaticBox([40, 4, 40], [0, -2, 0], [0, 0, 0]);

    let boxDataSet = [
        { size:[10, 10,  1], pos:[ 0, 5,-5], rot:[0,0,0] },
        { size:[10, 10,  1], pos:[ 0, 5, 5], rot:[0,0,0] },
        { size:[ 1, 10, 10], pos:[-5, 5, 0], rot:[0,0,0] },
        { size:[ 1, 10, 10], pos:[ 5, 5, 0], rot:[0,0,0] } 
    ];

    let surfaces = [];
    for (let i = 0; i < boxDataSet.length; i++) {
        let size = boxDataSet[i].size
        let pos = boxDataSet[i].pos;
        let rot = boxDataSet[i].rot;

        var surfaceShapec = new OIMO.ShapeConfig();
        surfaceShapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(size[0]/2, size[1]/2, size[2]/2));
        var surfaceBodyc = new OIMO.RigidBodyConfig();
        surfaceBodyc.type = OIMO.RigidBodyType.STATIC;
        surfaceBodyc.position = new OIMO.Vec3(pos[0], pos[1], pos[2]);
        var surfaceBody = new OIMO.RigidBody(surfaceBodyc);
        surfaceBody.addShape(new OIMO.Shape(surfaceShapec));
        world.addRigidBody(surfaceBody);
        
        addStaticBox(size, pos, rot, true);
    }

    // now add object
    let i = max;

    while (i--) {
        let x = -3.5 + Math.random() * 7;
        let y = 20 + Math.random() * 10;
        let z = -3.5 + Math.random() * 7;
        let w = 2 + Math.random() * 1;
        let h = 1 + Math.random() * 1;
        let d = 1 + Math.random() * 1;

        let pos = Math.floor(Math.random() * dataSet.length);
        let scale = dataSet[pos].scale;
        w *= scale;

        var carrotShapec = new OIMO.ShapeConfig();
        carrotShapec.geometry = new OIMO.ConeGeometry(1,2);
        carrotShapec.friction  = 0.6;
        carrotShapec.restitution  = 0.2;
        var carrotBodyc = new OIMO.RigidBodyConfig();
        carrotBodyc.type = OIMO.RigidBodyType.DYNAMIC;
        carrotBodyc.position = new OIMO.Vec3(x, y, z);
        var carrotBody = new OIMO.RigidBody(carrotBodyc);
        carrotBody.addShape(new OIMO.Shape(carrotShapec));
        world.addRigidBody(carrotBody);
        bodys[i] = carrotBody;

        meshs[i] = new THREE.Mesh(buffgeoCylinder, matCylinders[pos]);
        //meshs[i].scale.set(w * 0.5, w * 0.5, w * 0.5);

        meshs[i].castShadow = true;
        meshs[i].receiveShadow = true;

        scene.add(meshs[i]);
        addColliderWireframe(meshs[i], new THREE.ConeGeometry(1, 4, 8), false);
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
        
        // reset position
        if (mesh.position.y < -10) {
            let x = -3.5 + Math.random() * 7;
            let y = 20 + Math.random() * 10;
            let z = -3.5 + Math.random() * 7;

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

init();
loop();