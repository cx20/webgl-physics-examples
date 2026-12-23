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

// Materials: PhysX has no Babylon.js plugin, so it takes the reference's effective values: friction
// combined with MIN and restitution with MAX, as Babylon's HavokPlugin does. PhysX uses the
// higher-priority mode of the two materials, so every material sets them.
function createReferenceMaterial(friction, restitution) {
    const material = physics.createMaterial(friction, friction, restitution);
    material.setFrictionCombineMode(PhysX.PxCombineModeEnum.eMIN);
    material.setRestitutionCombineMode(PhysX.PxCombineModeEnum.eMAX);
    return material;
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
    let camera;
    // Reference view: eye (0, 10, 30) looking at the origin.
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 300);
    camera.position.set(0, 10, 30);
    camera.lookAt(new THREE.Vector3(0, 0, 0));

    const scene = new THREE.Scene();
    // Lights as in the reference: a hemispheric light from above (black ground colour) and a
    // directional light travelling down and away from the camera ((0, -1, 0.5) in Babylon's
    // left-handed frame). three.js lights are physical, so intensity PI matches Babylon's 1.
    scene.add(new THREE.HemisphereLight(0xffffff, 0x000000, Math.PI));
    const dirLight = new THREE.DirectionalLight(0xffffff, Math.PI);
    dirLight.position.set(0, 1, 0.5);
    scene.add(dirLight);

    const grassTex = new THREE.TextureLoader().load('../../../../assets/textures/grass.jpg');
    grassTex.colorSpace = THREE.SRGBColorSpace; // the image is sRGB; without this it is drawn washed out
    grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(2, 2); // 2 x 2 tiles on each face, as in the reference
    const footballTex = new THREE.TextureLoader().load('../../../../assets/textures/football.png');
    footballTex.colorSpace = THREE.SRGBColorSpace;

    const shapeFlags = new PhysX.PxShapeFlags(
         PhysX.PxShapeFlagEnum.eSCENE_QUERY_SHAPE
       | PhysX.PxShapeFlagEnum.eSIMULATION_SHAPE);
    const filterData = new PhysX.PxFilterData(1, 1, 0, 0);
    const groundMaterial = createReferenceMaterial(1.0, 1.0);
    // Babylon's default friction 0.2 / restitution 0.2 for a piece.
    const pieceMaterial = createReferenceMaterial(0.2, 0.2);

    function createActor(geometry, material, position, isStatic) {
        const pose = new PhysX.PxTransform(PhysX.PxIDENTITYEnum.PxIdentity);
        const p = new PhysX.PxVec3(position[0], position[1], position[2]);
        pose.set_p(p);
        const shape = physics.createShape(geometry, material, true, shapeFlags);
        shape.setSimulationFilterData(filterData);
        const actor = isStatic ? physics.createRigidStatic(pose) : physics.createRigidDynamic(pose);
        actor.attachShape(shape);
        PhysX.destroy(p);
        PhysX.destroy(pose);
        return actor;
    }

    // Ground: 40 x 0.4 x 40 at y = -2 (PxBoxGeometry uses half-sizes).
    scenePhysx.addActor(createActor(
        new PhysX.PxBoxGeometry(GROUND_SIZE[0] / 2, GROUND_SIZE[1] / 2, GROUND_SIZE[2] / 2),
        groundMaterial, [0, GROUND_Y, 0], true));
    const groundGeometry = new THREE.BoxGeometry(GROUND_SIZE[0], GROUND_SIZE[1], GROUND_SIZE[2]);
    // Unlit: the reference ground shows the grass picture as it is.
    const groundMesh = new THREE.Mesh(groundGeometry, new THREE.MeshBasicMaterial({ map: grassTex }));
    groundMesh.position.y = GROUND_Y;
    scene.add(groundMesh);
    addColliderWireframe(groundMesh, groundGeometry, true);

    // A piece has mass 1. A dynamic actor's mass properties stay at mass 1 and inertia (1, 1, 1)
    // unless they are set, so set the inertia of the shape too.
    const pieces = []; // { actor, mesh }
    function addPiece(geometry, inertia, position, mesh) {
        const actor = createActor(geometry, pieceMaterial, position, false);
        actor.setMass(1);
        const tensor = new PhysX.PxVec3(inertia[0], inertia[1], inertia[2]);
        actor.setMassSpaceInertiaTensor(tensor);
        PhysX.destroy(tensor);
        scenePhysx.addActor(actor);
        mesh.position.set(position[0], position[1], position[2]);
        scene.add(mesh);
        addColliderWireframe(mesh, mesh.geometry, false);
        pieces.push({ actor, mesh });
    }

    const dominoInertia = [
        (DOMINO_H * DOMINO_H + DOMINO_D * DOMINO_D) / 12,
        (DOMINO_W * DOMINO_W + DOMINO_D * DOMINO_D) / 12,
        (DOMINO_W * DOMINO_W + DOMINO_H * DOMINO_H) / 12,
    ];
    const ballInertia = Array(3).fill(2 / 5 * BALL_RADIUS * BALL_RADIUS);
    for ( let row = 0; row < 16; row++ ) {
        const z1 = -12 + row * 1.8;
        for ( let col = 0; col < 16; col++ ) {
            const color = getRgbColor( dataSet[row * 16 + col] );
            const mesh = new THREE.Mesh(
                new THREE.BoxGeometry(DOMINO_W, DOMINO_H, DOMINO_D),
                new THREE.MeshLambertMaterial({ color: Math.round(color) })
            );
            addPiece(new PhysX.PxBoxGeometry(DOMINO_W / 2, DOMINO_H / 2, DOMINO_D / 2), dominoInertia,
                [-10 + col * 1.5, GROUND_TOP + DOMINO_H / 2, z1], mesh);
        }
        // A football at the left end of the row.
        // Unlit: the reference ball's material is emissive white, so it shows the picture as it is.
        const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_RADIUS, 16, 16), new THREE.MeshBasicMaterial({ map: footballTex }));
        addPiece(new PhysX.PxSphereGeometry(BALL_RADIUS), ballInertia, [-10.5, 1.0 + Math.random() * 0.1, z1], ball);
    }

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
    controls.target.set(0, 0, 0);
    controls.update();

    function animation( time ) {

        scenePhysx.simulate(1.0/60.0);
        scenePhysx.fetchResults(true);

        for (const { actor, mesh } of pieces) {
            const pose = actor.getGlobalPose();
            const p = pose.get_p();
            const q = pose.get_q();
            mesh.position.set(p.get_x(), p.get_y(), p.get_z());
            mesh.quaternion.set(q.get_x(), q.get_y(), q.get_z(), q.get_w());
        }

        renderer.render( scene, camera );
    }

}


window.addEventListener("load", function() {
    initPhysX().then(function(module) {
        init(module);
    });
}, false);
