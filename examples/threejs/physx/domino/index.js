import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import initPhysX from 'physx-js-webidl';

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

let PhysX;      // PhysX module instance (set in init)
let physics;    // PxPhysics

const SCALE = 1 / 10;
const deltaT = 60;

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
const dataSet = [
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

class Ball {
    constructor(x, y, z, r, texture, color) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.r = r;
        this.texture = texture;
        this.color = color;
        this.threeObj = null;
        this.physxObj = null;
        this.initThreeObj();
        this.initPhysxObj();
    }

    initThreeObj() {
        let geometry = new THREE.SphereGeometry(this.r, 10, 10);
        this.materialThree = new THREE.MeshLambertMaterial({
            color: Math.round(this.color),
            map: this.texture
        });
        let ball = new THREE.Mesh(geometry, this.materialThree);
        ball.position.x = this.x;
        ball.position.y = this.y;
        ball.position.z = this.z;

        this.threeObj = ball;
        addColliderWireframe(ball, geometry, false);
    }

    initPhysxObj() {
        // create a default material
        let material = physics.createMaterial(0.5, 0.5, 0.5);
        // create default simulation shape flags
        let shapeFlags = new PhysX.PxShapeFlags(
             PhysX.PxShapeFlagEnum.eSCENE_QUERY_SHAPE
           | PhysX.PxShapeFlagEnum.eSIMULATION_SHAPE);

        // create a few temporary objects used during setup
        let tmpPose = new PhysX.PxTransform(PhysX.PxIDENTITYEnum.PxIdentity);
        let tmpFilterData = new PhysX.PxFilterData(1, 1, 0, 0);

        // create a small dynamic box with size 5x5x5, which will fall on the ground
        let tmpVec = new PhysX.PxVec3(0, 0, 0);
        tmpVec.set_x(this.x);
        tmpVec.set_y(this.y);
        tmpVec.set_z(this.z);
        tmpPose.set_p(tmpVec);
        let sphereGeometry = new PhysX.PxSphereGeometry(this.r);   // PxBoxGeometry uses half-sizes
        let sphereShape = physics.createShape(sphereGeometry, material, true, shapeFlags);
        let sphere = physics.createRigidDynamic(tmpPose);
        sphereShape.setSimulationFilterData(tmpFilterData);
        sphere.attachShape(sphereShape);
        this.physxObj = sphere;

    }

    move() {
        this.threeObj.position.x = this.physxObj.getGlobalPose().get_p().get_x();
        this.threeObj.position.y = this.physxObj.getGlobalPose().get_p().get_y();
        this.threeObj.position.z = this.physxObj.getGlobalPose().get_p().get_z();

        this.threeObj.quaternion.x = this.physxObj.getGlobalPose().get_q().get_x();
        this.threeObj.quaternion.y = this.physxObj.getGlobalPose().get_q().get_y();
        this.threeObj.quaternion.z = this.physxObj.getGlobalPose().get_q().get_z();
        this.threeObj.quaternion.w = this.physxObj.getGlobalPose().get_q().get_w();
    }

}

class Box {
    constructor(x, y, z, w, h, d, texture, color) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.w = w;
        this.h = h;
        this.d = d;
        this.texture = texture;
        this.color = color;
        this.threeObj = null;
        this.physxObj = null;
        this.initThreeObj();
        this.initPhysxObj();
    }

    initThreeObj() {
        let w = this.w;
        let h = this.h;
        let d = this.d;
        let geometry = new THREE.BoxGeometry(w, h, d);
        this.materialThree = new THREE.MeshLambertMaterial({
            color: Math.round(this.color),
            map: this.texture
        });
        let box = new THREE.Mesh(geometry, this.materialThree);
        box.position.x = this.x;
        box.position.y = this.y;
        box.position.z = this.z;

        this.threeObj = box;
        addColliderWireframe(box, geometry, false);
    }

    initPhysxObj() {
        // create a default material
        let material = physics.createMaterial(0.5, 0.5, 0.5);
        // create default simulation shape flags
        let shapeFlags = new PhysX.PxShapeFlags(
             PhysX.PxShapeFlagEnum.eSCENE_QUERY_SHAPE
           | PhysX.PxShapeFlagEnum.eSIMULATION_SHAPE);

        // create a few temporary objects used during setup
        let tmpPose = new PhysX.PxTransform(PhysX.PxIDENTITYEnum.PxIdentity);
        let tmpFilterData = new PhysX.PxFilterData(1, 1, 0, 0);

        // create a small dynamic box with size 5x5x5, which will fall on the ground
        let tmpVec = new PhysX.PxVec3(0, 0, 0);
        tmpVec.set_x(this.x);
        tmpVec.set_y(this.y);
        tmpVec.set_z(this.z);
        tmpPose.set_p(tmpVec);
        let boxGeometry = new PhysX.PxBoxGeometry(this.w / 2, this.h / 2, this.d / 2);   // PxBoxGeometry uses half-sizes
        let boxShape = physics.createShape(boxGeometry, material, true, shapeFlags);
        let box = physics.createRigidDynamic(tmpPose);
        boxShape.setSimulationFilterData(tmpFilterData);
        box.attachShape(boxShape);
        this.physxObj = box;

    }

    move() {
        this.threeObj.position.x = this.physxObj.getGlobalPose().get_p().get_x();
        this.threeObj.position.y = this.physxObj.getGlobalPose().get_p().get_y();
        this.threeObj.position.z = this.physxObj.getGlobalPose().get_p().get_z();

        this.threeObj.quaternion.x = this.physxObj.getGlobalPose().get_q().get_x();
        this.threeObj.quaternion.y = this.physxObj.getGlobalPose().get_q().get_y();
        this.threeObj.quaternion.z = this.physxObj.getGlobalPose().get_q().get_z();
        this.threeObj.quaternion.w = this.physxObj.getGlobalPose().get_q().get_w();
    }

}

class Ground {
    constructor(x, y, z, w, h, d, texture, color) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.w = w;
        this.h = h;
        this.d = d;
        this.texture = texture;
        this.color = color;
        this.threeObj = null;
        this.physxObj = null;
        this.materialThree = null;
        this.initThreeObj();
        this.initPhysxObj();
    }

    initThreeObj() {
        let geometry = new THREE.BoxGeometry(this.w, this.h, this.d);
        this.materialThree = new THREE.MeshLambertMaterial({
            color: this.color,
            map: this.texture
        });
        let ground = new THREE.Mesh(geometry, this.materialThree);
        ground.position.x = this.x;
        ground.position.y = this.y;
        ground.position.z = this.z;

        this.threeObj = ground;
        addColliderWireframe(ground, geometry, true);
    }

    initPhysxObj() {
        // create a default material
        let material = physics.createMaterial(0.5, 0.5, 0.5);
        // create default simulation shape flags
        let shapeFlags = new PhysX.PxShapeFlags(
             PhysX.PxShapeFlagEnum.eSCENE_QUERY_SHAPE
           | PhysX.PxShapeFlagEnum.eSIMULATION_SHAPE);

        // create a few temporary objects used during setup
        let tmpPose = new PhysX.PxTransform(PhysX.PxIDENTITYEnum.PxIdentity);
        let tmpFilterData = new PhysX.PxFilterData(1, 1, 0, 0);

        // create a small dynamic box with size 5x5x5, which will fall on the ground
        let tmpVec = new PhysX.PxVec3(0, 0, 0);
        tmpVec.set_x(this.x);
        tmpVec.set_y(this.y);
        tmpVec.set_z(this.z);
        tmpPose.set_p(tmpVec);

        // create a large static box with size 20x1x20 as ground
        let groundGeometry = new PhysX.PxBoxGeometry(this.w / 2, this.h / 2, this.d / 2);   // PxBoxGeometry uses half-sizes
        let groundShape = physics.createShape(groundGeometry, material, true, shapeFlags);
        let ground = physics.createRigidStatic(tmpPose);
        groundShape.setSimulationFilterData(tmpFilterData);
        ground.attachShape(groundShape);
        this.physxObj = ground;
    }
}

function init(module) {
    PhysX = module;
    console.log('PhysX loaded');

    let version = PhysX.PHYSICS_VERSION;
    let allocator = new PhysX.PxDefaultAllocator();
    let errorCb = new PhysX.PxDefaultErrorCallback();
    let foundation = PhysX.CreateFoundation(version, allocator, errorCb);
    console.log('Created PxFoundation');

    let tolerances = new PhysX.PxTolerancesScale();
    physics = PhysX.CreatePhysics(version, foundation, tolerances);
    console.log('Created PxPhysics');
    
    // create scene
    let tmpVec = new PhysX.PxVec3(0, -9.81, 0);
    let sceneDesc = new PhysX.PxSceneDesc(tolerances);
    sceneDesc.set_gravity(tmpVec);
    sceneDesc.set_cpuDispatcher(PhysX.DefaultCpuDispatcherCreate(0));
    sceneDesc.set_filterShader(PhysX.DefaultFilterShader());
    let scenePhysx = physics.createScene(sceneDesc);
    console.log('Created scene');
    
    // create three.js scene
    const camera = new THREE.PerspectiveCamera( 45.84, window.innerWidth / window.innerHeight, 0.1, 300 );
    // Reference view (eye 10 up / 30 back from a target just off the layout centre), in this cell's units.
    camera.position.set(0.33, 7.77, 19.05);

    const sceneThree = new THREE.Scene();
    
    let directionalLight = new THREE.DirectionalLight(0xffffff, 3);
    directionalLight.position.z = 3;
    sceneThree.add(directionalLight);

    const loader = new THREE.TextureLoader();
    const texture_grass = loader.load('../../../../assets/textures/grass.jpg');
    texture_grass.wrapS   = texture_grass.wrapT = THREE.RepeatWrapping;
    texture_grass.repeat.set( 5, 5 );  

    const texture_football = loader.load('../../../../assets/textures/football.png');

    let ground = new Ground(0, -2 * SCALE, 0, 300 * SCALE, 1, 300 * SCALE, texture_grass, 0xdddddd);
    sceneThree.add(ground.threeObj);
    scenePhysx.addActor(ground.physxObj);
    
    let objs = [];

    createDominos();
    createShapes();

    const renderer = new THREE.WebGLRenderer( { antialias: true } );
    renderer.setSize( window.innerWidth, window.innerHeight );
    renderer.setClearColor(0x33334b);
    renderer.setAnimationLoop( animation );
    document.body.appendChild( renderer.domElement );
    const controls = new OrbitControls( camera, renderer.domElement );
    controls.target.set(0.33, 1.44, 0.05);
    controls.update();

    function createDominos() {
        let BOX_SIZE = 10;
        for ( let y = 0; y < 16; y++ ) {
            for ( let x = 0; x < 16; x++ ) {
                let x1 = (-6 + x) * BOX_SIZE * SCALE * 0.95;
                let y1 = BOX_SIZE * SCALE * 1;
                let z1 = (-8 + y) * BOX_SIZE * SCALE * 1.2;
                let color = getRgbColor( dataSet[y * 16 + x] );
                let box = new Box(x1, y1, z1, 0.2 * BOX_SIZE * SCALE, 1.2 * BOX_SIZE * SCALE, 1 * BOX_SIZE * SCALE, null, color);
                sceneThree.add(box.threeObj);
                scenePhysx.addActor(box.physxObj);
                objs.push(box);
            }
        }
    }

    function createShapes() {
        let BALL_SIZE = 5;
        let BOX_SIZE = 10;
        for ( let y = 0; y < 16; y++ ) {
            let x1 = -6 * BOX_SIZE * SCALE;
            let y1 = 10 * BOX_SIZE * SCALE;
            let z1 = (-8 + (15 - y)) * BOX_SIZE * SCALE * 1.2;
            let color = getRgbColor("白");
            let ball = new Ball(x1, y1, z1, BALL_SIZE * SCALE, texture_football, color);
            sceneThree.add(ball.threeObj);
            scenePhysx.addActor(ball.physxObj);
            objs.push(ball);
        }
    }


    function animation( time ) {

        scenePhysx.simulate(1.0/60.0);
        scenePhysx.fetchResults(true);

        for (let i = objs.length; i--;) {
            let obj = objs[i];
            obj.move();
        }
        
        renderer.render( sceneThree, camera );
    }

}


window.addEventListener("load", function() {
    initPhysX().then(function(module) {
        init(module);
    });
}, false);

