let engine;
let scene;
let canvas;
const PHYSICS_SCALE = 1/10;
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
    engine = new BABYLON.Engine(canvas, true, { adaptToDeviceRatio: true });
    window.addEventListener('resize', function () {
        engine.resize();
    });

    scene = createScene();

    engine.runRenderLoop(function () {
        scene.render();
    });
};

const createScene = function() {

    scene = new BABYLON.Scene(engine);
    scene.enablePhysics(new BABYLON.Vector3(0, -9.81, 0), new BABYLON.CannonJSPlugin());
    setupPhysicsDebugWireframe(scene);
    scene.getPhysicsEngine().setTimeStep(scene.getAnimationRatio());
    // Cannon.js pushes overlapping bodies apart hard by default: soften the contacts, recover an
    // overlap over about 30 steps instead of 3 (the default) and add solver iterations, so the 150
    // balls spawning in the same region fall calmly instead of flying apart.
    const cannonWorld = scene.getPhysicsEngine().getPhysicsPlugin().world;
    if (cannonWorld) {
        cannonWorld.solver.iterations = 20;
        cannonWorld.defaultContactMaterial.contactEquationStiffness = 1e6;
        cannonWorld.defaultContactMaterial.contactEquationRelaxation = 30;
    }

    const camera = new BABYLON.ArcRotateCamera("Camera", 0.86, 1.37, 250, BABYLON.Vector3.Zero(), scene);
    camera.minZ /= 100; // TODO: If near is 1, the model is missing, so adjusted
    camera.setPosition(new BABYLON.Vector3(0, 20 * PHYSICS_SCALE, -300 * PHYSICS_SCALE));
    camera.attachControl(canvas, true);

    const mat = new BABYLON.StandardMaterial("ground", scene);
    const t = new BABYLON.Texture("../../../../assets/textures/grass.jpg", scene); // grass.jpg
    
    t.uScale = t.vScale = 2;
    mat.diffuseTexture = t;
    mat.specularColor = BABYLON.Color3.Black();
    const g = BABYLON.Mesh.CreateBox("ground", 400 * PHYSICS_SCALE, scene);
    g.position.y = -15 * PHYSICS_SCALE;
    g.scaling.y = 0.01;
    g.material = mat;
    g.physicsImpostor = new BABYLON.PhysicsImpostor(g, BABYLON.PhysicsImpostor.BoxImpostor, { mass: 0, friction: 0.4, restitution: 0.6 }, scene);

    // light
    const light1 = new BABYLON.DirectionalLight("dir01", new BABYLON.Vector3(0.2, -1.0, 0.2), scene);
    // Main light: shines away from the fixed camera (at -z), so the visible side of the balls is lit.
    const light2 = new BABYLON.DirectionalLight("dir02", new BABYLON.Vector3(-0.5, -0.5, 0.5), scene);    
    light1.intensity = 0.2;
    light2.intensity = 1.0;

    const matBoard = new BABYLON.StandardMaterial("board", scene);
    matBoard.emissiveColor = new BABYLON.Color3(0.5, 0.5, 0.5);
    matBoard.alpha = 0.5;
    for (let i = 0; i < 4; i++) {
        const board = BABYLON.Mesh.CreateBox("ground", 50 * PHYSICS_SCALE, scene);
        switch ( i ) 
        {
            case 0:
                board.position.y = 10 * PHYSICS_SCALE;
                board.position.x = 25 * PHYSICS_SCALE;
                board.scaling.x = 0.1;
                break;
            case 1:
                board.position.y = 10 * PHYSICS_SCALE;
                board.position.x = -25 * PHYSICS_SCALE;
                board.scaling.x = 0.1;
                break;
            case 2:
                board.position.y = 10 * PHYSICS_SCALE;
                board.position.z = 25 * PHYSICS_SCALE;
                board.scaling.z = 0.1;
                break;
            case 3:
                board.position.y = 10 * PHYSICS_SCALE;
                board.position.z = -25 * PHYSICS_SCALE;
                board.scaling.z = 0.1;
                break;
        }
        board.material = matBoard;
        board.physicsImpostor = new BABYLON.PhysicsImpostor(board, BABYLON.PhysicsImpostor.BoxImpostor, { mass: 0, friction: 0.4, restitution: 0.6 }, scene);
    }

    // Get a random number between two limits
    const randomNumber = function (min, max) {
        if (min == max) {
            return (min);
        }
        const random = Math.random();
        return ((random * (max - min)) + min);
    };

    let y = 50;
    const objects = [];
    const max = 150;

    // Creates arandom position above the ground
    const getPosition = function(y) {
        return new BABYLON.Vector3((randomNumber(-25,25) * PHYSICS_SCALE), (randomNumber(0, 100) + y) * PHYSICS_SCALE, (randomNumber(-25, 25) * PHYSICS_SCALE));
    };
    const dataSet = [
        {imageFile:"../../../../assets/textures/Basketball.jpg", scale:1.0}, // Basketball.jpg
        {imageFile:"../../../../assets/textures/BeachBall.jpg",  scale:0.9}, // BeachBall.jpg
        {imageFile:"../../../../assets/textures/Football.jpg",   scale:1.0}, // Football.jpg
        {imageFile:"../../../../assets/textures/Softball.jpg",   scale:0.3}, // Softball.jpg
        {imageFile:"../../../../assets/textures/TennisBall.jpg", scale:0.3}, // TennisBall.jpg
    ];

    const matSphere = [];
    for (let i = 0; i < dataSet.length; i++) {
        const imageFile = dataSet[i].imageFile;
        matSphere[i] = new BABYLON.StandardMaterial("boxmat", scene);
        matSphere[i].diffuseTexture = new BABYLON.Texture(imageFile, scene); // Football.png
        matSphere[i].specularColor = BABYLON.Color3.Black();
    }
    const shadowGenerator = new BABYLON.ShadowGenerator(1024, light1);

    // The spawn region is too dense for 150 balls, so random spawn points overlap. Havok
    // separates overlapping balls gently, but Cannon.js pushes them apart at tens of metres per
    // second and scatters them. Of up to 200 points in the same region, take the one that
    // overlaps the balls already there the least.
    const radii = [];
    const getFreePosition = function(y, radius) {
        let best = null;
        let bestOverlap = Infinity;
        for (let tries = 0; tries < 200 && bestOverlap > 0; tries++) {
            const p = getPosition(y);
            let overlap = 0;
            for (let i = 0; i < objects.length; i++) {
                overlap = Math.max(overlap, radii[i] + radius - BABYLON.Vector3.Distance(objects[i].position, p));
            }
            if (overlap < bestOverlap) {
                best = p;
                bestOverlap = overlap;
            }
        }
        return best;
    };
    
    // Creates
    for (let index = 0; index < max; index++) {

        const pos = Math.floor(Math.random() * dataSet.length);
        const scale = dataSet[pos].scale;
        const s = BABYLON.Mesh.CreateSphere("s", 30, 15 * scale * PHYSICS_SCALE, scene);
        s.position = getFreePosition(y, 15 * scale * PHYSICS_SCALE / 2);
        s.material = matSphere[pos];
        s.physicsImpostor = new BABYLON.PhysicsImpostor(s, BABYLON.PhysicsImpostor.SphereImpostor, { mass: 1, friction:0.4, restitution:0.8 }, scene);

        shadowGenerator.getShadowMap().renderList.push(s);
        shadowGenerator.useExponentialShadowMap  = true;
        g.receiveShadows = true;
        
        objects.push(s);
        radii.push(15 * scale * PHYSICS_SCALE / 2);

        y += 0.2; // per-ball stagger in pre-scale units, as in the Havok reference
    }
    scene.registerBeforeRender(function() {
        objects.forEach(function(obj, i) {
            if (obj.position.y < -100 * PHYSICS_SCALE) {
                obj.position = getFreePosition(100, radii[i]);
                obj.physicsImpostor.setLinearVelocity(new BABYLON.Vector3(0,0,0));
                obj.physicsImpostor.setAngularVelocity(new BABYLON.Vector3(0,0,0));
            }
        });
    });

    return scene;
};

init();
