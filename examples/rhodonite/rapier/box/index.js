import Rn from 'rhodonite';

// Collider wireframe overlay; the W key toggles it.
let showWireframe = true;
const debugEntities = [];   // all collider wireframes (W toggles visibility)
const debugLinks = [];      // wireframe / drawn entity pairs, synced every frame
const debugWireMeshes = {};
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];

// Collider outlines are line primitives: the 12 edges of a box, three rings for a sphere. They
// are drawn in a depth-tested pass, slightly larger than the collider, so that the visible mesh
// does not swallow them.
const DEBUG_OUTSET = 1.03;

function makeDebugMaterial(color) {
  const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: false, isSkinning: false, isMorphing: false });
  try { mat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4(color)); } catch (e) {}
  return mat;
}

// points: flat xyz array, two points per line segment.
function makeLineMesh(points, material) {
  const primitive = Rn.Primitive.createPrimitive(engine, {
    attributes: [new Float32Array(points)],
    attributeSemantics: [Rn.VertexAttribute.Position.XYZ],
    indices: Uint32Array.from({ length: points.length / 3 }, (_, i) => i),
    primitiveMode: Rn.PrimitiveMode.Lines,
    material,
  });
  const mesh = new Rn.Mesh(engine);
  mesh.addPrimitive(primitive);
  return mesh;
}

// The 12 edges of a box of full size w x h x d, centred on the origin.
function boxLinePoints(w = 1, h = 1, d = 1) {
  const points = [];
  for (let i = 0; i < 8; i++) {
    for (const bit of [1, 2, 4]) {
      if (i & bit) continue;
      for (const k of [i, i | bit]) {
        points.push((k & 1 ? 0.5 : -0.5) * w, (k & 2 ? 0.5 : -0.5) * h, (k & 4 ? 0.5 : -0.5) * d);
      }
    }
  }
  return points;
}

// Three great circles of a sphere.
function sphereLinePoints(radius, segments = 24) {
  const points = [];
  for (let axis = 0; axis < 3; axis++) {
    for (let i = 0; i < segments; i++) {
      for (const k of [i, i + 1]) {
        const t = (k / segments) * Math.PI * 2, c = Math.cos(t) * radius, s = Math.sin(t) * radius;
        if (axis === 0) points.push(0, c, s);
        else if (axis === 1) points.push(c, 0, s);
        else points.push(c, s, 0);
      }
    }
  }
  return points;
}

// One shared unit mesh per shape and colour, scaled per collider.
function getDebugWireMesh(shape, isStatic) {
  const key = shape + (isStatic ? ':static' : ':dynamic');
  if (!debugWireMeshes[key]) {
    const material = makeDebugMaterial(isStatic ? DEBUG_COLOR_STATIC : DEBUG_COLOR_DYNAMIC);
    debugWireMeshes[key] = makeLineMesh(shape === 'sphere' ? sphereLinePoints(1) : boxLinePoints(), material);
  }
  return debugWireMeshes[key];
}

// Outlines a collider ('box' with its full extents, 'sphere' with its radius on each axis) that
// follows the drawn entity `source`.
function addColliderWireframe(shape, scale, source, isStatic) {
  const debugEntity = Rn.createMeshEntity(engine);
  debugEntity.getMesh().setMesh(getDebugWireMesh(shape, isStatic));
  debugEntity.getTransform().localScale = Rn.Vector3.fromCopyArray(scale.map((v) => v * DEBUG_OUTSET));
  try { debugEntity.getSceneGraph().isVisible = showWireframe; } catch (e) {}
  debugEntities.push(debugEntity);
  debugLinks.push({ debugEntity, source });
  return debugEntity;
}

function syncColliderWireframes() {
  for (const link of debugLinks) {
    const t = link.source.getTransform();
    const dt = link.debugEntity.getTransform();
    const p = t.localPosition;
    const q = t.localRotation;
    dt.localPosition = Rn.Vector3.fromCopyArray([p.x, p.y, p.z]);
    dt.localRotation = Rn.Quaternion.fromCopyArray([q.x, q.y, q.z, q.w]);
  }
}

function createDebugRenderPass(cameraComponent) {
  // Collider wireframes are drawn in a second pass that keeps the scene's depth buffer and
  // tests against it, so a body hides the wireframes behind it.
  const debugRenderPass = new Rn.RenderPass(engine);
  debugRenderPass.cameraComponent = cameraComponent;
  debugRenderPass.toClearColorBuffer = false;
  debugRenderPass.toClearDepthBuffer = false;
  debugRenderPass.isDepthTest = true;
  debugRenderPass.addEntities(debugEntities);
  return debugRenderPass;
}

function setWireframeVisible(visible) {
  showWireframe = visible;
  for (const entity of debugEntities) {
    try { entity.getSceneGraph().isVisible = visible; } catch (e) {}
  }
  const hint = document.getElementById('hint');
  if (hint) {
    hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
  }
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) return;
  if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
    setWireframeVisible(!showWireframe);
  }
});

let entities = [];
const PHYSICS_SCALE = 1/10;
const BOX_SIZE = 15;
let engine;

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

const colorHash = {
    "無": [0xDC/0xFF, 0xAA/0xFF, 0x6B/0xFF],
    "白": [1, 1, 1],
    "肌": [0xff/0xFF, 0xcc/0xFF, 0xcc/0xFF],
    "茶": [0x80/0xFF, 0, 0],
    "赤": [1, 0, 0],
    "黄": [1, 1, 0],
    "緑": [0, 1, 0],
    "水": [0, 1, 1],
    "青": [0, 0, 1],
    "紫": [0x80/0xFF, 0, 0x80/0xFF]
};

const load = async function() {
    const c = document.getElementById('world');

    engine = await Rn.Engine.init({
      backend: Rn.RenderBackend.WebGL2,
      canvas: c,
    });

    // Rhodonite v0.19.9 added a Rapier physics backend. Rapier is not bundled,
    // so load it and hand the module to RapierPhysicsStrategy.initialize().
    // (initialize() calls RAPIER.init() internally.)
    const RAPIER = (await import('https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.21.0/dist/rapier.mjs')).default;
    // The 2nd argument is the world property; without it the built-in world uses (0, -9.8, 0).
    await Rn.RapierPhysicsStrategy.initialize(RAPIER, {
        gravity: Rn.Vector3.fromCopy3(0, -9.81, 0),
        random: true,
    });

    resizeCanvas();

    window.addEventListener("resize", function(){
        resizeCanvas();
    });

    function resizeCanvas() {
        const dpr = window.devicePixelRatio || 1;
        engine.resizeCanvas(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr));
        c.style.width = `${window.innerWidth}px`;
        c.style.height = `${window.innerHeight}px`;
    }

    const grassTexture = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/grass.jpg');

    const sampler = new Rn.Sampler(engine, {
      magFilter: Rn.TextureParameter.Linear,
      minFilter: Rn.TextureParameter.Linear,
      wrapS: Rn.TextureParameter.ClampToEdge,
      wrapT: Rn.TextureParameter.ClampToEdge,
    });

    const entity1 = Rn.MeshHelper.createCube(engine, {
        physics: {
            use: true,
            engine: 'rapier',
            move: false,
            density: 1,
            friction: 1.0,
            restitution: 1.0,
        },
    });
    entity1.tryToSetTag({
        tag: "type",
        value: "ground"
    });
    entity1.scale = Rn.Vector3.fromCopyArray([400 * PHYSICS_SCALE, 4 * PHYSICS_SCALE, 400 * PHYSICS_SCALE]);
    entity1.position = Rn.Vector3.fromCopyArray([0, -100 * PHYSICS_SCALE, 0]);
    entity1.getMesh().mesh.getPrimitiveAt(0).material.setTextureParameter('diffuseColorTexture', grassTexture, sampler);
    entities.push(entity1);
    addColliderWireframe('box', [400 * PHYSICS_SCALE, 4 * PHYSICS_SCALE, 400 * PHYSICS_SCALE], entity1, true);

    // Pre-build one material per unique color key
    const matByKey = {};
    for (const [key, rgb] of Object.entries(colorHash)) {
        const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
        mat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4([rgb[0], rgb[1], rgb[2], 1]));
        // Not metallic: the PBR default (metallic 1) reflects no diffuse light, which left the boxes dark.
        mat.setParameter('metallicRoughnessFactor', Rn.Vector2.fromCopyArray2([0, 1]));
        matByKey[key] = mat;
    }

    populate(matByKey);

    // Rhodonite's Rapier strategy sets friction and restitution but leaves Rapier's Average
    // combine rule. Rapier has no Babylon.js plugin, so take the reference's effective values:
    // friction combined with Min and restitution with Max, as Babylon's HavokPlugin does. A box then
    // bounces off the ground (restitution 1) but not off another box, which makes the wall collapse.
    const rapierWorld = Rn.RapierPhysicsStrategy._getWorld();
    rapierWorld.forEachCollider((collider) => {
        collider.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
        collider.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
    });

    // camera
    const cameraEntity = Rn.createCameraControllerEntity(engine);
    cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0 * PHYSICS_SCALE, 30 * PHYSICS_SCALE, 300 * PHYSICS_SCALE]);
    const cameraComponent = cameraEntity.getCamera();
    // Give the direction as the vector to the target, not as a rotation of the entity: the camera
    // controller orbits the point at its end. By default that point is only 1 unit ahead.
    cameraComponent.direction = Rn.Vector3.subtract(Rn.Vector3.fromCopyArray([0, 0, 0]), cameraEntity.localPosition);
    cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
    cameraComponent.zNear = 0.1;
    cameraComponent.zFar = 400;
    cameraComponent.setFovyAndChangeFocalLength(45.84);
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
    window.addEventListener('resize', () => {
        cameraComponent.aspect = window.innerWidth / window.innerHeight;
    });

    // Lights: the reference has a hemispheric light from above (black ground colour) and a directional
    // light travelling down and away from the camera ((0, -1, 0.5) in Babylon's left-handed frame).
    // Babylon multiplies the colour by the sum of the two and clamps afterwards, so a face turned up
    // shows the colour x 1.89, the faces turned to the camera x 0.95 and the sides x 0.5. Rhodonite
    // lights are physical (intensity PI matches Babylon's 1), it has no hemispheric light and its
    // ambient light has no effect, so directional lights stand in for the hemispheric one: PI from
    // straight above, PI * 0.5 from the camera's side and PI * 0.5 from either side (+x, -x).
    // A light shines along its local -z.
    const lights = [
      [Math.PI, [-Math.atan2(2, 1), 0, 0]], // the reference's directional light, along (0, -1, -0.5)
      [Math.PI, [-Math.PI / 2, 0, 0]],
      [Math.PI * 0.5, [0, 0, 0]],
      [Math.PI * 0.5, [0, Math.PI / 2, 0]],
      [Math.PI * 0.5, [0, -Math.PI / 2, 0]],
    ];
    for (const [intensity, euler] of lights) {
      const lightEntity = Rn.createLightEntity(engine);
      lightEntity.getLight().type = Rn.LightType.Directional;
      lightEntity.getLight().intensity = intensity;
      lightEntity.localEulerAngles = Rn.Vector3.fromCopyArray(euler);
    }

    // renderPass
    const renderPass = new Rn.RenderPass(engine);
    renderPass.cameraComponent = cameraComponent;
    renderPass.toClearColorBuffer = true;
    renderPass.clearColor = Rn.Vector4.fromCopyArray4([0.2, 0.2, 0.3, 1]);
    renderPass.addEntities(entities);

    // expression
    const expression = new Rn.Expression();
    expression.addRenderPasses([renderPass, createDebugRenderPass(cameraComponent)]);

    const draw = function(time) {
        // A box that fell off the ground drops again over the centre, as in the reference.
        rapierWorld.forEachRigidBody((body) => {
            if (body.isDynamic() && body.translation().y < -10) {
                body.setTranslation({ x: -2.5 + Math.random() * 5, y: 20 + Math.random() * 10, z: -2.5 + Math.random() * 5 }, true);
                body.setLinvel({ x: 0, y: 0, z: 0 }, true);
                body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            }
        });
        syncColliderWireframes();
        engine.process([expression]);
        requestAnimationFrame(draw);
    }

    draw();

}

function populate(matByKey) {
    let i = 0;
    for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
            i = x + (15 - y) * 16;
            const colorKey = dataSet[i];
            const x1 = (-130 + x * BOX_SIZE * 1.2 + Math.random()) * PHYSICS_SCALE;
            const y1 = (30 + y * BOX_SIZE * 1.2) * PHYSICS_SCALE;
            const z1 = (1.0 * Math.random()) * PHYSICS_SCALE;

            const entity = Rn.MeshHelper.createCube(engine, {
                physics: {
                    use: true,
                    engine: 'rapier',
                    move: true,
                    density: 1,
                    friction: 1.0,
                    restitution: 0.0,
                },
                material: matByKey[colorKey]
            });
            entity.tryToSetTag({
                tag: "type",
                value: "box"
            });
            entity.position = Rn.Vector3.fromCopyArray([x1, y1, z1]);
            entity.scale = Rn.Vector3.fromCopyArray([BOX_SIZE * PHYSICS_SCALE, BOX_SIZE * PHYSICS_SCALE, BOX_SIZE * PHYSICS_SCALE]);
            entities.push(entity);
            addColliderWireframe('box', [BOX_SIZE * PHYSICS_SCALE, BOX_SIZE * PHYSICS_SCALE, BOX_SIZE * PHYSICS_SCALE], entity, false);
        }
    }
}

document.body.onload = load;
