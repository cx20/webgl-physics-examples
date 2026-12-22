import {
    addToScene, attachControl, createArcRotateCamera, createBox, createCylinder,
    createDirectionalLight, createEngine, createHavokWorld,
    createHemisphericLight, createPcfDirectionalShadowGenerator,
    createPhysicsAggregate, createPhysicsShape, createPhysicsViewer,
    createSceneContext, createStandardMaterial,
    hidePhysicsBody, loadTexture2D, onBeforeRender, PhysicsShapeType,
    registerSceneWithShadowSupport, setShadowTaskCasterMeshes,
    showPhysicsBody, startEngine,
    setPhysicsBodyAngularVelocity, setPhysicsBodyLinearVelocity, setPhysicsBodyPreStep,
} from '@babylonjs/lite';
import HavokPhysics from '@babylonjs/havok';

// Same scene as the other cone cells: a 40 x 4 x 40 slab with an open box container
// (four walls) at the centre that the cones drop into.
const CONE_COUNT = 200;
const CONE_HALF_HEIGHT = 2;
const CONE_RADIUS = 1;
const CONE_TOP_RADIUS = 0.1;
const GROUND = { size: [40, 4, 40], pos: [0, -2, 0] };
const WALLS = [
    { size: [10, 10,  1], pos: [ 0, 5, -5] },
    { size: [10, 10,  1], pos: [ 0, 5,  5] },
    { size: [ 1, 10, 10], pos: [-5, 5,  0] },
    { size: [ 1, 10, 10], pos: [ 5, 5,  0] },
];

// Uniform random unit quaternion (Shoemake) for varied initial orientations.
function randomQuaternion() {
    const u1 = Math.random(), u2 = Math.random(), u3 = Math.random();
    const s1 = Math.sqrt(1 - u1), s2 = Math.sqrt(u1);
    return {
        x: s1 * Math.sin(2 * Math.PI * u2),
        y: s1 * Math.cos(2 * Math.PI * u2),
        z: s2 * Math.sin(2 * Math.PI * u3),
        w: s2 * Math.cos(2 * Math.PI * u3),
    };
}

function spawnPosition() {
    return {
        // Inside the container footprint, well above it.
        x: -3.5 + Math.random() * 7,
        y: 20 + Math.random() * 10,
        z: -3.5 + Math.random() * 7,
    };
}

async function main() {
    const canvas = document.getElementById('c');
    const engine = await createEngine(canvas);
    const scene = createSceneContext(engine);
    // Physics advances by the real frame time (Babylon Lite caps it at 100 ms), as Babylon.js's
    // HavokPlugin does. A fixed step per frame (scene.fixedDeltaMs) runs slower than real time
    // below 60 fps and faster on displays above 60 Hz.

    scene.clearColor = { r: 0.24, g: 0.25, b: 0.28, a: 1.0 };

    // Fixed view shared by the cone cells: eye (18, 20, 30) looking at the origin, 60 degree FOV.
    const EYE = [18, 20, 30];
    const eyeRadius = Math.hypot(EYE[0], EYE[1], EYE[2]);
    const camera = createArcRotateCamera(
        Math.atan2(EYE[2], EYE[0]), Math.acos(EYE[1] / eyeRadius), eyeRadius, { x: 0, y: 0, z: 0 });
    camera.fov = 60 * Math.PI / 180;
    scene.camera = camera;
    attachControl(camera, canvas, scene);

    const hemi = createHemisphericLight([1, 1, 0]);
    hemi.intensity = 0.8;
    addToScene(scene, hemi);

    const dir = createDirectionalLight([-0.4, -1.0, -0.3]);
    dir.intensity = 1.2;
    // Shadow camera sits at the light position with a fixed depth range, so keep it
    // well above the scene (opposite the light direction) to avoid near-plane clipping.
    dir.position.set(12, 40, 12);
    addToScene(scene, dir);

    const shadowGenerator = createPcfDirectionalShadowGenerator(engine, dir, { mapSize: 1024, bias: 5e-4 });
    dir.shadowGenerator = shadowGenerator;

    const carrotTex = await loadTexture2D(engine, '../../../../assets/textures/carrot.jpg');

    const coneMat = createStandardMaterial();
    coneMat.diffuseTexture = carrotTex;
    coneMat.backFaceCulling = false;

    const groundMat = createStandardMaterial();
    groundMat.diffuseColor = [0.24, 0.25, 0.28];
    groundMat.specularColor = [0, 0, 0];

    const wallMat = createStandardMaterial();
    wallMat.diffuseColor = [0.24, 0.25, 0.28];
    wallMat.specularColor = [0, 0, 0];
    wallMat.alpha = 0.6;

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

    const hknp = await HavokPhysics();
    const world = createHavokWorld(scene, hknp, { x: 0, y: -9.81, z: 0 });

    const allBodies = [];

    // Static boxes are built from a unit cube, so the BOX collider size is passed explicitly
    // via `extents` (node scaling is not synced).
    function createStaticBox(def, material) {
        const box = createBox(engine, 1);
        box.scaling.set(def.size[0], def.size[1], def.size[2]);
        box.position.set(def.pos[0], def.pos[1], def.pos[2]);
        box.material = material;
        box.receiveShadows = true;
        addToScene(scene, box);
        const agg = createPhysicsAggregate(world, box, PhysicsShapeType.BOX, {
            mass: 0, friction: 0.5, restitution: 0.1,
            extents: { x: def.size[0], y: def.size[1], z: def.size[2] },
        });
        allBodies.push(agg.body);
    }

    createStaticBox(GROUND, groundMat);
    for (const wall of WALLS) createStaticBox(wall, wallMat);

    // Cone geometry (carrot): tip radius 0.1, base radius 1, height 4.
    const coneOpts = {
        diameterTop: 2 * CONE_TOP_RADIUS,
        diameterBottom: 2 * CONE_RADIUS,
        height: 2 * CONE_HALF_HEIGHT,
        tessellation: 20,
    };

    // One convex-hull shape built from a template cone is shared by every body.
    const templateCone = createCylinder(engine, coneOpts);
    const coneShape = createPhysicsShape(world, { type: PhysicsShapeType.CONVEX_HULL, mesh: templateCone });

    const cones = [];
    const casterMeshes = [];
    for (let i = 0; i < CONE_COUNT; i++) {
        const mesh = createCylinder(engine, coneOpts);
        const p = spawnPosition();
        mesh.position.set(p.x, p.y, p.z);
        const q = randomQuaternion();
        mesh.rotationQuaternion.set(q.x, q.y, q.z, q.w);
        mesh.material = coneMat;
        mesh.receiveShadows = true;
        addToScene(scene, mesh);
        const agg = createPhysicsAggregate(world, mesh, PhysicsShapeType.CONVEX_HULL, {
            mass: 1, friction: 0.4, restitution: 0.2, shape: coneShape,
        });
        cones.push({ mesh, body: agg.body });
        casterMeshes.push(mesh);
        allBodies.push(agg.body);
    }

    setShadowTaskCasterMeshes(shadowGenerator, casterMeshes);

    // Recycle cones that fall below the floor.
    onBeforeRender(scene, () => {
        for (const cone of cones) {
            if (cone.mesh.position.y < -10) {
                const p = spawnPosition();
                const q = randomQuaternion();
                setPhysicsBodyPreStep(cone.body, true);
                cone.mesh.position.set(p.x, p.y, p.z);
                cone.mesh.rotationQuaternion.set(q.x, q.y, q.z, q.w);
                setPhysicsBodyLinearVelocity(world, cone.body, { x: 0, y: 0, z: 0 });
                setPhysicsBodyAngularVelocity(world, cone.body, { x: 0, y: 0, z: 0 });
            }
        }
    });

    const viewer = createPhysicsViewer(scene, world);
    // Off by default: the white debug lines hide the textured bodies (W toggles).
    let showWireframe = false;
    if (showWireframe) for (const body of allBodies) showPhysicsBody(viewer, body);

    window.addEventListener('keydown', (e) => {
        if (e.repeat) return;
        if (e.code === 'KeyW' || e.key === 'w' || e.key === 'W') {
            showWireframe = !showWireframe;
            for (const body of allBodies) {
                if (showWireframe) showPhysicsBody(viewer, body);
                else hidePhysicsBody(viewer, body);
            }
            const hint = document.getElementById('hint');
            if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
        }
    });

    await registerSceneWithShadowSupport(scene);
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
