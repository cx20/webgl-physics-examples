import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { loadWasmModuleAsync } from "https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js";

const PIECE_W     = 1.6;
const PIECE_H     = 1.6;
const PIECE_D     = 0.32;
const PIECE_COUNT = 300;

// Pentagon-prism shogi piece geometry.
// Vertex layout matches the three.js / Filament versions so the same shogi.png UV mapping works.
function buildShogiGeometry(w, h, d) {
    const pos = [
        // Front (0-3)
        -0.5*w, -0.5*h,  0.7*d,   0.5*w, -0.5*h,  0.7*d,   0.35*w,  0.5*h,  0.4*d,  -0.35*w,  0.5*h,  0.4*d,
        // Back (4-7)
        -0.5*w, -0.5*h, -0.7*d,   0.5*w, -0.5*h, -0.7*d,   0.35*w,  0.5*h, -0.4*d,  -0.35*w,  0.5*h, -0.4*d,
        // Top (8-11)
         0.35*w,  0.5*h,  0.4*d,  -0.35*w,  0.5*h,  0.4*d,  -0.35*w,  0.5*h, -0.4*d,   0.35*w,  0.5*h, -0.4*d,
        // Bottom (12-15)
        -0.5*w, -0.5*h,  0.7*d,   0.5*w, -0.5*h,  0.7*d,   0.5*w, -0.5*h, -0.7*d,  -0.5*w, -0.5*h, -0.7*d,
        // Right (16-19)
         0.5*w, -0.5*h,  0.7*d,   0.35*w,  0.5*h,  0.4*d,   0.35*w,  0.5*h, -0.4*d,   0.5*w, -0.5*h, -0.7*d,
        // Left (20-23)
        -0.5*w, -0.5*h,  0.7*d,  -0.35*w,  0.5*h,  0.4*d,  -0.35*w,  0.5*h, -0.4*d,  -0.5*w, -0.5*h, -0.7*d,
        // Apex front (24-26)
        -0.35*w,  0.5*h,  0.4*d,   0.35*w,  0.5*h,  0.4*d,   0,  0.6*h,  0.35*d,
        // Apex back (27-29)
        -0.35*w,  0.5*h, -0.4*d,   0.35*w,  0.5*h, -0.4*d,   0,  0.6*h, -0.35*d,
        // Apex right (30-33)
         0.35*w,  0.5*h,  0.4*d,   0.35*w,  0.5*h, -0.4*d,   0,  0.6*h, -0.35*d,   0,  0.6*h,  0.35*d,
        // Apex left (34-37)
        -0.35*w,  0.5*h,  0.4*d,  -0.35*w,  0.5*h, -0.4*d,   0,  0.6*h, -0.35*d,   0,  0.6*h,  0.35*d,
    ];
    const uvs = [
        0.5, 0.5,  0.75, 0.5,  0.75-0.25/8, 1.0,  0.5+0.25/8, 1.0,
        0.5, 0.5,  0.25, 0.5,  0.25+0.25/8, 1.0,  0.5-0.25/8, 1.0,
        0.75, 0.5,  0.5, 0.5,  0.5, 0.0,  0.75, 0.0,
        0.0, 0.5,  0.25, 0.5,  0.25, 1.0,  0.0, 1.0,
        0.0, 0.5,  0.0, 0.0,  0.25, 0.0,  0.25, 0.5,
        0.5, 0.5,  0.5, 0.0,  0.25, 0.0,  0.25, 0.5,
        0.75, 0.0,  1.0, 0.0,  1.0, 0.5,
        0.75, 0.0,  1.0, 0.0,  1.0, 0.5,
        0.75, 0.0,  1.0, 0.0,  1.0, 0.5,  0.75, 0.5,
        0.75, 0.0,  1.0, 0.0,  1.0, 0.5,  0.75, 0.5,
    ];
    // Winding is corrected so that cross-product normals point outward for each face.
    // Front and left faces are CCW-from-outside already; the rest are reversed.
    const indices = [
        // Front  (+Z outward — unchanged)
         0,  1,  2,   0,  2,  3,
        // Back   (−Z outward — reversed)
         4,  6,  5,   4,  7,  6,
        // Top    (+Y outward — reversed)
         8, 10,  9,   8, 11, 10,
        // Bottom (−Y outward — reversed)
        12, 14, 13,  12, 15, 14,
        // Right  (+X outward — reversed)
        16, 18, 17,  16, 19, 18,
        // Left   (−X outward — unchanged)
        20, 21, 22,  20, 22, 23,
        // Apex front  (unchanged)
        24, 25, 26,
        // Apex back   (reversed)
        27, 29, 28,
        // Apex right  (reversed)
        30, 31, 33,  33, 31, 32,
        // Apex left   (reversed)
        34, 36, 35,  34, 37, 36,
    ];
    return { pos, uvs, indices };
}

function computeNormals(pos, indices) {
    const n = new Array(pos.length).fill(0);
    for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
        const ux = pos[b]   - pos[a],   uy = pos[b+1] - pos[a+1], uz = pos[b+2] - pos[a+2];
        const vx = pos[c]   - pos[a],   vy = pos[c+1] - pos[a+1], vz = pos[c+2] - pos[a+2];
        const nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx;
        for (const k of [a, b, c]) { n[k] += nx; n[k+1] += ny; n[k+2] += nz; }
    }
    for (let i = 0; i < n.length; i += 3) {
        const l = Math.hypot(n[i], n[i+1], n[i+2]) || 1;
        n[i] /= l; n[i+1] /= l; n[i+2] /= l;
    }
    return n;
}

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
        _drawWireBox(app, new pc.Vec3(-h.x, -h.y, -h.z), new pc.Vec3( h.x,  h.y,  h.z), color, mat);
    }
}

// Draw the actual pentagon-prism mesh edges for each shogi piece.
// All pieces are batched into a single drawLines call for efficiency.
function drawShogiMeshWireframe(app, pieces, geo) {
    if (pieces.length === 0) return;
    const positions = geo.pos;
    const indices   = geo.indices;
    const pa = new pc.Vec3(), pb = new pc.Vec3();
    const wa = new pc.Vec3(), wb = new pc.Vec3();
    const pts = [];
    for (const piece of pieces) {
        const mat = new pc.Mat4().setTRS(
            piece.getPosition(), piece.getRotation(), pc.Vec3.ONE
        );
        for (let i = 0; i < indices.length; i += 3) {
            const i0 = indices[i], i1 = indices[i+1], i2 = indices[i+2];
            for (const [a, b] of [[i0,i1],[i1,i2],[i2,i0]]) {
                pa.set(positions[a*3], positions[a*3+1], positions[a*3+2]);
                pb.set(positions[b*3], positions[b*3+1], positions[b*3+2]);
                mat.transformPoint(pa, wa); mat.transformPoint(pb, wb);
                pts.push(wa.clone(), wb.clone());
            }
        }
    }
    app.drawLines(pts, pts.map(() => _DBG_COLOR_DYNAMIC), true);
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

    window.addEventListener("resize", function () {
        app.resizeCanvas(canvas.width, canvas.height);
    });

    app.scene.ambientLight = new pc.Color(0.8, 0.8, 0.8);

    function getTexture(imageFile, w, h, flipY) {
        // Pre-allocate at the EXACT image dimensions — PlayCanvas uses texSubImage2D for
        // setSource() and throws GL_INVALID_VALUE if the sizes don't match.
        const texture = new pc.Texture(app.graphicsDevice, { width: w, height: h });
        const img = new Image();
        img.onload = function () {
            if (flipY === false) texture.flipY = false;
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

    function createTextureMaterial(imageFile, w, h, flipY) {
        const m = new pc.StandardMaterial();
        m.diffuseMap = getTexture(imageFile, w, h, flipY);
        m.cull = pc.CULLFACE_NONE;
        m.update();
        return m;
    }

    const light = new pc.Entity("light");
    light.addComponent("light", {
        type: "directional",
        color: new pc.Color(1, 1, 1),
        intensity: 2.0,
        castShadows: true,
        shadowResolution: 2048,
        shadowBias: 0.2,
        normalOffsetBias: 0.05
    });
    light.setLocalEulerAngles(45, 45, 45);
    app.root.addChild(light);

    const camera = new pc.Entity("camera");
    camera.addComponent("camera", {
        clearColor: new pc.Color(0.17, 0.18, 0.22),
        nearClip: 0.1,
        farClip: 1000,
        fov: 45
    });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;
    // Head-on view matching the reference Havok shogi sample (eye at (0,0,40) looking at origin).
    cc.reset(new pc.Vec3(0, 0, 0), new pc.Vec3(0, 0, 40));

    const floorMat = createTextureMaterial("../../../../assets/textures/grass.jpg", 512, 512);
    const shogiMat = createTextureMaterial("../../../../assets/textures/shogi_001/shogi.png", 1024, 512, false);

    // Small, low floor (no walls), matching the reference Havok shogi sample: a 13 x 0.1 x 13
    // slab at y = -10 that the heap overflows.
    const floor = new pc.Entity("floor");
    floor.setLocalPosition(0, -10, 0);
    floor.addComponent("collision", { type: "box", halfExtents: [6.5, 0.05, 6.5] });
    floor.addComponent("rigidbody", { type: "static", friction: 0.5, restitution: 0.0 });
    const floorModel = new pc.Entity("floorModel");
    floorModel.setLocalScale(13, 0.1, 13);
    floorModel.addComponent("model", { type: "box", material: floorMat });
    floor.addChild(floorModel);
    app.root.addChild(floor);

    const staticDebugEntities = [floor];

    // Build the shared shogi mesh (pentagon-prism).
    const geo     = buildShogiGeometry(PIECE_W, PIECE_H, PIECE_D);
    const normals = computeNormals(geo.pos, geo.indices);
    const shogiMesh = new pc.Mesh(app.graphicsDevice);
    shogiMesh.setPositions(geo.pos);
    shogiMesh.setNormals(normals);
    shogiMesh.setUvs(0, geo.uvs);
    shogiMesh.setIndices(geo.indices);
    shogiMesh.update();

    // Collider matches the Havok samples' SHOGI_PHYSICS_SIZE = [w, h*1.2, d*1.4] (full extents).
    const halfW = PIECE_W / 2;
    const halfH = PIECE_H * 0.6;
    const halfD = PIECE_D * 0.7;

    // Same spawn volume as the reference: x/z in [-7.5, 7.5], y in [15, 30].
    function randomSpawn() {
        return [(Math.random() - 0.5) * 15, (Math.random() + 1.0) * 15, (Math.random() - 0.5) * 15];
    }

    function createPiece(x, y, z) {
        const piece = new pc.Entity("piece");
        piece.setLocalPosition(x, y, z);
        piece.setLocalEulerAngles(
            Math.random() * 360,
            Math.random() * 360,
            Math.random() * 360
        );
        piece.addComponent("collision", {
            type: "box",
            halfExtents: [halfW, halfH, halfD]
        });
        piece.addComponent("rigidbody", {
            type: "dynamic",
            mass: 1,
            friction: 0.5,
            restitution: 0.0
        });
        const visual = new pc.Entity("visual");
        visual.addComponent("render", {
            meshInstances: [new pc.MeshInstance(shogiMesh, shogiMat)]
        });
        piece.addChild(visual);
        app.root.addChild(piece);
        return piece;
    }

    const pieces = [];
    for (let i = 0; i < PIECE_COUNT; i++) {
        const [x, y, z] = randomSpawn();
        pieces.push(createPiece(x, y, z));
    }

    app.on("update", function (dt) {
        for (const piece of pieces) {
            if (piece.getPosition().y < -15) {
                const [x, y, z] = randomSpawn();
                piece.setLocalPosition(x, y, z);
                piece.setLocalEulerAngles(
                    Math.random() * 360,
                    Math.random() * 360,
                    Math.random() * 360
                );
                piece.rigidbody.linearVelocity  = pc.Vec3.ZERO;
                piece.rigidbody.angularVelocity = pc.Vec3.ZERO;
                piece.rigidbody.syncEntityToBody();
            }
        }

        if (showWireframe) {
            drawPhysicsDebug(app, staticDebugEntities);
            drawPhysicsDebug(app, pieces);
        }
    });
}
