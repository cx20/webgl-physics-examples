import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { loadWasmModuleAsync } from "https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js";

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

function drawPhysicsDebug(app, entities) {
    for (const entity of entities) {
        const col = entity.collision;
        if (!col || col.type !== 'box') continue;
        const isDynamic = entity.rigidbody?.type === pc.BODYTYPE_DYNAMIC;
        const color = isDynamic ? _DBG_COLOR_DYNAMIC : _DBG_COLOR_STATIC;
        const mat = new pc.Mat4().setTRS(entity.getPosition(), entity.getRotation(), pc.Vec3.ONE);
        const h = col.halfExtents;
        _drawWireBox(app, new pc.Vec3(-h.x, -h.y, -h.z), new pc.Vec3(h.x, h.y, h.z), color, mat);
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
    init);

function init() {
    let canvas = document.getElementById("c");

    let app = new pc.Application(canvas);
    app.start();

    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.graphicsDevice.maxPixelRatio = window.devicePixelRatio; // the default, 1, is blurry on a phone
    app.setCanvasResolution(pc.RESOLUTION_AUTO);

    window.addEventListener("resize", function () {
        app.resizeCanvas(canvas.width, canvas.height);
    });

    // Lights: the reference has one hemispheric light from straight above (intensity 0.7, black ground
    // colour) on white materials, i.e. 0.7 on a face turned up and 0.35 on a vertical one. PlayCanvas
    // has no hemispheric light: an ambient term and a directional light pointing straight down stand
    // in for it. PlayCanvas adds them up in linear space after converting each from gamma space, so
    // the directional light is 0.626 = (0.7^2.2 - 0.35^2.2)^(1 / 2.2): the ground shows the reference's 180.
    app.scene.ambientLight = new pc.Color(0.35, 0.35, 0.35);

    function createColorMaterial(color) {
        var material = new pc.StandardMaterial();
        material.diffuse = color;
        material.update()
        return material;
    }

    function createTextureMaterial(imageFile) {
        let material = new pc.StandardMaterial();
        material.diffuseMap = getTexture(imageFile);
        material.update()

        return material;
    }
    
    function getTexture(imageFile) {
        let texture = new pc.Texture(app.graphicsDevice);
        let img = new Image();
        img.onload = function() {
            texture.minFilter = pc.FILTER_LINEAR;
            texture.magFilter = pc.FILTER_LINEAR;
            texture.addressU = pc.ADDRESS_CLAMP_TO_EDGE;
            texture.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
            texture.setSource(img);
        };
        img.crossOrigin = "anonymous";
        img.src = imageFile;
        return texture;
    }

    let whiteMaterial = createColorMaterial(new pc.Color(1, 1, 1)); // the reference ground is white, see the lights

    let light = new pc.Entity("light");
    light.addComponent("light", {
        type: "directional",
        color: new pc.Color(1, 1, 1),
        intensity: 0.626
    });
    light.setLocalEulerAngles(0, 0, 0); // shines along -Y
    app.root.addChild(light);

    let camera = new pc.Entity("camera");
    camera.addComponent("camera", {
        clearColor: new pc.Color(0.2, 0.2, 0.3),
        fov: 45.84,
        farClip: 100
    });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Reference view: radius 18 around (0, 5, 0), 60 deg from the vertical.
    cc.reset(new pc.Vec3(0, 5, 0), new pc.Vec3(0, 14, 15.59));

    let duckBody = new pc.Entity("duckBody");
    let url =  'https://rawcdn.githack.com/cx20/gltf-test/5465cc37/sampleModels/Duck/glTF/Duck.gltf';
    let filename = url.split('/').pop();
    app.assets.loadFromUrlAndFilename(url, filename, "container", function (err, asset) {
        var resource = asset.resource;
        let duckModel = new pc.Entity('duckModel');
        duckModel.addComponent('model', {
            type: "asset",
            asset: resource.model
        });
        let aabb = duckModel.model.meshInstances[0].aabb;
        let center = aabb.center;
        // The reference's 1.5 x 1.5 x 1.0 box collider around the centre of the bounding box.
        let half = new pc.Vec3(0.75, 0.75, 0.5);
        duckModel.setLocalPosition(-center.x, -center.y, -center.z);
        duckBody.setLocalPosition(0, 10, 0);
        duckBody.addComponent("collision", { type: "box", halfExtents: [half.x, half.y, half.z] });
        duckBody.addComponent("rigidbody", { type: "dynamic", friction: 0.5, restitution: 0 });
        duckBody.addChild(duckModel);

        // Start with a slight tilt (euler 8, 0, 10 deg) and a spin, as in the reference.
        duckBody.setLocalEulerAngles(8, 0, 10);
        app.root.addChild(duckBody);
        duckBody.rigidbody.angularVelocity = new pc.Vec3(0, 0, 4.5);
    });

    let floor = new pc.Entity("floor");
    floor.setLocalPosition(0, -0.1, 0);
    floor.addComponent("collision", { type: "box", halfExtents: [10, 0.1, 10] });
    floor.addComponent("rigidbody", { type: "static", friction: 0.5, restitution: 0 });
    let floorModel = new pc.Entity("floorModel");
    floorModel.setLocalScale(20, 0.2, 20);
    floorModel.addComponent("model", { type: "box", material: whiteMaterial });
    floor.addChild(floorModel);
    app.root.addChild(floor);

    const debugEntities = [duckBody, floor];

    app.on("update", function (dt) {
        if (showWireframe) drawPhysicsDebug(app, debugEntities);
    });
}
