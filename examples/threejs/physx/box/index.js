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
            color: Math.round(this.color)
        });
        let box = new THREE.Mesh(geometry, this.materialThree);
        box.position.x = this.x;
        box.position.y = this.y;
        box.position.z = this.z;

        this.threeObj = box;
        addColliderWireframe(box, geometry, false);
    }

    initPhysxObj() {
        // Materials as in the reference: boxes friction 1 / restitution 0 (see createReferenceMaterial).
        let material = createReferenceMaterial(1.0, 0.0);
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
        if (this.physxObj.getGlobalPose().get_p().get_y() < -10) {
            let pose = this.physxObj.getGlobalPose();
            let p = pose.get_p();
            p.set_x(-2.5 + Math.random() * 5);
            p.set_y(20 + Math.random() * 10);
            p.set_z(-2.5 + Math.random() * 5);
            pose.set_p(p);
            this.physxObj.setGlobalPose(pose, true);
            let zero = new PhysX.PxVec3(0, 0, 0);
            this.physxObj.setLinearVelocity(zero, true);
            this.physxObj.setAngularVelocity(zero, true);
            PhysX.destroy(zero);
        }
        this.threeObj.position.x = this.physxObj.getGlobalPose().get_p().get_x();
        this.threeObj.position.y = this.physxObj.getGlobalPose().get_p().get_y();
        this.threeObj.position.z = this.physxObj.getGlobalPose().get_p().get_z();

        this.threeObj.quaternion.x = this.physxObj.getGlobalPose().get_q().get_x();
        this.threeObj.quaternion.y = this.physxObj.getGlobalPose().get_q().get_y();
        this.threeObj.quaternion.z = this.physxObj.getGlobalPose().get_q().get_z();
        this.threeObj.quaternion.w = this.physxObj.getGlobalPose().get_q().get_w();
    }

}

// Materials: PhysX has no Babylon.js plugin, so it takes the reference's effective values: friction
// combined with MIN and restitution with MAX, as Babylon's HavokPlugin does. A box then bounces off
// the ground but not off another box. PhysX uses the higher-priority mode of the two materials, so
// every material sets them.
function createReferenceMaterial(friction, restitution) {
    const material = physics.createMaterial(friction, friction, restitution);
    material.setFrictionCombineMode(PhysX.PxCombineModeEnum.eMIN);
    material.setRestitutionCombineMode(PhysX.PxCombineModeEnum.eMAX);
    return material;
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
        // The reference ground shows the grass picture as it is, so it is not lit.
        this.materialThree = new THREE.MeshBasicMaterial({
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
        // Materials as in the reference: the ground friction 1 / restitution 1.
        let material = createReferenceMaterial(1.0, 1.0);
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
    const camera = new THREE.PerspectiveCamera( 45.84, window.innerWidth / window.innerHeight, 0.01, 300 );
    camera.position.x = 0;
    camera.position.y = 30 * SCALE;
    camera.position.z = 300 * SCALE;

    const sceneThree = new THREE.Scene();
    
    // Lights as in the reference: a hemispheric light from above (black ground colour) and a
    // directional light travelling down and away from the camera ((0, -1, 0.5) in Babylon's
    // left-handed frame). three.js lights are physical, so intensity PI matches Babylon's 1.
    sceneThree.add(new THREE.HemisphereLight(0xffffff, 0x000000, Math.PI));
    let directionalLight = new THREE.DirectionalLight(0xffffff, Math.PI);
    directionalLight.position.set(0, 1, 0.5);
    sceneThree.add(directionalLight);

    const loader = new THREE.TextureLoader();
    const texture_grass = loader.load('../../../../assets/textures/grass.jpg');
    texture_grass.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out
    texture_grass.wrapS = texture_grass.wrapT = THREE.RepeatWrapping;
    texture_grass.repeat.set(2, 2); // 2 x 2 tiles on each face, as in the reference

    let ground = new Ground(0, -100 * SCALE, 0, 400 * SCALE, 4 * SCALE, 400 * SCALE, texture_grass, 0xffffff);
    sceneThree.add(ground.threeObj);
    scenePhysx.addActor(ground.physxObj);
    
    let objs = [];

    createBoxes();

    const renderer = new THREE.WebGLRenderer( { antialias: true } );
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize( window.innerWidth, window.innerHeight );
    renderer.setClearColor(0x33334b);
    renderer.setAnimationLoop( animation );
    document.body.appendChild( renderer.domElement );
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const controls = new OrbitControls( camera, renderer.domElement );

    function createBoxes() {
        const BOX_SIZE = 15;
        for (let x = 0; x < 16; x++) {
            for (let y = 0; y < 16; y++) {
                let i = x + (15 - y) * 16;
                let z = 0;
                let x1 = -130 * SCALE + x * BOX_SIZE * SCALE * 1.2 + Math.random() * 0.1;
                let y1 = 30 * SCALE + (15 - y) * BOX_SIZE * SCALE * 1.2;
                let z1 = z * BOX_SIZE * SCALE * 1 + Math.random() * 0.1;
                let color = getRgbColor( dataSet[y * 16 + x] );
                let w = BOX_SIZE * SCALE;
                let h = BOX_SIZE * SCALE;
                let d = BOX_SIZE * SCALE;
                let box = new Box(x1, y1, z1, w, h, d, null, color);
                sceneThree.add(box.threeObj);
                scenePhysx.addActor(box.physxObj);
                objs.push(box);
            }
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

