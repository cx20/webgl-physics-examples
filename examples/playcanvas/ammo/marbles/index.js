import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { loadWasmModuleAsync } from "https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js";

const BASE_URL = "https://cx20.github.io/gltf-test";
const MARBLE_RADIUS = 1.0;
const HDR_URL = "https://cx20.github.io/gltf-test/textures/hdr/papermill_playcanvas_texture-tool.hdr";

const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

// Collider outlines are depth-tested, so a body hides the outlines behind it. They are drawn
// slightly outside the collider (_DBG_OUTSET) so the visible mesh does not swallow them.
const _DBG_OUTSET = 1.02;
const _DBG_BOX_EDGES = [0, 1, 1, 3, 3, 2, 2, 0, 4, 5, 5, 7, 7, 6, 6, 4, 0, 4, 1, 5, 2, 6, 3, 7];
// app.drawWireAlignedBox() is an empty stub in the release build of PlayCanvas, so the box is
// built from line segments.
function _drawWireBox(app, min, max, color, mat) {
    const corners = [];
    for (let i = 0; i < 8; i++) {
        const p = new pc.Vec3(
            (i & 1 ? max.x : min.x) * _DBG_OUTSET,
            (i & 2 ? max.y : min.y) * _DBG_OUTSET,
            (i & 4 ? max.z : min.z) * _DBG_OUTSET);
        corners.push(mat.transformPoint(p, p));
    }
    app.drawLines(_DBG_BOX_EDGES.map((i) => corners[i]), color, true);
}

function _drawWireSphere(app, pos, radius, color) {
    radius *= _DBG_OUTSET * 1.01;  // 16-gon rings: keeps their chords outside the round mesh
    const pts = [];
    const segs = 16;
    for (let axis = 0; axis < 3; axis++) {
        let prev = null;
        for (let i = 0; i <= segs; i++) {
            const t = (i / segs) * Math.PI * 2;
            const c = Math.cos(t) * radius;
            const s = Math.sin(t) * radius;
            let cur;
            if      (axis === 0) cur = new pc.Vec3(pos.x,     pos.y + c, pos.z + s);
            else if (axis === 1) cur = new pc.Vec3(pos.x + c, pos.y,     pos.z + s);
            else                 cur = new pc.Vec3(pos.x + c, pos.y + s, pos.z    );
            if (prev) { pts.push(prev); pts.push(cur); }
            prev = cur;
        }
    }
    app.drawLines(pts, pts.map(() => color), true);
}

function drawPhysicsDebug(app, entities) {
    for (const entity of entities) {
        const col = entity.collision;
        if (!col || !col.type) continue;
        const isDynamic = entity.rigidbody?.type === pc.BODYTYPE_DYNAMIC;
        const color = isDynamic ? _DBG_COLOR_DYNAMIC : _DBG_COLOR_STATIC;
        const mat = new pc.Mat4().setTRS(entity.getPosition(), entity.getRotation(), pc.Vec3.ONE);
        switch (col.type) {
            case 'box': {
                const h = col.halfExtents;
                _drawWireBox(app, new pc.Vec3(-h.x, -h.y, -h.z), new pc.Vec3(h.x, h.y, h.z), color, mat);
                break;
            }
            case 'sphere':
                _drawWireSphere(app, entity.getPosition(), col.radius, color);
                break;
        }
    }
}

let showWireframe = true;

// Registered at start-up rather than in init(), so a W press while Ammo is still loading is not lost.
window.addEventListener("keydown", function (event) {
    const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isWKey || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});

loadWasmModuleAsync(
    'Ammo',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.js',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.wasm',
    init
);

function init() {
    const canvas = document.getElementById("c");
    const app = new pc.Application(canvas);
    app.start();

    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.graphicsDevice.maxPixelRatio = window.devicePixelRatio; // the default, 1, is blurry on a phone
    app.setCanvasResolution(pc.RESOLUTION_AUTO);

    window.addEventListener("resize", function() {
        app.resizeCanvas(canvas.width, canvas.height);
    });

    app.scene.ambientLight = new pc.Color(0.7, 0.7, 0.7);
    app.scene.skyboxIntensity = 1.0;
    app.scene.skyboxMip = 0;

    app.assets.loadFromUrl(HDR_URL, "texture", function(err, asset) {
        if (err) {
            console.error("Failed to load HDR environment:", err);
            return;
        }

        const source = asset.resource;
        const skybox = pc.EnvLighting.generateSkyboxCubemap(source, 256);
        const envAtlas = pc.EnvLighting.generateAtlas(source);
        app.scene.setSkybox([skybox, envAtlas]);
        app.scene.envAtlas = envAtlas;
    });

    const light = new pc.Entity("light");
    light.addComponent("light", {
        type: "directional",
        color: new pc.Color(1, 1, 1),
        castShadows: true,
        shadowResolution: 2048,
        shadowBias: 0.3,
        normalOffsetBias: 0.02
    });
    light.setLocalEulerAngles(45, 45, 45);
    app.root.addChild(light);

    const camera = new pc.Entity("camera");
    camera.addComponent("camera", {
        clearColor: new pc.Color(0.17, 0.18, 0.22),
        nearClip: 0.01,
        farClip: 1000,
        fov: 45.84
    });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Reference view: 30 units from the origin, 60 deg from the vertical.
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(25.98, 15, 0));

    function createMaterial(color, opacity = 1.0) {
        const material = new pc.StandardMaterial();
        material.diffuse = color;
        material.opacity = opacity;
        material.blendType = opacity < 1.0 ? pc.BLEND_NORMAL : pc.BLEND_NONE;
        material.update();
        return material;
    }

    const floorMat = new pc.StandardMaterial();
    app.assets.loadFromUrl('../../../../assets/textures/grass.jpg', 'texture', (err, asset) => {
        if (err) { console.error(err); return; }
        asset.resource.addressU = asset.resource.addressV = pc.ADDRESS_REPEAT;
        floorMat.diffuseMap = asset.resource;
        floorMat.diffuseMapTiling = new pc.Vec2(2, 2);
        floorMat.update();
    });
    floorMat.update();

    const floor = new pc.Entity("floor");
    floor.setLocalPosition(0, -1.5, 0);
    floor.addComponent("collision", { type: "box", halfExtents: [20, 0.2, 20] });
    floor.addComponent("rigidbody", { type: "static", friction: 0.2, restitution: 0.3 });
    const floorModel = new pc.Entity("floorModel");
    floorModel.setLocalScale(40, 0.4, 40);
    floorModel.addComponent("model", { type: "box", material: floorMat, castShadows: false });
    floor.addChild(floorModel);
    app.root.addChild(floor);

    const staticDebugEntities = [floor];

    function randomRange(min, max) {
        return Math.random() * (max - min) + min;
    }

    function randomSpawn() {
        return new pc.Vec3(randomRange(-5, 5), randomRange(20, 40), randomRange(-5, 5));
    }

    function resetBody(entity) {
        const p = randomSpawn();
        entity.setLocalPosition(p.x, p.y, p.z);

        const eulerX = randomRange(0, 360);
        const eulerY = randomRange(0, 360);
        const eulerZ = randomRange(0, 360);
        entity.setLocalEulerAngles(eulerX, eulerY, eulerZ);

        entity.rigidbody.linearVelocity = pc.Vec3.ZERO;
        entity.rigidbody.angularVelocity = pc.Vec3.ZERO;
        entity.rigidbody.syncEntityToBody();
    }

    function collectSphereEntities(entity, output) {
        if (entity.name.indexOf("Sphere") !== -1 && (entity.render || entity.model)) {
            output.push(entity);
        }
        for (const child of entity.children) {
            collectSphereEntities(child, output);
        }
    }

    function enableShadows(entity) {
        if (entity.render) {
            entity.render.castShadows = true;
            entity.render.receiveShadows = true;
        }
        if (entity.model) {
            entity.model.castShadows = true;
            entity.model.receiveShadows = true;
        }
        for (const child of entity.children) {
            enableShadows(child);
        }
    }

    const marbles = [];
    const modelUrl = BASE_URL + "/tutorialModels/IridescenceMetallicSpheres/glTF/IridescenceMetallicSpheres.gltf";
    const filename = "IridescenceMetallicSpheres.gltf";

    app.assets.loadFromUrlAndFilename(modelUrl, filename, "container", function(err, asset) {
        if (err) {
            console.error(err);
            return;
        }

        const resource = asset.resource;
        const sourceRoot = resource.instantiateRenderEntity ?
            resource.instantiateRenderEntity() :
            resource.instantiateModelEntity();

        sourceRoot.enabled = false;
        app.root.addChild(sourceRoot);

        const sphereTemplates = [];
        collectSphereEntities(sourceRoot, sphereTemplates);

        if (sphereTemplates.length === 0) {
            console.warn("No sphere nodes were found in glTF.");
            return;
        }

        for (let i = 0; i < sphereTemplates.length; i++) {
            const source = sphereTemplates[i];
            // Start on the model's grid, jittered in x/z like the reference.
            const grid = source.getPosition().clone();
            const body = new pc.Entity("marbleBody" + i);
            body.addComponent("collision", { type: "sphere", radius: MARBLE_RADIUS });
            body.addComponent("rigidbody", {
                type: "dynamic",
                mass: 1,
                friction: 0.1,
                restitution: 0.3
            });

            const visual = source.clone();
            visual.enabled = true;
            visual.setLocalPosition(0, 0, 0);
            visual.setLocalEulerAngles(0, 0, 0);
            enableShadows(visual);

            body.addChild(visual);
            app.root.addChild(body);
            body.setLocalPosition(grid.x + Math.random(), grid.y, grid.z + Math.random());
            body.rigidbody.syncEntityToBody();
            marbles.push(body);
        }
    });

    app.on("update", function(dt) {
        if (showWireframe) {
            drawPhysicsDebug(app, staticDebugEntities);
            drawPhysicsDebug(app, marbles);
        }

        for (const marble of marbles) {
            if (marble.getPosition().y < -10) {
                resetBody(marble);
            }
        }
    });
}
