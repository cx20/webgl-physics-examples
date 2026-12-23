import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const BALL_COUNT   = 150;
const SUBSTEPS     = 4;
// The reference scene: an open 5 x 5 x 5 box of boards 0.5 thick at the centre (top at y = 3.5) on a
// 40 x 0.4 x 40 ground whose top is at y = -1.3.
const BASKET_HALF  = 2.5;
const BASKET_TOP   = 3.5;
const GROUND_Y     = -1.3;
const GROUND_HALF  = 20.0;

// Restitution 0.8 for every ball, the reference ball's (Babylon's HavokPlugin takes the larger of two
// restitutions, so the ground's 0.6 never wins). This solver's friction is a damping of the sliding
// speed per step rather than a coefficient: one value for every ball, as the reference has one.
const RESTITUTION      = 0.8;
const FRICTION         = 0.035;
const BALL_SIZE_SCALES = [1.0, 0.9, 1.0, 0.3, 0.3];
const TEXTURE_FILES    = [
    '../../../../assets/textures/Basketball.jpg',
    '../../../../assets/textures/BeachBall.jpg',
    '../../../../assets/textures/Football.jpg',
    '../../../../assets/textures/Softball.jpg',
    '../../../../assets/textures/TennisBall.jpg',
];

let showWireframe = true;
let scene, camera, renderer, controls;
let device;
let stateBuffers = [], ballInfoBuffer, simParamsBuffer, readbackBuffer;
let computePipeline, computeBindGroups = [];
let currentState = 0;
const ballMeshes  = [];
const debugMeshes = [];
const staticMeshes = [];
const staticDebug  = [];
let readbackBusy  = false;
let lastTime = -1;

// Each ball's kind, radius (diameter 1.5 x the kind's scale) and drop point, picked at random as in
// the reference: x, z in -2.5..2.5 and y = 5 + 10 * random + 0.02 * i. The seed feeds the shader's
// random numbers.
const balls = Array.from({ length: BALL_COUNT }, (_, i) => {
    const texIdx = Math.floor(Math.random() * BALL_SIZE_SCALES.length);
    return {
        texIdx,
        radius: 1.5 * BALL_SIZE_SCALES[texIdx] / 2,
        pos: [-2.5 + Math.random() * 5, 5 + Math.random() * 10 + i * 0.02, -2.5 + Math.random() * 5],
        seed: Math.random(),
    };
});

function makeSphereWireGeo() {
    const segs = 32;
    const pts  = [];
    for (let axis = 0; axis < 3; axis++) {
        for (let k = 0; k < segs; k++) {
            for (const a of [(k / segs) * Math.PI * 2, ((k + 1) / segs) * Math.PI * 2]) {
                const c = Math.cos(a), s = Math.sin(a);
                if      (axis === 0) pts.push(0, c, s);
                else if (axis === 1) pts.push(c, 0, s);
                else                 pts.push(c, s, 0);
            }
        }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
}

async function loadTextures() {
    const loader = new THREE.TextureLoader();
    return Promise.all(TEXTURE_FILES.map(src =>
        new Promise(res => loader.load(src, (t) => {
            t.colorSpace = THREE.SRGBColorSpace; // the images are sRGB; without this they are drawn washed out
            res(t);
        }))
    ));
}

async function initScene() {
    scene  = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.1, 150);
    camera.position.set(0, 2, 30);

    // Lights as in the reference: two directional lights and no ambient term, a weak one pointing
    // down ((0.2, -1, 0.2), intensity 0.2, which casts the shadows) and the main one travelling
    // down and away from the camera ((-0.5, -0.5, 0.5) in Babylon's left-handed frame, z mirrored
    // here). three.js shades in linear space, so no one factor matches Babylon's gamma-space
    // lighting everywhere: 2 x Babylon's intensities gives the reference's ground (0.77 x the grass).
    const shadowLight = new THREE.DirectionalLight(0xffffff, 0.2 * 2);
    shadowLight.position.set(-0.2, 1, 0.2).multiplyScalar(20);
    shadowLight.castShadow = true;
    shadowLight.shadow.camera.left = shadowLight.shadow.camera.bottom = -20;
    shadowLight.shadow.camera.right = shadowLight.shadow.camera.top = 20;
    scene.add(shadowLight);
    const mainLight = new THREE.DirectionalLight(0xffffff, 2);
    mainLight.position.set(0.5, 0.5, 0.5);
    scene.add(mainLight);

    const textures = await loadTextures();
    const mats     = textures.map(tex => new THREE.MeshLambertMaterial({ map: tex }));

    const sphereGeo = new THREE.SphereGeometry(1, 20, 12);
    const wireGeo   = makeSphereWireGeo();
    const wireMat   = new THREE.LineBasicMaterial({ color: 0xff8844 });

    for (let i = 0; i < BALL_COUNT; i++) {
        const { texIdx, radius, pos } = balls[i];
        const mesh = new THREE.Mesh(sphereGeo, mats[texIdx]);
        mesh.castShadow = true;
        mesh.scale.setScalar(radius);
        mesh.position.set(pos[0], pos[1], pos[2]);
        scene.add(mesh);
        ballMeshes.push(mesh);

        const dbg = new THREE.LineSegments(wireGeo, wireMat);
        dbg.scale.setScalar(radius);
        dbg.position.copy(mesh.position);
        scene.add(dbg);
        debugMeshes.push(dbg);
    }

    // The ground (grass tiled 2 x 2) and the four boards: white, lit, emissive 0.5 and half
    // transparent, as in the reference.
    const grassTexture = new THREE.TextureLoader().load('../../../../assets/textures/grass.jpg');
    grassTexture.colorSpace = THREE.SRGBColorSpace;
    grassTexture.wrapS = grassTexture.wrapT = THREE.RepeatWrapping;
    grassTexture.repeat.set(2, 2);
    const matGround = new THREE.MeshLambertMaterial({ map: grassTexture });
    const matBoard  = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x808080, transparent: true, opacity: 0.5 });
    const staticData = [
        { pos: [0, -1.5, 0],   size: [40, 0.4, 40], mat: matGround },
        { pos: [0, 1, -2.5],   size: [5, 5, 0.5],   mat: matBoard },
        { pos: [0, 1,  2.5],   size: [5, 5, 0.5],   mat: matBoard },
        { pos: [-2.5, 1, 0],   size: [0.5, 5, 5],   mat: matBoard },
        { pos: [ 2.5, 1, 0],   size: [0.5, 5, 5],   mat: matBoard },
    ];
    const boxWireMat = new THREE.LineBasicMaterial({ color: 0x44ee88 });

    for (const d of staticData) {
        const geo  = new THREE.BoxGeometry(...d.size);
        const mesh = new THREE.Mesh(geo, d.mat);
        mesh.position.set(...d.pos);
        mesh.receiveShadow = d.mat === matGround;
        scene.add(mesh);
        staticMeshes.push(mesh);

        const dbg = new THREE.LineSegments(new THREE.EdgesGeometry(geo), boxWireMat);
        dbg.position.set(...d.pos);
        scene.add(dbg);
        staticDebug.push(dbg);
    }
}

function createInitialStates() {
    const states = new Float32Array(BALL_COUNT * 16);
    for (let i = 0; i < BALL_COUNT; i++) {
        const base = i * 16;
        states.set(balls[i].pos, base);
        states[base + 3] = balls[i].seed;
        states[base + 11] = 1; // rotation (0, 0, 0, 1); the velocities start at 0
    }
    return states;
}

function createBallInfos() {
    const infos = new Float32Array(BALL_COUNT * 4);
    for (let i = 0; i < BALL_COUNT; i++) {
        infos.set([balls[i].radius, balls[i].texIdx, RESTITUTION, FRICTION], i * 4);
    }
    return infos;
}

function initPhysics() {
    const wgsl = document.getElementById('cs').textContent;
    computePipeline = device.createComputePipeline({
        layout:  'auto',
        compute: { module: device.createShaderModule({ code: wgsl }), entryPoint: 'main' },
    });

    const initial = createInitialStates();
    const bufSize = BALL_COUNT * 16 * 4;
    for (let i = 0; i < 2; i++) {
        const buf = device.createBuffer({
            size: bufSize, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
            mappedAtCreation: true,
        });
        new Float32Array(buf.getMappedRange()).set(initial);
        buf.unmap();
        stateBuffers.push(buf);
    }

    readbackBuffer = device.createBuffer({ size: bufSize, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    simParamsBuffer = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

    ballInfoBuffer = device.createBuffer({
        size: BALL_COUNT * 4 * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        mappedAtCreation: true,
    });
    new Float32Array(ballInfoBuffer.getMappedRange()).set(createBallInfos());
    ballInfoBuffer.unmap();

    for (let i = 0; i < 2; i++) {
        computeBindGroups.push(device.createBindGroup({
            layout:  computePipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: stateBuffers[i] } },
                { binding: 1, resource: { buffer: stateBuffers[1 - i] } },
                { binding: 2, resource: { buffer: ballInfoBuffer } },
                { binding: 3, resource: { buffer: simParamsBuffer } },
            ],
        }));
    }
}

function updateMeshes(data) {
    for (let i = 0; i < BALL_COUNT; i++) {
        const off = i * 16;
        ballMeshes[i].position.set(data[off], data[off + 1], data[off + 2]);
        ballMeshes[i].quaternion.set(data[off + 8], data[off + 9], data[off + 10], data[off + 11]);
        debugMeshes[i].position.copy(ballMeshes[i].position);
        debugMeshes[i].quaternion.copy(ballMeshes[i].quaternion);
    }
}

function animate(timeMs) {
    if (lastTime < 0) lastTime = timeMs;
    const dt = Math.min((timeMs - lastTime) / 1000, 1 / 30);
    lastTime = timeMs;

    device.queue.writeBuffer(simParamsBuffer, 0, new Float32Array([
        dt / SUBSTEPS, 9.81, GROUND_Y, BASKET_HALF,
        BASKET_TOP, 0.998, timeMs * 0.001, GROUND_HALF,
    ]));

    const encoder = device.createCommandEncoder();
    for (let s = 0; s < SUBSTEPS; s++) {
        const cp = encoder.beginComputePass();
        cp.setPipeline(computePipeline);
        cp.setBindGroup(0, computeBindGroups[currentState]);
        cp.dispatchWorkgroups(Math.ceil(BALL_COUNT / 64));
        cp.end();
        currentState = 1 - currentState;
    }
    if (!readbackBusy) {
        encoder.copyBufferToBuffer(stateBuffers[currentState], 0, readbackBuffer, 0, BALL_COUNT * 16 * 4);
    }
    device.queue.submit([encoder.finish()]);

    if (!readbackBusy) {
        readbackBusy = true;
        readbackBuffer.mapAsync(GPUMapMode.READ).then(() => {
            const data = new Float32Array(readbackBuffer.getMappedRange().slice(0));
            readbackBuffer.unmap();
            updateMeshes(data);
            readbackBusy = false;
        }).catch(() => { readbackBusy = false; });
    }

    controls.update();
    renderer.render(scene, camera);
}

function setWireframeVisible(visible) {
    showWireframe = visible;
    for (const dbg of debugMeshes)  dbg.visible = visible;
    for (const dbg of staticDebug)  dbg.visible = visible;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
}

window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});

async function main() {
    if (!navigator.gpu) {
        document.getElementById('hint').textContent = 'WebGPU is not supported in this browser.';
        return;
    }

    await initScene();

    renderer = new THREE.WebGPURenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0x33334b);
    renderer.shadowMap.enabled = true;
    renderer.setSize(window.innerWidth, window.innerHeight);
    document.getElementById('container').appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0, 0);

    window.addEventListener('resize', () => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    });

    await renderer.init();
    device = renderer.backend.device;

    initPhysics();
    setWireframeVisible(showWireframe);
    renderer.setAnimationLoop(animate);
}

main().catch(console.error);
