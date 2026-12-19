import Rn from 'rhodonite';

let entities = [];
const PHYSICS_SCALE = 1/10;
const DOT_SIZE = 8;
let engine;
let world;
const dynamicBodies = [];

let showWireframe = true;
const debugEntities = [];
const dynamicEntities = [];
const dynamicDebugEntities = [];
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const DEBUG_COLOR_STATIC  = [0.2, 1.0, 0.4, 1.0];

function syncBody(entity, body) {
  const position = body.getPosition();
  const rotation = body.getQuaternion();
  entity.position = Rn.Vector3.fromCopyArray([position.x, position.y, position.z]);
  entity.rotation = Rn.Quaternion.fromCopyArray([rotation.x, rotation.y, rotation.z, rotation.w]);
}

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
    "無": [0xDC/0xff, 0xAA/0xff, 0x6B/0xff],
    "白": [1, 1, 1],
    "肌": [1, 0xcc/0xff, 0xcc/0xff],
    "茶": [0x80/0xff, 0, 0],
    "赤": [1, 0, 0],
    "黄": [1, 1, 0],
    "緑": [0, 1, 0],
    "水": [0, 1, 1],
    "青": [0, 0, 1],
    "紫": [0x80/0xff, 0, 0x80/0xff]
};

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

function makeLineEntity(points, material) {
  const entity = Rn.createMeshEntity(engine);
  entity.getMesh().setMesh(makeLineMesh(points, material));
  return entity;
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

function createStaticDebugBox(scale, pos) {
  const entity = makeLineEntity(boxLinePoints(), makeDebugMaterial(DEBUG_COLOR_STATIC));
  entity.getTransform().localScale = Rn.Vector3.fromCopyArray([scale[0], scale[1], scale[2]]);
  entity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
  debugEntities.push(entity);
  return entity;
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

const load = async function() {
    const c = document.getElementById('world');

    engine = await Rn.Engine.init({
      backend: Rn.RenderBackend.WebGL2,
      canvas: c,
    });

    resizeCanvas();

    window.addEventListener("resize", function(){
        resizeCanvas();
    });

    function resizeCanvas() {
        engine.resizeCanvas(window.innerWidth, window.innerHeight);
    }

    world = new OIMO.World({
      timestep: 1 / 60,
      iterations: 8,
      gravity: [0, -9.81, 0]
    });
    world.add({
      type: 'box',
      size: [200 * PHYSICS_SCALE, 2 * PHYSICS_SCALE, 200 * PHYSICS_SCALE],
      pos: [0, 0, 0],
      move: false,
      density: 1,
      friction: 0.5,
      restitution: 0.2
    });

    const texture = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/grass.jpg');

    const sampler = new Rn.Sampler(engine, {
      magFilter: Rn.TextureParameter.Linear,
      minFilter: Rn.TextureParameter.Linear,
      wrapS: Rn.TextureParameter.ClampToEdge,
      wrapT: Rn.TextureParameter.ClampToEdge,
    });

    const entity1 = Rn.MeshHelper.createCube(engine, {
    });
    entity1.tryToSetTag({
        tag: "type",
        value: "ground"
    });
    entity1.scale = Rn.Vector3.fromCopyArray([200 * PHYSICS_SCALE, 2 * PHYSICS_SCALE, 200 * PHYSICS_SCALE]);
    entity1.getMesh().mesh.getPrimitiveAt(0).material.setTextureParameter('diffuseColorTexture', texture, sampler);
    entities.push(entity1);
    createStaticDebugBox(
        [200 * PHYSICS_SCALE, 2 * PHYSICS_SCALE, 200 * PHYSICS_SCALE],
        [0, 0, 0]
    );

    // Pre-build one material per unique color key
    const matByKey = {};
    for (const [key, rgb] of Object.entries(colorHash)) {
        const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
        mat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4([rgb[0], rgb[1], rgb[2], 1]));
        mat.setTextureParameter('diffuseColorTexture', texture, sampler);
        matByKey[key] = mat;
    }
    const ballMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
    const footballTexture = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/football.png');
    ballMat.setTextureParameter('baseColorTexture', footballTexture, sampler);

    // Shared wireframe mesh for dynamic box colliders (unit cube, scaled per entity)
    const cubeWireHelper = makeLineEntity(boxLinePoints(), makeDebugMaterial(DEBUG_COLOR_DYNAMIC));
    try { cubeWireHelper.getSceneGraph().isVisible = false; } catch (e) {}
    const cubeWireMesh = cubeWireHelper.getMesh().mesh;

    // Shared wireframe mesh for the football pushers (unit sphere, scaled per entity)
    const ballWireHelper = makeLineEntity(sphereLinePoints(1), makeDebugMaterial(DEBUG_COLOR_DYNAMIC));
    try { ballWireHelper.getSceneGraph().isVisible = false; } catch (e) {}
    const ballWireMesh = ballWireHelper.getMesh().mesh;

    populate(matByKey, ballMat, cubeWireMesh, ballWireMesh);

    // camera
    const cameraEntity = Rn.createCameraControllerEntity(engine);
    cameraEntity.localPosition = Rn.Vector3.fromCopyArray([-1.07, 6.39, 14.72]);
    cameraEntity.localEulerAngles = Rn.Vector3.fromCopyArray([-Math.atan2(10, 30), 0.0, 0.0]);
    const cameraComponent = cameraEntity.getCamera();
    cameraComponent.zNear = 0.1;
    cameraComponent.zFar = 300;
    cameraComponent.setFovyAndChangeFocalLength(45.84);
    cameraComponent.aspect = window.innerWidth / window.innerHeight;

    // Lights
    const lightEntity1 = Rn.createLightEntity(engine);
    const lightComponent1 = lightEntity1.getLight();
    lightComponent1.type = Rn.LightType.Directional;
    lightEntity1.localEulerAngles = Rn.Vector3.fromCopyArray([-Math.PI / 2, -Math.PI / 4, Math.PI / 4]);

    const lightEntity2 = Rn.createLightEntity(engine);
    const lightComponent2 = lightEntity2.getLight();
    lightComponent2.type = Rn.LightType.Directional;
    lightEntity2.localEulerAngles = Rn.Vector3.fromCopyArray([Math.PI / 2, Math.PI / 4, -Math.PI / 4]);

    // renderPass
    const renderPass = new Rn.RenderPass(engine);
    renderPass.cameraComponent = cameraComponent;
    renderPass.toClearColorBuffer = true;
    renderPass.clearColor = Rn.Vector4.fromCopyArray4([0.2, 0.2, 0.3, 1]);
    renderPass.addEntities(entities);

    // Collider wireframes are drawn in a second pass that keeps the scene's depth buffer and
    // tests against it, so a body hides the wireframes behind it.
    const debugRenderPass = new Rn.RenderPass(engine);
    debugRenderPass.cameraComponent = cameraComponent;
    debugRenderPass.toClearColorBuffer = false;
    debugRenderPass.toClearDepthBuffer = false;
    debugRenderPass.isDepthTest = true;
    // Draw each wireframe slightly larger than its collider: at the exact size the visual mesh
    // would swallow the depth-tested lines.
    for (const wire of debugEntities) {
      const s = wire.getTransform().localScale;
      wire.getTransform().localScale = Rn.Vector3.fromCopyArray([s.x * DEBUG_OUTSET, s.y * DEBUG_OUTSET, s.z * DEBUG_OUTSET]);
    }
    debugRenderPass.addEntities(debugEntities);

    // expression
    const expression = new Rn.Expression();
    expression.addRenderPasses([renderPass, debugRenderPass]);

    setWireframeVisible(showWireframe);

    const draw = function(time) {
        world.step();
        for (let i = 0; i < dynamicBodies.length; i++) {
            syncBody(dynamicEntities[i], dynamicBodies[i]);
        }
        // Sync dynamic box collider wireframes to physics-driven transforms
        for (let i = 0; i < dynamicEntities.length; i++) {
            const t = dynamicEntities[i].getTransform();
            const dt = dynamicDebugEntities[i].getTransform();
            const p = t.localPosition;
            const q = t.localRotation;
            dt.localPosition = Rn.Vector3.fromCopyArray([p.x, p.y, p.z]);
            dt.localRotation = Rn.Quaternion.fromCopyArray([q.x, q.y, q.z, q.w]);
        }
        engine.process([expression]);
        requestAnimationFrame(draw);
    }

    draw();

}

function populate(matByKey, ballMat, cubeWireMesh, ballWireMesh) {
    const w = DOT_SIZE * 0.2;
    const h = DOT_SIZE * 1.5;
    const d = DOT_SIZE;

    for (let z = 0; z < 16; z++) {
        for (let x = 0; x < 16; x++) {
            const i = x + z * 16;
            const colorKey = dataSet[i];
            const y = 1;

            const entity = Rn.MeshHelper.createCube(engine, {
                material: matByKey[colorKey]
            });
            entity.tryToSetTag({
                tag: "type",
                value: "domino"
            });
            entity.position = Rn.Vector3.fromCopyArray([(-8 + x) * DOT_SIZE * PHYSICS_SCALE, y * DOT_SIZE * PHYSICS_SCALE, (-8 + z) * DOT_SIZE * 1.2 * PHYSICS_SCALE]);
            entity.scale = Rn.Vector3.fromCopyArray([w * PHYSICS_SCALE, h * PHYSICS_SCALE, d * PHYSICS_SCALE]);
            entities.push(entity);
            dynamicBodies.push(world.add({
              type: 'box',
              size: [w * PHYSICS_SCALE, h * PHYSICS_SCALE, d * PHYSICS_SCALE],
              pos: [(-8 + x) * DOT_SIZE * PHYSICS_SCALE, y * DOT_SIZE * PHYSICS_SCALE, (-8 + z) * DOT_SIZE * 1.2 * PHYSICS_SCALE],
              move: true,
              density: 1,
              friction: 0.5,
              restitution: 0.2
            }));

            const debugEntity = Rn.createMeshEntity(engine);
            debugEntity.getMesh().setMesh(cubeWireMesh);
            debugEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([w * PHYSICS_SCALE, h * PHYSICS_SCALE, d * PHYSICS_SCALE]);
            const p0 = entity.getTransform().localPosition;
            debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([p0.x, p0.y, p0.z]);
            debugEntities.push(debugEntity);
            dynamicEntities.push(entity);
            dynamicDebugEntities.push(debugEntity);
        }
    }

    for (let i = 0; i < 16; i++) {
        const ballRadius = DOT_SIZE * PHYSICS_SCALE / 2;
        const x = 0;
        const y = 2;
        const z = i;

        // Football pusher, as in the reference.
        const entity = Rn.MeshHelper.createSphere(engine, {
            radius: ballRadius,
            widthSegments: 20,
            heightSegments: 10,
            material: ballMat
        });
        entity.tryToSetTag({
            tag: "type",
            value: "sphere"
        });
        entity.position = Rn.Vector3.fromCopyArray([(-8.4 + x) * DOT_SIZE * PHYSICS_SCALE, y * DOT_SIZE * PHYSICS_SCALE, (-8 + z) * DOT_SIZE * 1.2 * PHYSICS_SCALE]);
        entities.push(entity);
        dynamicBodies.push(world.add({
          type: 'sphere',
          size: [ballRadius],
          pos: [(-8.4 + x) * DOT_SIZE * PHYSICS_SCALE, y * DOT_SIZE * PHYSICS_SCALE, (-8 + z) * DOT_SIZE * 1.2 * PHYSICS_SCALE],
          move: true,
          density: 1,
          friction: 0.5,
          restitution: 0.2
        }));

        const debugEntity = Rn.createMeshEntity(engine);
        debugEntity.getMesh().setMesh(ballWireMesh);
        debugEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([ballRadius, ballRadius, ballRadius]);
        const p0 = entity.getTransform().localPosition;
        debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([p0.x, p0.y, p0.z]);
        debugEntities.push(debugEntity);
        dynamicEntities.push(entity);
        dynamicDebugEntities.push(debugEntity);
    }
}

document.body.onload = load;
