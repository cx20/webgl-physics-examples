import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { loadWasmModuleAsync } from "https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js";

const dataSet = [
    // width/height are the image's real pixel size (see getTexture).
    {imageFile:"../../../../assets/textures/Basketball.jpg", width:450, height:271, scale:1.0}, // Basketball.jpg
    {imageFile:"../../../../assets/textures/BeachBall.jpg",  width:400, height:200, scale:0.9}, // BeachBall.jpg
    {imageFile:"../../../../assets/textures/Football.jpg",   width:200, height:100, scale:1.0}, // Football.jpg
    {imageFile:"../../../../assets/textures/Softball.jpg",   width:400, height:200, scale:0.3}, // Softball.jpg
    {imageFile:"../../../../assets/textures/TennisBall.jpg", width:400, height:200, scale:0.3}, // TennisBall.jpg
];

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

    // Lights as in the reference: two directional lights and no ambient term, a weak one pointing
    // down ((0.2, -1, 0.2), intensity 0.2, which casts the shadows) and the main one travelling
    // down and away from the camera ((-0.5, -0.5, 0.5) in Babylon's left-handed frame, z mirrored
    // here). With Babylon's intensities PlayCanvas gives the reference's ground (0.77 x the grass).
    app.scene.ambientLight = new pc.Color(0, 0, 0);
    addDirectionalLight([0.2, -1, -0.2], 0.2, true);
    addDirectionalLight([-0.5, -0.5, -0.5], 1, false);

    // A directional light shines along its entity's -Y. lookAt() turns the entity's -Z to the
    // direction, and a quarter turn about its x axis then brings -Y there.
    function addDirectionalLight(dir, intensity, castShadows) {
        const light = new pc.Entity('light');
        light.addComponent('light', { type: 'directional', color: new pc.Color(1, 1, 1), intensity, castShadows, shadowResolution: 2048 });
        app.root.addChild(light);
        light.lookAt(dir[0], dir[1], dir[2]);
        light.rotateLocal(90, 0, 0);
    }

    function createColorMaterial(color) {
        var material = new pc.StandardMaterial();
        material.diffuse = color;
        material.update()
        return material;
    }

    // The reference boards are white, lit, emissive 0.5 and half transparent.
    function createTransparentMaterial(color) {
        var material = new pc.StandardMaterial();
        material.opacity = 0.5;
        material.blendType = pc.BLEND_NORMAL;
        material.diffuse = color;
        material.emissive = new pc.Color(0.5, 0.5, 0.5);
        material.update()
        return material;
    }

    function createTextureMaterial(imageFile, width, height, address = pc.ADDRESS_CLAMP_TO_EDGE) {
        let material = new pc.StandardMaterial();
        material.diffuseMap = getTexture(imageFile, width, height, address);
        material.update()

        return material;
    }
    
    function getTexture(imageFile, width, height, address) {
        // Pre-allocate at the EXACT image dimensions: if the texture is drawn before the image
        // arrives, setSource() uploads with texSubImage2D into this storage, so a different size
        // leaves the image squeezed into a corner (or fails with GL_INVALID_VALUE if it is larger).
        let texture = new pc.Texture(app.graphicsDevice, {
            width: width,
            height: height
        });
        let img = new Image();
        img.onload = function() {
            texture.minFilter = pc.FILTER_LINEAR;
            texture.magFilter = pc.FILTER_LINEAR;
            texture.addressU = address;
            texture.addressV = address;
            texture.setSource(img);
        };
        img.crossOrigin = "anonymous";
        img.src = imageFile;
        return texture;
    }

    //let textureMaterial = createTextureMaterial();

    let camera = new pc.Entity("camera");
    camera.addComponent("camera", {
        clearColor: new pc.Color(0.2, 0.2, 0.3),
        fov: 45.84,
        nearClip: 0.01,
        farClip: 1000
    });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 2, 30));

    // Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a
    // ball friction 0.4 / restitution 0.8 and mass 1 (the rigidbody default). Bullet multiplies
    // the two bodies' values where Babylon's HavokPlugin takes the smaller friction and the larger
    // restitution.
    let boxDataSet = [
        { size:[5, 5, 0.5], pos:[ 0, 1,-2.5], rot:[0,0,0] },
        { size:[5, 5, 0.5], pos:[ 0, 1, 2.5], rot:[0,0,0] },
        { size:[0.5, 5, 5], pos:[-2.5, 1, 0], rot:[0,0,0] },
        { size:[0.5, 5, 5], pos:[ 2.5, 1, 0], rot:[0,0,0] } 
    ];

    const staticDebugEntities = [];
    for (let i = 0; i < boxDataSet.length; i++) {
        let size = boxDataSet[i].size
        let pos = boxDataSet[i].pos;
        let rot = boxDataSet[i].rot;

        let box = new pc.Entity("box");
        box.setLocalPosition(pos[0], pos[1], pos[2]);
        box.addComponent("collision", { type: "box", halfExtents: [size[0]/2, size[1]/2, size[2]/2] });
        box.addComponent("rigidbody", { type: "static", friction: 0.4, restitution: 0.6 });
        let boxModel = new pc.Entity("boxModel");
        boxModel.setLocalScale(size[0], size[1], size[2]);
        let whiteMaterial = createTransparentMaterial(new pc.Color(1, 1, 1));
        boxModel.addComponent("model", { type: "box", material: whiteMaterial });
        box.addChild(boxModel);
        app.root.addChild(box);
        staticDebugEntities.push(box);
    }

    let spheres = [];
    for (let i = 0; i < dataSet.length; i++ ) {
        let imageFile = dataSet[i].imageFile;
        let scale = dataSet[i].scale * 1.5; // diameter
        let sphere = new pc.Entity("sphere" + i);
        sphere.setLocalPosition(Math.random(), i * 10, Math.random());
        sphere.addComponent("collision", { type: "sphere", radius: scale/2 });
        sphere.addComponent("rigidbody", { type: "dynamic", friction: 0.4, restitution: 0.8 });
        let sphereModel = new pc.Entity("sphereModel" + i);
        sphereModel.setLocalScale(scale, scale, scale);
        let material = createTextureMaterial(imageFile, dataSet[i].width, dataSet[i].height);
        sphereModel.addComponent("model", { type: "sphere", material: material });
        sphere.addChild(sphereModel);
        spheres.push(sphere);
    }

    let floor = new pc.Entity("floor");
    floor.setLocalPosition(0, -1.5, 0);
    floor.addComponent("collision", { type: "box", halfExtents: [20, 0.2, 20] });
    floor.addComponent("rigidbody", { type: "static", friction: 0.4, restitution: 0.6 });
    let floorModel = new pc.Entity("floorModel");
    floorModel.setLocalScale(40, 0.4, 40);
    //let floorMaterial = createColorMaterial(new pc.Color(0.8, 0.8, 0.8));
    let floorMaterial = createTextureMaterial("../../../../assets/textures/grass.jpg", 512, 512, pc.ADDRESS_REPEAT);
    floorMaterial.diffuseMapTiling = new pc.Vec2(2, 2); // 2 x 2 tiles, as in the reference
    floorMaterial.update();
    floorModel.addComponent("model", { type: "box", material: floorMaterial });
    floor.addChild(floorModel);
    app.root.addChild(floor);
    staticDebugEntities.push(floor);

    let numBalls = 0;
    let balls = [];
    function spawnBall() {
        let index = Math.floor(Math.random() * dataSet.length);
        var sphere = spheres[index];
        var clone = sphere.clone();
        let x = -2.5 + Math.random() * 5;
        let y = 5 + Math.random() * 10 + numBalls * 0.02;
        let z = -2.5 + Math.random() * 5;
        clone.setLocalPosition(x, y, z);
        balls.push(clone);
        app.root.addChild(clone);
        numBalls++;
    }

    let maxBalls = 150;
    while (numBalls < maxBalls) {
        spawnBall();
    }
    app.on("update", function (dt) {

        for (let i = 0; i < numBalls; i++ ) {
            let ball = balls[i];
            if (ball.localPosition.y < -10) {
                let x = -2.5 + Math.random() * 5;
                let y = 10 + Math.random() * 10;
                let z = -2.5 + Math.random() * 5;
                ball.setLocalPosition(x, y, z);
                ball.rigidbody.linearVelocity = pc.Vec3.ZERO;
                ball.rigidbody.angularVelocity = pc.Vec3.ZERO;
                ball.rigidbody.syncEntityToBody();
            }
        }

        if (showWireframe) {
            drawPhysicsDebug(app, staticDebugEntities);
            drawPhysicsDebug(app, balls);
        }
    });
}
