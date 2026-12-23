let engine;
let scene;
let canvas;
let showWireframe = true;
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
    engine = new BABYLON.Engine(canvas, true, { adaptToDeviceRatio: true });
    window.addEventListener('resize', function () {
        engine.resize();
    });

    scene = createScene();

    engine.runRenderLoop(function () {
        scene.render();
    });
}

const createScene = function() {
    scene = new BABYLON.Scene(engine);

    // Same view as the Havok reference: the whole drop (and the duck's tumble) stays in frame.
    const camera = new BABYLON.ArcRotateCamera("Camera", -Math.PI / 2, Math.PI/3, 18, new BABYLON.Vector3(0, 5, 0), scene);
    camera.attachControl(canvas);

    const importPromise = BABYLON.SceneLoader.ImportMeshAsync(null, "https://rawcdn.githack.com/cx20/gltf-test/1f6515ce/sampleModels/Duck/glTF/", "Duck.gltf", scene);
    importPromise.then(function (result) {
    scene.enablePhysics(new BABYLON.Vector3(0, -9.81, 0), new BABYLON.CannonJSPlugin());
    setupPhysicsDebugWireframe(scene);
        scene.getPhysicsEngine().setTimeStep(1 / 30);
        
        scene.forceShowBoundingBoxes = true;

        var light = new BABYLON.HemisphericLight("light", new BABYLON.Vector3(0, 1, 0), scene);
        light.intensity = 0.7;

        // 20 x 20 ground with its top at y = 0, as in the Havok reference. A thin box rather than a
        // zero-thickness ground mesh, so the legacy box impostor has a volume.
        const ground = BABYLON.MeshBuilder.CreateBox('ground', {width: 20, height: 0.2, depth: 20}, scene);
        ground.position.y = -0.1;
        ground.physicsImpostor = new BABYLON.PhysicsImpostor(ground, BABYLON.PhysicsImpostor.BoxImpostor, {mass: 0, friction: 0.5, restitution: 0.0}, scene);
        
        const mesh = result.meshes[0];
        mesh.position.y = 10;

        // The glTF root has no geometry, so an impostor on it would be a zero-size box: the duck
        // would have no collision volume and could come to rest inside the ground. Wrap it in an
        // invisible box sized to its bounds and give the physics body to that box instead.
        const boundingInfo = mesh.getHierarchyBoundingVectors();
        const meshParent = BABYLON.MeshBuilder.CreateBox("center", {width: 1.5, height: 1.5, depth: 1.0}, scene);
        meshParent.isVisible = false;
        meshParent.position = BABYLON.Vector3.Center(boundingInfo.min, boundingInfo.max);
        mesh.setParent(meshParent);
        // Start with a slight tilt (euler 8, 0, 10 deg) and a spin, as in the Havok reference.
        meshParent.rotationQuaternion = BABYLON.Quaternion.FromEulerAngles(8 * Math.PI / 180, 0, 10 * Math.PI / 180);
        meshParent.physicsImpostor = new BABYLON.PhysicsImpostor(meshParent, BABYLON.PhysicsImpostor.BoxImpostor, {mass: 1, friction: 0.5, restitution: 0.0}, scene);
        meshParent.physicsImpostor.setAngularVelocity(new BABYLON.Vector3(0, 0, 4.5));

    
        //When click event is raised
        window.addEventListener("click", function () {
            const pickResult = scene.pick(scene.pointerX, scene.pointerY);
            meshParent.physicsImpostor.setLinearVelocity(new BABYLON.Vector3(0,10,0));
        })
    });
        
    return scene;
}

init();
