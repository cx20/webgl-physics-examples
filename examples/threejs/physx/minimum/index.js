import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import initPhysX from 'physx-js-webidl';

let PhysX;      // PhysX module instance (set in init)
let physics;    // PxPhysics

let showWireframe = true;
let debugGround, debugCube;

class Box {
    constructor(x, y, z, w, h, d, texture) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.w = w;
        this.h = h;
        this.d = d;
        this.threeObj = null;
        this.physxObj = null;
        this.texture = texture;
        this.initThreeObj();
        this.initPhysxObj();
    }

    initThreeObj() {
        let w = this.w;
        let h = this.h;
        let d = this.d;
        let geometry = new THREE.BoxGeometry(w, h, d);
        let material = new THREE.MeshBasicMaterial({
            map: this.texture
        });
        let box = new THREE.Mesh(geometry, material);
        box.position.x = this.x;
        box.position.y = this.y;
        box.position.z = this.z;

        this.threeObj = box;
    }

    initPhysxObj() {
        let material = createReferenceMaterial(0.2, 0.5);
        // create default simulation shape flags
        let shapeFlags = new PhysX.PxShapeFlags(
             PhysX.PxShapeFlagEnum.eSCENE_QUERY_SHAPE
           | PhysX.PxShapeFlagEnum.eSIMULATION_SHAPE);

        // create a few temporary objects used during setup
        let tmpPose = new PhysX.PxTransform(PhysX.PxIDENTITYEnum.PxIdentity);
        let tmpFilterData = new PhysX.PxFilterData(1, 1, 0, 0);

        // create a dynamic box, which will fall on the ground
        let tmpVec = new PhysX.PxVec3(0, 0, 0);
        tmpVec.set_x(0);
        tmpVec.set_y(this.y);
        tmpVec.set_z(0);
        tmpPose.set_p(tmpVec);
        let boxGeometry = new PhysX.PxBoxGeometry(this.w / 2, this.h / 2, this.d / 2);   // PxBoxGeometry uses half-sizes
        let boxShape = physics.createShape(boxGeometry, material, true, shapeFlags);
        // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
        // this right-handed frame, the angle about x is negative.
        tmpPose.set_q(new PhysX.PxQuat(-0.0868241, 0.0075961, 0.0868241, 0.9924039));
        let box = physics.createRigidDynamic(tmpPose);
        boxShape.setSimulationFilterData(tmpFilterData);
        box.attachShape(boxShape);
        // Mass 1; a solid cube's moment of inertia is m * size^2 / 6.
        box.setMass(1);
        // The default of 4 position iterations does not resolve the landing on a corner: the cube rolls onto
        // another face. From 8 on it comes to rest on its base, as in the reference.
        box.setSolverIterationCounts(16, 1);
        box.setMassSpaceInertiaTensor(new PhysX.PxVec3(this.w * this.w / 6, this.w * this.w / 6, this.w * this.w / 6));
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

// Materials: PhysX has no Babylon.js plugin, so it takes the reference's effective values: friction
// combined with MIN and restitution with MAX, as Babylon's HavokPlugin does.
function createReferenceMaterial(friction, restitution) {
    const material = physics.createMaterial(friction, friction, restitution);
    material.setFrictionCombineMode(PhysX.PxCombineModeEnum.eMIN);
    material.setRestitutionCombineMode(PhysX.PxCombineModeEnum.eMAX);
    return material;
}

class Ground {
    constructor(x, y, z, w, h, d, texture) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.w = w;
        this.h = h;
        this.d = d;
        this.threeObj = null;
        this.physxObj = null;
        this.texture = texture;
        this.materialThree = null;
        this.initThreeObj();
        this.initPhysxObj();
    }

    initThreeObj() {
        let geometry = rotateTopFaceUV(new THREE.BoxGeometry(this.w, this.h, this.d));
        this.materialThree = new THREE.MeshBasicMaterial({
            map: this.texture
        });
        let ground = new THREE.Mesh(geometry, this.materialThree);
        ground.position.x = this.x;
        ground.position.y = this.y;
        ground.position.z = this.z;

        this.threeObj = ground;
    }

    initPhysxObj() {
        let material = createReferenceMaterial(0.1, 0.1);
        // create default simulation shape flags
        let shapeFlags = new PhysX.PxShapeFlags(
             PhysX.PxShapeFlagEnum.eSCENE_QUERY_SHAPE
           | PhysX.PxShapeFlagEnum.eSIMULATION_SHAPE);

        // create a few temporary objects used during setup
        let tmpPose = new PhysX.PxTransform(PhysX.PxIDENTITYEnum.PxIdentity);
        let tmpFilterData = new PhysX.PxFilterData(1, 1, 0, 0);

        // create a large static box as ground, at the position of the visual mesh
        let tmpVec = new PhysX.PxVec3(this.x, this.y, this.z);
        tmpPose.set_p(tmpVec);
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
    const camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.x = 0;
    camera.position.y = 2;
    camera.position.z = 20;

    const sceneThree = new THREE.Scene();

    const loader = new THREE.TextureLoader();
    const texture = loader.load('../../../../assets/textures/frog.jpg');
    texture.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out
    
    let ground = new Ground(0, -2, 0, 20, 0.1, 20, texture);
    sceneThree.add(ground.threeObj);
    scenePhysx.addActor(ground.physxObj);
    debugGround = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(20, 0.1, 20)),
        new THREE.LineBasicMaterial({ color: 0x44ee88 })
    );
    debugGround.position.y = -2;
    sceneThree.add(debugGround);

    let box = new Box(0, 10, 0, 5, 5, 5, texture);
    sceneThree.add(box.threeObj);
    scenePhysx.addActor(box.physxObj);
    debugCube = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(5, 5, 5)),
        new THREE.LineBasicMaterial({ color: 0xff8844 })
    );
    debugCube.position.set(0, 10, 0);
    sceneThree.add(debugCube);
    box.move();

    const renderer = new THREE.WebGLRenderer( { antialias: true } );
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0xffffff);
    renderer.setSize( window.innerWidth, window.innerHeight );
    renderer.setAnimationLoop( animation );
    document.body.appendChild( renderer.domElement );
    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const controls = new OrbitControls( camera, renderer.domElement );
    controls.target.set(0, 0, 0);
    controls.update();

    function animation( time ) {

        scenePhysx.simulate(1.0/60.0);
        scenePhysx.fetchResults(true);

        box.move();
        if (debugCube) {
            debugCube.position.copy(box.threeObj.position);
            debugCube.quaternion.copy(box.threeObj.quaternion);
        }

        renderer.render( sceneThree, camera );
    }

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
    initPhysX().then(function(module) {
        init(module);
        setWireframeVisible(showWireframe);
    });
}, false);

