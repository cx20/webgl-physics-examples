import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';

import { loadWasmModuleAsync } from "https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js";

const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

loadWasmModuleAsync(
    'Ammo',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.js',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.wasm',
    init);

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
        _drawWireBox(app, new pc.Vec3(-h.x, -h.y, -h.z), new pc.Vec3( h.x,  h.y,  h.z), color, mat);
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

// The ground shows the frog as in the Babylon.js reference: head to the left, seen from the
// camera. PlayCanvas' box maps the picture upright on the top face (top edge away from the camera),
// so the ground gets a box mesh of its own with the UVs of the top face (normal +y) turned a
// quarter turn.
function createFrogGroundMesh(device) {
    const geometry = new pc.BoxGeometry();
    const normals = geometry.normals;
    const uvs = geometry.uvs;
    for (let i = 0; i < normals.length / 3; i++) {
        if (normals[i * 3 + 1] < 0.5) continue;
        const u = uvs[i * 2];
        uvs[i * 2] = 1 - uvs[i * 2 + 1];
        uvs[i * 2 + 1] = u;
    }
    return pc.Mesh.fromGeometry(device, geometry);
}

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

    app.scene.ambientLight = new pc.Color(0.2, 0.2, 0.2);

    function createTextureMaterial() {
        let material = new pc.StandardMaterial();
        material.diffuseMap = getTexture();
        material.update()

        return material;
    }
    
    function getTexture() {
        let texture = new pc.Texture(app.graphicsDevice, {
            width: 256,
            height: 256
        });
        let img = new Image();
        img.onload = function() {
            texture.minFilter = pc.FILTER_LINEAR;
            texture.magFilter = pc.FILTER_LINEAR;
            texture.addressU = pc.ADDRESS_CLAMP_TO_EDGE;
            texture.addressV = pc.ADDRESS_CLAMP_TO_EDGE;
            texture.setSource(img);
        };
        img.crossOrigin = "anonymous";
        img.src = "https://cx20.github.io/webgl-physics-examples/assets/textures/frog.jpg"; // frog.jpg
        return texture;
    }

    let textureMaterial = createTextureMaterial();

    let light = new pc.Entity("light");
    light.addComponent("light", {
        type: "directional",
        color: new pc.Color(1, 1, 1),
        castShadows: true,
        shadowResolution: 2048
    });
     //light.setLocalEulerAngles(45, 30, 0);
    light.setLocalEulerAngles(45, 45, 45);
    app.root.addChild(light);

    let camera = new pc.Entity("camera");
    camera.addComponent("camera", {
        clearColor: new pc.Color(1, 1, 1),
        fov: 45.84,
        farClip: 1000
    });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Fixed reference view: eye (0, 2, 20) looking at the origin.
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 2, 20));

    let box = new pc.Entity("box");
    box.setLocalPosition(0, 10, 0);
    // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
    // this right-handed frame, the angle about x is negative.
    box.setLocalRotation(-0.0868241, 0.0075961, 0.0868241, 0.9924039);
    box.addComponent("collision", { type: "box", halfExtents: [2.5, 2.5, 2.5] });
    // Materials as in the reference; the mass is the rigidbody default of 1. Bullet multiplies the two
    // bodies' values.
    box.addComponent("rigidbody", { type: "dynamic", friction: 0.2, restitution: 0.5 });
    let boxModel = new pc.Entity("boxModel");
    boxModel.setLocalScale(5, 5, 5);
    boxModel.addComponent("model", { type: "box", material: textureMaterial });
    box.addChild(boxModel);
    app.root.addChild(box);

    // The reference's 20 x 0.1 x 20 slab centred at y = -2.
    let floor = new pc.Entity("floor");
    floor.setLocalPosition(0, -2, 0);
    floor.addComponent("collision", { type: "box", halfExtents: [10, 0.05, 10] });
    floor.addComponent("rigidbody", { type: "static", friction: 0.1, restitution: 0.1 });
    let floorModel = new pc.Entity("floorModel");
    floorModel.setLocalScale(20, 0.1, 20);
    floorModel.addComponent("render", {
        meshInstances: [new pc.MeshInstance(createFrogGroundMesh(app.graphicsDevice), textureMaterial)]
    });
    floor.addChild(floorModel);
    app.root.addChild(floor);

    const debugEntities = [box, floor];
    app.on('update', function () {
        if (showWireframe) drawPhysicsDebug(app, debugEntities);
    });

}
