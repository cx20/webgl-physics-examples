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

		setInterval( () => {
			updatePhysics();
		}, 1000/60 );
	
        animate();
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
    world = new OIMO.World({ 
        timestep: 1/60, 
        iterations: 8, 
        broadphase: 2, // 1 brute force, 2 sweep and prune, 3 volume tree
        worldscale: 1, // scale full world 
        random: true,  // randomize sample
        info: false,   // calculate statistic or not
        gravity: [0,-9.81,0] 
    });

    let groundBody = world.add({
        type: "box",
        size: [20, 0.2, 20],
        pos: [0, -0.1, 0],
        rot: [0, 0, 0],
        move: false,
        density: 1,
        friction: 0.5,
        restitution: 0.1,
    });
    body = world.add({
        type: "box",
        size: [cubeSizeX * 2, cubeSizeY * 2, cubeSizeZ * 2],
        pos: [0, 10, 0],
        rot: [8, 0, 10],
        move: true,
        density: 1,
        friction: 0.5,
        restitution: 0.2
    });
    body.angularVelocity.set(0, 0, 4.5);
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
    world.step();

    duck.position.x = body.position.x;
    duck.position.y = body.position.y;
    duck.position.z = body.position.z;
    duck.quaternion.x = body.quaternion.x;
    duck.quaternion.y = body.quaternion.y;
    duck.quaternion.z = body.quaternion.z;
    duck.quaternion.w = body.quaternion.w;
    wireframeCube.position.x = body.position.x;
    wireframeCube.position.y = body.position.y;
    wireframeCube.position.z = body.position.z;
    wireframeCube.quaternion.x = body.quaternion.x;
    wireframeCube.quaternion.y = body.quaternion.y;
    wireframeCube.quaternion.z = body.quaternion.z;
    wireframeCube.quaternion.w = body.quaternion.w;
}

function render() {
    renderer.render(scene, camera);
}

initOimo();
initThree();

document.addEventListener('click', function () {
    //body.applyImpulse(body.position, new OIMO.Vec3(0, 5, 0));   // TODO:
    body.linearVelocity.set(0, 5, 0);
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
