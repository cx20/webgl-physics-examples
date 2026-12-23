import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

let gltf = null;
let world, shape, body, ground, timeStep = 1 / 60;
let camera, scene, renderer, duck, plane,
    cubeSize = 1;

let wireframeCube;
let showWireframe = true;
let controls;

// Half extents of the duck collider: the reference box is 1.5 x 1.5 x 1.0 around the unscaled model.
let cubeSizeX = 0.75;
let cubeSizeY = 0.75;
let cubeSizeZ = 0.5;

function createCube(w, h, d) {
    let geometry = new THREE.BoxGeometry(w, h, d, 10, 10);
    let material = new THREE.MeshLambertMaterial({
        color: 0x666666
    });
    let mesh = new THREE.Mesh(geometry, material);

    return mesh;
}

function createWireframeCube(w, h, d) {
    let materialColor = 0x00ff00;
    let geometry = new THREE.BoxGeometry(w, h, d);
    let material = new THREE.MeshBasicMaterial({
        color: materialColor,
        wireframe:true
    });
    let mesh = new THREE.Mesh(geometry, material);

    return mesh;
}

function loadDuck() {
    let manager = new THREE.LoadingManager();
    manager.onProgress = function ( item, loaded, total ) {
        console.log( item, loaded, total );
    };

    let texture = new THREE.Texture();
    
    let objLoader = new GLTFLoader();
    objLoader.setCrossOrigin( 'anonymous' );
    let url =  'https://rawcdn.githack.com/cx20/gltf-test/5465cc37/sampleModels/Duck/glTF/Duck.gltf';
    objLoader.load(url, function ( data ) {
        gltf = data;
        let object = gltf.scene;
        object.traverse( function ( child ) {
            if ( child instanceof THREE.Mesh ) {
                child.translateY(child.position.y - 100);
            }
        } );
        object.scale.set(1, 1, 1);
        duck = object;

        duck.castShadow = true;
        duck.receiveShadow = true;
        scene.add(duck);

        animate();

		setInterval( () => {
			updatePhysics();
		}, 1000/60 );

	});
}

function createPlane(w, h) {
    let geometry = new THREE.PlaneGeometry(w, h);
    // Unlit: the reference ground is a white plane under one hemispheric light of 0.7 from straight
    // above, which renders as a uniform grey of 180 (no shadow, no shading).
    let material = new THREE.MeshBasicMaterial({ color: 0xb4b4b4 });
    let mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0;

    return mesh;
}

function initOimo() {
    world = new OIMO.World();
    world.setGravity(new OIMO.Vec3(0, -9.81, 0)); // assigning world.gravity has no effect
    
    let groundShapec = new OIMO.ShapeConfig();
    groundShapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(10, 0.1, 10));
    groundShapec.friction  = 0.5;
    groundShapec.restitution  = 0.1;
    let groundBodyc = new OIMO.RigidBodyConfig();
    groundBodyc.type = OIMO.RigidBodyType.STATIC;
    groundBodyc.position = new OIMO.Vec3(0, -0.1, 0);
    let groundBody = new OIMO.RigidBody(groundBodyc);
    groundBody.addShape(new OIMO.Shape(groundShapec));
    world.addRigidBody(groundBody);
    
    let shapec = new OIMO.ShapeConfig();
    shapec.geometry = new OIMO.BoxGeometry(new OIMO.Vec3(cubeSizeX, cubeSizeY, cubeSizeZ));
    shapec.friction  = 0.5;
    shapec.restitution  = 0.2;
    let bodyc = new OIMO.RigidBodyConfig();
    bodyc.type = OIMO.RigidBodyType.DYNAMIC;
    bodyc.position = new OIMO.Vec3(0, 10, 0);
    body = new OIMO.RigidBody(bodyc);
    // Start with a slight tilt (euler 8, 0, 10 deg) and a spin, as in the reference.
    body.setRotationXyz(new OIMO.Vec3(Math.PI*8/180, 0, Math.PI*10/180));
    body.addShape(new OIMO.Shape(shapec));
    world.addRigidBody(body);
    body.setAngularVelocity(new OIMO.Vec3(0, 0, 4.5));
}

function initThree() {
    let w = window.innerWidth;
    let h = window.innerHeight;
    camera = new THREE.PerspectiveCamera(45.84, w / h, 0.1, 1000);
    camera.position.set(0, 14, 15.59);

    scene = new THREE.Scene();
    renderer = new THREE.WebGLRenderer({antialias: true});
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(w, h);
    renderer.setClearColor(0x33334b, 1);

    let light = new THREE.DirectionalLight(0xffffff, 2);
    let amb   = new THREE.AmbientLight(0x404040);
    let d = 10;

    light.position.set(d, d, d);

    loadDuck();
    plane = createPlane(20, 20);
    plane.rotation.x = -Math.PI / 2;

    wireframeCube = createWireframeCube(cubeSizeX*2, cubeSizeY*2, cubeSizeZ*2);
    
    scene.add(camera);
    scene.add(light);
    scene.add(amb);

    scene.add(plane);
    scene.add(wireframeCube);

    document.body.appendChild(renderer.domElement);

    renderer.render(scene, camera);

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    controls = new OrbitControls( camera, renderer.domElement );

    controls.target.set(0, 5, 0);
}

function animate() {
    controls.update();
    requestAnimationFrame(animate);
    render();
}

function updatePhysics() {
    world.step(1/60);
 
    duck.position.x = body.getPosition().x;
    duck.position.y = body.getPosition().y;
    duck.position.z = body.getPosition().z;
    duck.quaternion.x = body.getOrientation().x;
    duck.quaternion.y = body.getOrientation().y;
    duck.quaternion.z = body.getOrientation().z;
    duck.quaternion.w = body.getOrientation().w;
    wireframeCube.position.x = body.getPosition().x;
    wireframeCube.position.y = body.getPosition().y;
    wireframeCube.position.z = body.getPosition().z;
    wireframeCube.quaternion.x = body.getOrientation().x;
    wireframeCube.quaternion.y = body.getOrientation().y;
    wireframeCube.quaternion.z = body.getOrientation().z;
    wireframeCube.quaternion.w = body.getOrientation().w;
}

function render() {
    renderer.render(scene, camera);
}

initOimo();
initThree();

document.addEventListener('click', function() {
    body.setLinearVelocity(new OIMO.Vec3(0, 5, 0));
}, false);

function setWireframeVisible(visible) {
    showWireframe = visible;
    if (wireframeCube) {
        wireframeCube.visible = visible;
    }
    const hint = document.getElementById('hint');
    if (hint) {
        hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
    }
}

window.addEventListener('keydown', function (event) {
    if (event.repeat) {
        return;
    }
    if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});
