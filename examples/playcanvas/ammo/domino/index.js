import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { loadWasmModuleAsync } from "https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js";

const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

// ‥‥‥‥‥‥‥‥‥‥‥‥‥□□□
// ‥‥‥‥‥‥〓〓〓〓〓‥‥□□□
// ‥‥‥‥‥〓〓〓〓〓〓〓〓〓□□
// ‥‥‥‥‥■■■□□■□‥■■■
// ‥‥‥‥■□■□□□■□□■■■
// ‥‥‥‥■□■■□□□■□□□■
// ‥‥‥‥■■□□□□■■■■■‥
// ‥‥‥‥‥‥□□□□□□□■‥‥
// ‥‥■■■■■〓■■■〓■‥‥‥
// ‥■■■■■■■〓■■■〓‥‥■
// □□■■■■■■〓〓〓〓〓‥‥■
// □□□‥〓〓■〓〓□〓〓□〓■■
// ‥□‥■〓〓〓〓〓〓〓〓〓〓■■
// ‥‥■■■〓〓〓〓〓〓〓〓〓■■
// ‥■■■〓〓〓〓〓〓〓‥‥‥‥‥
// ‥■‥‥〓〓〓〓‥‥‥‥‥‥‥‥
let dataSet = [
    "無","無","無","無","無","無","無","無","無","無","無","無","無","肌","肌","肌",
    "無","無","無","無","無","無","赤","赤","赤","赤","赤","無","無","肌","肌","肌",
    "無","無","無","無","無","赤","赤","赤","赤","赤","赤","赤","赤","赤","肌","肌",
    "無","無","無","無","無","茶","茶","茶","肌","肌","茶","肌","無","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","肌","肌","肌","茶","肌","肌","赤","赤","赤",
    "無","無","無","無","茶","肌","茶","茶","肌","肌","肌","茶","肌","肌","肌","赤",
    "無","無","無","無","茶","茶","肌","肌","肌","肌","茶","茶","茶","茶","赤","無",
    "無","無","無","無","無","無","肌","肌","肌","肌","肌","肌","肌","赤","無","無",
    "無","無","赤","赤","赤","赤","赤","青","赤","赤","赤","青","赤","無","無","無",
    "無","赤","赤","赤","赤","赤","赤","赤","青","赤","赤","赤","青","無","無","茶",
    "肌","肌","赤","赤","赤","赤","赤","赤","青","青","青","青","青","無","無","茶",
    "肌","肌","肌","無","青","青","赤","青","青","黄","青","青","黄","青","茶","茶",
    "無","肌","無","茶","青","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","無","茶","茶","茶","青","青","青","青","青","青","青","青","青","茶","茶",
    "無","茶","茶","茶","青","青","青","青","青","青","青","無","無","無","無","無",
    "無","茶","無","無","青","青","青","青","無","無","無","無","無","無","無","無"
];


// ***********    Initialize app   *******************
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

function init() {
    // create a few materials for our objects
    let black  = createMaterial(new pc.Color( 0xdc/0xff, 0xaa/0xff, 0x6b/0xff ));
    let white  = createMaterial(new pc.Color( 0xff/0xff, 0xff/0xff, 0xff/0xff ));
    let beige  = createMaterial(new pc.Color( 0xff/0xff, 0xcc/0xff, 0xcc/0xff ));
    let brown  = createMaterial(new pc.Color( 0x80/0xff, 0x00/0xff, 0x00/0xff ));
    let red    = createMaterial(new pc.Color( 0xff/0xff, 0x00/0xff, 0x00/0xff ));
    let yellow = createMaterial(new pc.Color( 0xff/0xff, 0xff/0xff, 0x00/0xff ));
    let green  = createMaterial(new pc.Color( 0x00/0xff, 0xff/0xff, 0x00/0xff ));
    let ltblue = createMaterial(new pc.Color( 0x00/0xff, 0xff/0xff, 0xff/0xff ));
    let blue   = createMaterial(new pc.Color( 0x00/0xff, 0x00/0xff, 0xff/0xff ));
    let purple = createMaterial(new pc.Color( 0x80/0xff, 0x00/0xff, 0x80/0xff ));

    function getRgbColor( c )
    {
        let colorHash = {
            "無":black,   // 0x000000,
            "白":white,   // 0xffffff,
            "肌":beige,   // 0xffcccc,
            "茶":brown,   // 0x800000,
            "赤":red,     // 0xff0000,
            "黄":yellow,  // 0xffff00,
            "緑":green,   // 0x00ff00,
            "水":ltblue,  // 0x00ffff,
            "青":blue,    // 0x0000ff,
            "紫":purple   // 0x800080
        };
        return colorHash[ c ];
    }

    let canvas = document.getElementById("c");

    let app = new pc.Application(canvas);
    app.start();

    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.graphicsDevice.maxPixelRatio = window.devicePixelRatio; // the default, 1, is blurry on a phone
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    window.addEventListener('resize', () => app.resizeCanvas(canvas.width, canvas.height));

    // Lights: the reference has a hemispheric light from above (black ground colour) and a directional
    // light travelling down and away from the camera ((0, -1, 0.5) in Babylon's left-handed frame), and
    // no shadows. Babylon multiplies the colour by the sum of the two and clamps afterwards, so a face
    // turned up shows the colour x 1.89 (a pale tint), the faces turned to the camera x 0.95 and the
    // sides x 0.5. An ambient light of 0.5 and a light of 0.5 from straight above stand in for the
    // hemispheric one. PlayCanvas takes the ambient colour as sRGB; 0.735 is 0.5 in linear light.
    app.scene.ambientLight = new pc.Color(0.735, 0.735, 0.735);
    const lightUp = new pc.Entity('lightUp');
    lightUp.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), intensity: 0.5, castShadows: false });
    app.root.addChild(lightUp); // a directional light shines along the entity's -Y: straight down
    const light = new pc.Entity('light');
    light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), castShadows: false });
    light.setLocalEulerAngles(Math.atan2(0.5, 1) * 180 / Math.PI, 0, 0); // shines along (0, -1, -0.5)
    app.root.addChild(light);

    function createMaterial (color) {
        var material = new pc.StandardMaterial();
        material.diffuse = color;
        material.update()
        return material;
    }

    // Grass ground and football pushers, as in the reference: both show their picture as it is
    // (the reference ground is not lit, its footballs are emissive white).
    function createTextureMaterial(url, tiling) {
        const material = new pc.StandardMaterial();
        material.useLighting = false;
        app.assets.loadFromUrl(url, "texture", function (err, asset) {
            if (err) { console.error(err); return; }
            asset.resource.addressU = asset.resource.addressV = pc.ADDRESS_REPEAT;
            material.diffuseMap = asset.resource;
            if (tiling) material.diffuseMapTiling = new pc.Vec2(tiling, tiling);
            material.update();
        });
        material.update();
        return material;
    }

    // The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
    // y = -2 (2 x 2 tiles), 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, and a football
    // (diameter 1.5) above the first piece of each row. Materials as in the reference: ground friction 1 /
    // restitution 1, the dominoes and the balls Babylon's defaults (0.2 / 0.2); every piece weighs 1.
    let floor = new pc.Entity("floor");
    floor.setLocalPosition(0, -2, 0);
    floor.addComponent("collision", { type: "box", halfExtents: [20, 0.2, 20] });
    floor.addComponent("rigidbody", { type: "static", friction: 1.0, restitution: 1.0 });
    let floorModel = new pc.Entity("floorModel");
    floorModel.setLocalScale(40, 0.4, 40);
    floorModel.addComponent("model", { type: "box", material: createTextureMaterial("../../../../assets/textures/grass.jpg", 2) });
    floor.addChild(floorModel);
    app.root.addChild(floor);

    let camera = new pc.Entity("camera");
    camera.addComponent("camera", {
        clearColor: new pc.Color(0.2, 0.2, 0.3),
        fov: 45.84,
        farClip: 300
    });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 10, 30)); // reference view: eye (0, 10, 30) -> origin

    let domino = new pc.Entity("domino");
    domino.addComponent("collision", { type: "box", halfExtents: [0.1, 0.9, 0.75] });
    domino.addComponent("rigidbody", { type: "dynamic", mass: 1, friction: 0.2, restitution: 0.2 });
    let dominoModel = new pc.Entity("dominoModel");
    dominoModel.setLocalScale(0.2, 1.8, 1.5);
    dominoModel.addComponent("model", { type: "box", material: red });
    domino.addChild(dominoModel);

    let boxTemplate = new pc.Entity("boxTemplate");
    boxTemplate.addComponent("rigidbody", { type: "dynamic", mass: 1, friction: 0.2, restitution: 0.2 });
    boxTemplate.addComponent("collision", { type: "sphere", radius: 0.75 });
    let boxTemplateModel = new pc.Entity("boxTemplateModel");
    boxTemplateModel.setLocalScale(1.5, 1.5, 1.5);
    boxTemplateModel.addComponent("model", { type: "sphere", material: createTextureMaterial("../../../../assets/textures/football.png") });
    boxTemplate.addChild(boxTemplateModel);

    const debugEntities = [floor];

    for (let row = 0; row < 16; row++) {
        for (let col = 0; col < 16; col++) {
            let clone = domino.clone();
            clone.children[0].model.material = getRgbColor(dataSet[col + (15 - row) * 16]);
            clone.setLocalPosition(-10 + col * 1.5, -1.8 + 0.9, 15 - row * 1.8);
            app.root.addChild(clone);
            // Never put a piece to sleep (DISABLE_DEACTIVATION), as Babylon's AmmoJSPlugin does.
            clone.rigidbody.body.setActivationState(4);
            debugEntities.push(clone);
        }
    }

    for (let row = 0; row < 16; row++) {
        let clone = boxTemplate.clone();
        clone.setLocalPosition(-10.5, 1.0 + Math.random() * 0.1, 15 - row * 1.8);
        app.root.addChild(clone);
        clone.rigidbody.body.setActivationState(4);
        debugEntities.push(clone);
    }

    app.on('update', function () {
        if (showWireframe) drawPhysicsDebug(app, debugEntities);
    });
}