import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { loadWasmModuleAsync } from "https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js";

let DOT_SIZE = 1.5;
let X_START_POS = -13;
let Y_START_POS =  0;
let Z_START_POS =  0;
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

// ***********    Initialize app   *******************
loadWasmModuleAsync(
    'Ammo',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.js',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.wasm',
    init);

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


    // Create a PlayCanvas application
    let canvas = document.getElementById("c");
    let app = new pc.Application(canvas, {});
    app.start();

    // Fill the available space at full resolution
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
      let material = new pc.StandardMaterial();
      material.diffuse = color;
      // we need to call material.update when we change its properties
      material.update()
      return material;
    }

    // Create camera entity
    function Camera() {
      let cam = new pc.Entity('camera');
      app.systems.camera.addComponent(cam, {
        clearColor: new pc.Color(0.2, 0.2, 0.3),
        fov: 45.84,
        farClip: 1000
      });
      cam.addComponent('script');
      app.root.addChild(cam);
      const cc = cam.script.create(CameraControls);
      cc.enableFly = false;
      cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 3, 30));
      this.entity = cam;
    }

    // Create ground
    function Ground() {
      let ground = new pc.Entity();
      ground.setPosition(0, -10, 0);
      ground.setLocalScale(40, 0.4, 40);
      app.systems.model.addComponent(ground, {
        type: "box"
      });
      app.systems.rigidbody.addComponent(ground, {
        type: "static",
        friction: 1.0,
        restitution: 1.0
      });
      app.systems.collision.addComponent(ground, {
        type: "box",
        halfExtents: [20, 0.2, 20]
      });
      let grass = new pc.StandardMaterial();
      grass.diffuseMap = getTexture("../../../../assets/textures/grass.jpg", 512, 512, pc.ADDRESS_REPEAT);
      grass.diffuseMapTiling = new pc.Vec2(2, 2); // 2 x 2 tiles, as in the reference
      grass.useLighting = false; // the reference ground shows the grass picture as it is (not lit)
      grass.update();
      ground.model.model.meshInstances[0].material = grass;
      app.root.addChild(ground);
      this.entity = ground;
    }

    // Create wall
    function Wall() {
      this.bricks = [];

      //for (let i = 0; i < 25; i++) {
      for (let i = 0; i < dataSet.length; i++) {
        let body = new pc.Entity();
        app.systems.model.addComponent(body, {
          type: "box",
          castShadows: true
        });
        app.systems.rigidbody.addComponent(body, {
          type: "dynamic",
          friction: 1.0,
          restitution: 0.0
        });
        app.systems.collision.addComponent(body, {
          type: "box",
          halfExtents: [0.5*DOT_SIZE, 0.5*DOT_SIZE, 0.5*DOT_SIZE]
        });
        app.root.addChild(body);
        // Never put a box to sleep (DISABLE_DEACTIVATION), as Babylon's AmmoJSPlugin does. A wall
        // whose boxes fall asleep after landing would stand for good instead of collapsing.
        body.rigidbody.body.setActivationState(4);
        body.model.material = getRgbColor(dataSet[i]);
        body.setLocalScale(1*DOT_SIZE, 1*DOT_SIZE, 1*DOT_SIZE);

        this.bricks.push(body);
      }
      this.reset();
    }

    Wall.prototype.reset = function () {
      for (let i = 0; i < this.bricks.length; i++) {
        let e = this.bricks[i];
        let x = X_START_POS + (i % 16) * DOT_SIZE * 1.2 + Math.random() * 0.1;
        let y = 3 + (15-Math.floor( i / 16 )) * DOT_SIZE * 1.2;
        let z = Math.random() * 0.1;
        e.setPosition(x, y, z);
        e.setEulerAngles(0, 0, 0);
        e.rigidbody.linearVelocity = pc.Vec3.ZERO;
        e.rigidbody.angularVelocity = pc.Vec3.ZERO;
        e.rigidbody.syncEntityToBody();
      }
    };

    // Create the scene
    let camera = new Camera();
    let ground = new Ground();
    let wall = new Wall();

    // Recycle the boxes that fell off the ground
    function recycle() {
      for (const e of wall.bricks) {
        if (e.getPosition().y < -10) {
          e.rigidbody.teleport(-2.5 + Math.random() * 5, 20 + Math.random() * 10, -2.5 + Math.random() * 5);
          e.rigidbody.linearVelocity = pc.Vec3.ZERO;
          e.rigidbody.angularVelocity = pc.Vec3.ZERO;
        }
      }
    }

    const debugEntities = [ground.entity, ...wall.bricks];

    app.on("update", function (dt) {
      recycle();
      if (showWireframe) drawPhysicsDebug(app, debugEntities);
    });

    function getTexture(imageFile, width, height, address = pc.ADDRESS_CLAMP_TO_EDGE) {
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
}
