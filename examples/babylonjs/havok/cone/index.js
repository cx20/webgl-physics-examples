const HAVOK_WASM_URL = 'https://cx20.github.io/gltf-test/libs/babylonjs/dev/HavokPhysics.wasm';
let engine;
let scene;
let canvas;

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
// Off by default: the white debug lines hide the textured bodies (W toggles).
let showWireframe = false;
let physicsViewer = null;
const trackedBodies = [];
const trackedImpostors = [];

function setupPhysicsDebugWireframe(scene) {
    if (!BABYLON.Debug || !BABYLON.Debug.PhysicsViewer) {
        return;
    }

    physicsViewer = new BABYLON.Debug.PhysicsViewer(scene);
    const seenImpostors = new WeakSet();
    const seenBodies = new WeakSet();

    scene.registerBeforeRender(function () {
        scene.meshes.forEach(function (mesh) {
            if (!mesh) {
                return;
            }

            if (mesh.physicsImpostor && !seenImpostors.has(mesh.physicsImpostor) && physicsViewer.showImpostor) {
                seenImpostors.add(mesh.physicsImpostor);
                trackedImpostors.push({ impostor: mesh.physicsImpostor, mesh: mesh });
                if (showWireframe) {
                    physicsViewer.showImpostor(mesh.physicsImpostor, mesh);
                }
            }

            if (mesh.physicsBody && !seenBodies.has(mesh.physicsBody) && physicsViewer.showBody) {
                seenBodies.add(mesh.physicsBody);
                trackedBodies.push(mesh.physicsBody);
                if (showWireframe) {
                    physicsViewer.showBody(mesh.physicsBody);
                }
            }
        });
    });
}

function setWireframeVisible(visible) {
    if (showWireframe === visible) {
        return;
    }
    showWireframe = visible;
    if (physicsViewer) {
        if (visible) {
            for (const body of trackedBodies) {
                physicsViewer.showBody(body);
            }
            for (const entry of trackedImpostors) {
                physicsViewer.showImpostor(entry.impostor, entry.mesh);
            }
        } else {
            for (const body of trackedBodies) {
                physicsViewer.hideBody(body);
            }
            for (const entry of trackedImpostors) {
                physicsViewer.hideImpostor(entry.impostor);
            }
        }
    }
    const hint = document.getElementById('hint');
    if (hint) {
        hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
    }
}

window.addEventListener('keydown', function (e) {
    if (e.repeat) {
        return;
    }
    if (e.code === 'KeyW' || e.key === 'w' || e.key === 'W') {
        setWireframeVisible(!showWireframe);
    }
});
async function init() {
    canvas = document.querySelector("#c");
    globalThis.HK = await HavokPhysics({
        locateFile: function (path) {
            if (path && path.endsWith('.wasm')) {
                return HAVOK_WASM_URL;
            }
            return path;
        }
    });

    engine = new BABYLON.Engine(canvas, true, { adaptToDeviceRatio: true });
    globalThis.engine = engine;

    scene = createScene();
    globalThis.scene = scene;

    engine.runRenderLoop(function() {
        scene.render();
    });

    window.addEventListener('resize', function() {
        engine.resize();
    });
}

function createScene() {
    const scene = new BABYLON.Scene(engine);
    scene.enablePhysics(new BABYLON.Vector3(0, -9.81, 0), new BABYLON.HavokPlugin());
    setupPhysicsDebugWireframe(scene);
    scene.clearColor = new BABYLON.Color4(0.24, 0.25, 0.28, 1.0);

    // Fixed view shared by the cone cells: eye (18, 20, 30) looking at the origin, 60 degree FOV.
    const camera = new BABYLON.ArcRotateCamera("camera", 0, 0, 10, BABYLON.Vector3.Zero(), scene);
    camera.setPosition(new BABYLON.Vector3(18, 20, 30));
    camera.setTarget(BABYLON.Vector3.Zero());
    camera.fov = 60 * Math.PI / 180;
    camera.minZ = 0.1;
    camera.maxZ = 1000;
    camera.attachControl(canvas, true);
    camera.lowerRadiusLimit = 4;
    camera.upperRadiusLimit = 100;

    const hemiLight = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(1, 1, 0), scene);
    hemiLight.intensity = 0.8;

    const dirLight = new BABYLON.DirectionalLight("dir", new BABYLON.Vector3(-0.4, -1.0, -0.3), scene);
    dirLight.position = new BABYLON.Vector3(12, 40, 12);
    dirLight.intensity = 1.2;

    const shadow = new BABYLON.ShadowGenerator(1024, dirLight);
    shadow.usePercentageCloserFiltering = true;
    shadow.bias = 0.0005;
    shadow.normalBias = 0.02;

    const coneTex = new BABYLON.Texture("../../../../assets/textures/carrot.jpg", scene);
    const coneMat = new BABYLON.StandardMaterial("coneMat", scene);
    coneMat.diffuseTexture = coneTex;
    coneMat.backFaceCulling = false;

    const groundMat = new BABYLON.StandardMaterial("groundMat", scene);
    groundMat.diffuseColor = new BABYLON.Color3(0.24, 0.25, 0.28);
    groundMat.specularColor = BABYLON.Color3.Black();

    const wallMat = new BABYLON.StandardMaterial("wallMat", scene);
    wallMat.diffuseColor = new BABYLON.Color3(0.24, 0.25, 0.28);
    wallMat.specularColor = BABYLON.Color3.Black();
    wallMat.alpha = 0.6;

    function createStaticBox(name, def, material) {
        const box = BABYLON.MeshBuilder.CreateBox(name, {
            width: def.size[0], height: def.size[1], depth: def.size[2]
        }, scene);
        box.position.set(def.pos[0], def.pos[1], def.pos[2]);
        box.material = material;
        box.receiveShadows = true;
        box.aggregate = new BABYLON.PhysicsAggregate(
            box,
            BABYLON.PhysicsShapeType.BOX,
            { mass: 0, friction: 0.5, restitution: 0.1 },
            scene
        );
        return box;
    }

    createStaticBox("ground", GROUND, groundMat);
    WALLS.forEach((wall, i) => createStaticBox("wall" + i, wall, wallMat));

    // Base cone mesh (invisible, used as clone template): tip radius 0.1, base radius 1, height 4.
    const baseCone = BABYLON.MeshBuilder.CreateCylinder("baseCone", {
        diameterTop: 2 * CONE_TOP_RADIUS,
        diameterBottom: 2 * CONE_RADIUS,
        height: 2 * CONE_HALF_HEIGHT,
        tessellation: 20
    }, scene);
    baseCone.material = coneMat;
    baseCone.isVisible = false;

    // Spawn inside the container footprint, well above it.
    function randomSpawn() {
        return [-3.5 + Math.random() * 7, 20 + Math.random() * 10, -3.5 + Math.random() * 7];
    }

    const cones = [];

    for (let i = 0; i < CONE_COUNT; i++) {
        const mesh = baseCone.clone("cone" + i);
        const [x, y, z] = randomSpawn();

        mesh.position.set(x, y, z);
        mesh.rotationQuaternion = BABYLON.Quaternion.RotationYawPitchRoll(
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2,
            Math.random() * Math.PI * 2
        );
        mesh.isVisible = true;
        mesh.receiveShadows = true;
        shadow.addShadowCaster(mesh, true);

        const agg = new BABYLON.PhysicsAggregate(
            mesh,
            BABYLON.PhysicsShapeType.CONVEX_HULL,
            { mass: 1, friction: 0.4, restitution: 0.2 },
            scene
        );

        cones.push({ mesh, agg });
    }

    scene.onBeforeRenderObservable.add(() => {
        for (const cone of cones) {
            if (cone.mesh.position.y < -10) {
                const [x, y, z] = randomSpawn();

                const body = cone.agg.body;
                body.disablePreStep = false;
                body.transformNode.position.set(x, y, z);
                body.transformNode.rotationQuaternion = BABYLON.Quaternion.RotationYawPitchRoll(
                    Math.random() * Math.PI * 2,
                    Math.random() * Math.PI * 2,
                    Math.random() * Math.PI * 2
                );
                body.setLinearVelocity(BABYLON.Vector3.Zero());
                body.setAngularVelocity(BABYLON.Vector3.Zero());
            }
        }

    });

    return scene;
}

init();
