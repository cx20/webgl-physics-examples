import {
    addToScene,
    attachControl,
    createArcRotateCamera,
    createBox,
    createEngine,
    createHavokWorld,
    createHemisphericLight,
    createPhysicsAggregate,
    createPhysicsViewer,
    createSceneContext,
    createStandardMaterial,
    hidePhysicsBody,
    loadTexture2D,
    onBeforeRender,
    PhysicsShapeType,
    registerScene,
    showPhysicsBody,
    startEngine,
} from '@babylonjs/lite';

import HavokPhysics from '@babylonjs/havok';

const PHYSICS_SCALE = 1 / 10;

async function main() {
    const canvas = document.getElementById('c');
    const engine = await createEngine(canvas);
    const scene = createSceneContext(engine);
    // Physics advances by the real frame time (Babylon Lite caps it at 100 ms), as Babylon.js's
    // HavokPlugin does. A fixed step per frame (scene.fixedDeltaMs) runs slower than real time
    // below 60 fps and faster on displays above 60 Hz.

    // ArcRotateCamera framed like the Babylon.js sample (camera.setPosition(0, 2, -20) looking at
    // the origin): a near-horizontal view, alpha -PI/2, beta ~1.47, radius ~20.1, target (0,0,0).
    const camera = createArcRotateCamera(-Math.PI / 2, 1.471, 20.1, { x: 0, y: 0, z: 0 });
    scene.camera = camera;
    attachControl(camera, canvas, scene);

    // White background, matching the Babylon.js sample (scene.clearColor = Color3(1,1,1)).
    scene.clearColor = { r: 1, g: 1, b: 1, a: 1 };

    // Hemispheric light
    const light = createHemisphericLight([0, 1, 0]);
    light.intensity = 1.0;
    addToScene(scene, light);

    // Standard material with frog texture
    const material = createStandardMaterial();
    material.diffuseTexture = await loadTexture2D(engine, '../../../../assets/textures/frog.jpg');
    material.emissiveColor = [1, 1, 1];

    // Ground — a 20 × 0.1 × 20 box at y = -2, as in the Babylon.js sample (a box, not a plane, so
    // its top face carries the picture the same way). createBox takes one size: scale a unit box.
    const ground = createBox(engine, 1);
    ground.scaling.set(200 * PHYSICS_SCALE, 0.1, 200 * PHYSICS_SCALE);
    ground.material = material;
    ground.position.set(0, -20 * PHYSICS_SCALE, 0);
    addToScene(scene, ground);

    // Falling box — size 5, starts at y = 10
    const cube = createBox(engine, 50 * PHYSICS_SCALE);
    cube.material = material;
    cube.position.set(0, 100 * PHYSICS_SCALE, 0);
    // Tilted by 10 degrees about x and z, as in the Babylon.js sample.
    cube.rotationQuaternion.set(0.0868241, -0.0075961, 0.0868241, 0.9924039);
    addToScene(scene, cube);

    // FPS display (top-right)
    const fpsEl = document.getElementById('fps');
    let lastTime = performance.now();
    let frameCount = 0;
    onBeforeRender(scene, () => {
        frameCount++;
        const now = performance.now();
        if (now - lastTime >= 1000) {
            fpsEl.textContent = 'FPS: ' + Math.round(frameCount * 1000 / (now - lastTime));
            frameCount = 0;
            lastTime = now;
        }
    });

    // Havok physics — WASM loads automatically from the same CDN path
    const hknp = await HavokPhysics();
    const world = createHavokWorld(scene, hknp, { x: 0, y: -9.81, z: 0 });

    // Dynamic rigid body for the box
    const cubeAggregate = createPhysicsAggregate(world, cube, PhysicsShapeType.BOX, {
        mass: 1,
        friction: 0.2,
        restitution: 0.5,
    });

    // Static rigid body for the ground
    const groundAggregate = createPhysicsAggregate(world, ground, PhysicsShapeType.BOX, {
        mass: 0,
        friction: 0.1,
        restitution: 0.1,
    });

    // Physics wireframe viewer (W key to toggle)
    const viewer = createPhysicsViewer(scene, world);
    let showWireframe = true;
    showPhysicsBody(viewer, cubeAggregate.body);
    showPhysicsBody(viewer, groundAggregate.body);

    window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        if (e.code === 'KeyW' || e.key === 'w' || e.key === 'W') {
            showWireframe = !showWireframe;
            if (showWireframe) {
                showPhysicsBody(viewer, cubeAggregate.body);
                showPhysicsBody(viewer, groundAggregate.body);
            } else {
                hidePhysicsBody(viewer, cubeAggregate.body);
                hidePhysicsBody(viewer, groundAggregate.body);
            }
            const hint = document.getElementById('hint');
            if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
        }
    });

    await registerScene(scene);
    await startEngine(engine);
}

main().catch((err) => {
    console.error('Babylon Lite error:', err);
    document.body.style.color = '#f88';
    document.body.style.padding = '1rem';
    document.body.style.fontFamily = 'monospace';
    document.body.innerHTML = '<b>Error:</b> ' + err.message +
        '<br><br>This example requires a WebGPU-capable browser (Chrome 113+, Edge 113+, Safari 26+).';
});
