import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRCubeTextureLoader } from 'three/addons/loaders/HDRCubeTextureLoader.js';
import RAPIER from 'https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs';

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

const GLTF_URL = 'https://cx20.github.io/gltf-test/tutorialModels/IridescenceMetallicSpheres/glTF/IridescenceMetallicSpheres.gltf';

let camera, scene, renderer, controls;
let world;
const meshes = [];
const bodies = [];

async function init() {
    await RAPIER.init();

    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    document.getElementById('container').appendChild(renderer.domElement);

    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x222222);

    // Environment map for PBR metallic / iridescent materials
    const BASE_HDR = 'https://cx20.github.io/gltf-test/textures/papermill_hdr/specular/';
    new HDRCubeTextureLoader().load([
        'specular_posx_0.hdr', 'specular_negx_0.hdr',
        'specular_posy_0.hdr', 'specular_negy_0.hdr',
        'specular_posz_0.hdr', 'specular_negz_0.hdr',
    ].map(f => BASE_HDR + f), (hdrCubeMap) => {
        hdrCubeMap.mapping = THREE.CubeReflectionMapping;
        const pmremGenerator = new THREE.PMREMGenerator(renderer);
        pmremGenerator.compileCubemapShader();
        scene.environment = pmremGenerator.fromCubemap(hdrCubeMap).texture;
        scene.background = hdrCubeMap;
        pmremGenerator.dispose();
    });

    // Camera
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.01, 1000);
    camera.position.set(25.98, 15, 0);

    // Lights
    scene.add(new THREE.AmbientLight(0x404040, 3));
    const dirLight = new THREE.DirectionalLight(0xffffff, 3);
    dirLight.position.set(30, 100, 50);
    dirLight.castShadow = true;
    dirLight.shadow.camera = new THREE.OrthographicCamera(-30, 30, 30, -30, 0.1, 500);
    dirLight.shadow.mapSize.set(1024, 1024);
    scene.add(dirLight);

    // OrbitControls
    controls = new OrbitControls(camera, renderer.domElement);

    // Ground mesh
    const groundTexture = new THREE.TextureLoader().load('../../../../assets/textures/grass.jpg');
    groundTexture.wrapS = groundTexture.wrapT = THREE.RepeatWrapping;
    groundTexture.repeat.set(2, 2);
    groundTexture.colorSpace = THREE.SRGBColorSpace;
    const groundMat = new THREE.MeshLambertMaterial({ map: groundTexture });
    const groundMesh = new THREE.Mesh(new THREE.BoxGeometry(40, 0.4, 40), groundMat);
    groundMesh.position.set(0, -1.5, 0);
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);
    addColliderWireframe(groundMesh, groundMesh.geometry, true);


    // Rapier physics world
    world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // Ground physics body
    const groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1.5, 0);
    const groundBody = world.createRigidBody(groundBodyDesc);
    world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.2, 20), groundBody);


    // Load glTF (IridescenceMetallicSpheres)
    const loader = new GLTFLoader();
    loader.load(GLTF_URL, (gltf) => {
        const sphereNodes = [];
        gltf.scene.traverse((child) => {
            if (child.isMesh && child.name.includes('Sphere')) {
                sphereNodes.push(child);
            }
        });

        sphereNodes.forEach((mesh) => {
            const worldPos   = new THREE.Vector3();
            const worldQuat  = new THREE.Quaternion();
            const worldScale = new THREE.Vector3();
            mesh.getWorldPosition(worldPos);
            mesh.getWorldQuaternion(worldQuat);
            mesh.getWorldScale(worldScale);

            mesh.geometry.computeBoundingSphere();
            const geomRadius = mesh.geometry.boundingSphere.radius;
            const physicsRadius = Math.max(geomRadius * worldScale.x, 0.1);

            mesh.removeFromParent();
            scene.add(mesh);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.scale.copy(worldScale);
            // The mesh is scaled, so the outline uses the unscaled radius.
            addColliderWireframe(mesh, new THREE.SphereGeometry(physicsRadius / worldScale.x), false);

            // Start on the model's own 7 x 7 x 7 grid, jittered in x/z like the reference.
            const dropX = worldPos.x + Math.random();
            const dropY = worldPos.y;
            const dropZ = worldPos.z + Math.random();
            mesh.position.set(dropX, dropY, dropZ);

            const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
                .setTranslation(dropX, dropY, dropZ)
                .setLinearDamping(0.1)
                .setAngularDamping(0.1);
            const body = world.createRigidBody(bodyDesc);
            world.createCollider(RAPIER.ColliderDesc.ball(physicsRadius), body);

            meshes.push(mesh);
            bodies.push(body);
        });

        setInterval(updatePhysics, 1000 / 60);
        loop();
    });

    window.addEventListener('resize', onWindowResize);
}

function updatePhysics() {
    world.step();

    for (let i = 0; i < bodies.length; i++) {
        const body = bodies[i];
        const mesh = meshes[i];

        const position = body.translation();
        const rotation = body.rotation();
        mesh.position.set(position.x, position.y, position.z);
        mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);

        if (mesh.position.y < -10) {
            const x = (Math.random() - 0.5) * 10;
            const y = 20 + Math.random() * 20;
            const z = (Math.random() - 0.5) * 10;
            body.setTranslation({ x, y, z }, true);
            body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
    }
}

function loop() {
    renderer.render(scene, camera);
    controls.update();
    requestAnimationFrame(loop);
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

init();
