import Rn from 'rhodonite';
import HavokPhysics from '@babylonjs/havok';

const dataSet = [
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
    "無": [0xDC/255, 0xAA/255, 0x6B/255],
    "白": [1, 1, 1],
    "肌": [1, 0xCC/255, 0xCC/255],
    "茶": [0x80/255, 0, 0],
    "赤": [1, 0, 0],
    "黄": [1, 1, 0],
    "緑": [0, 1, 0],
    "水": [0, 1, 1],
    "青": [0, 0, 1],
    "紫": [0x80/255, 0, 0x80/255]
};

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const BALL_SIZE = 1.5;

let HK, worldId, engine;
const entities = [];
const bodyIds = [];

let showWireframe = true;
const debugEntities = [];      // all collider wireframes (W toggles visibility)
const ballDebugEntities = [];  // per-ball wireframes, parallel to bodyIds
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

function createDebugBox(size, pos, color) {
  const entity = makeLineEntity(boxLinePoints(), makeDebugMaterial(color));
  entity.getTransform().localScale = Rn.Vector3.fromCopyArray([size[0], size[1], size[2]]);
  entity.getTransform().localPosition = Rn.Vector3.fromCopyArray(pos);
  debugEntities.push(entity);
  return entity;
}

function enumToNumber(value) {
  if (typeof value === 'number' || typeof value === 'bigint') return Number(value);
  if (!value || typeof value !== 'object') return NaN;
  if (typeof value.value === 'number' || typeof value.value === 'bigint') return Number(value.value);
  if (typeof value.m_value === 'number' || typeof value.m_value === 'bigint') return Number(value.m_value);
  return NaN;
}

function checkResult(result, label) {
  if (result === HK.Result.RESULT_OK) return;
  const rc = enumToNumber(result);
  const ok = enumToNumber(HK.Result.RESULT_OK);
  if (!Number.isNaN(rc) && !Number.isNaN(ok) && rc === ok) return;
  console.warn('[Havok] ' + label + ' returned:', result);
}

const load = async function() {
  HK = await HavokPhysics();

  const canvas = document.getElementById('world');
  engine = await Rn.Engine.init({
    backend: Rn.RenderBackend.WebGL2,
    canvas,
  });

  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    engine.resizeCanvas(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr));
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }

  const worldRes = HK.HP_World_Create();
  checkResult(worldRes[0], 'HP_World_Create');
  worldId = worldRes[1];
  checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
  checkResult(HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP), 'HP_World_SetIdealStepTime');

  const sampler = new Rn.Sampler(engine, {
    magFilter: Rn.TextureParameter.Linear,
    minFilter: Rn.TextureParameter.Linear,
    wrapS: Rn.TextureParameter.Repeat,
    wrapT: Rn.TextureParameter.Repeat,
  });
  const grassTex = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/grass.jpg');
  const footballTex = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/football.png');

  // Ground
  const gsRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [40, 0.4, 40]);
  checkResult(gsRes[0], 'HP_Shape_CreateBox ground');
  const gbRes = HK.HP_Body_Create();
  checkResult(gbRes[0], 'HP_Body_Create ground');
  const groundId = gbRes[1];
  HK.HP_Body_SetShape(groundId, gsRes[1]);
  HK.HP_Body_SetMotionType(groundId, HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(groundId, [0, -2, 0]);
  HK.HP_Body_SetOrientation(groundId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, groundId, false);

  // The reference shows the grass as it is, tiled 2 x 2.
  const groundMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: false });
  groundMat.setTextureParameter('baseColorTexture', grassTex, sampler);
  groundMat.setParameter('baseColorTextureTransformScale', Rn.Vector2.fromCopyArray2([2, 2]));
  const groundEntity = Rn.MeshHelper.createCube(engine, { material: groundMat });
  groundEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, -2, 0]);
  groundEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([40, 0.4, 40]);
  entities.push(groundEntity);
  createDebugBox([40, 0.4, 40], [0, -2, 0], DEBUG_COLOR_STATIC);

  // Shared ball physics shape
  const radius = BALL_SIZE / 2;
  const bsRes = HK.HP_Shape_CreateSphere([0, 0, 0], radius);
  checkResult(bsRes[0], 'HP_Shape_CreateSphere ball');
  const ballShapeId = bsRes[1];
  const bmRes = HK.HP_Shape_BuildMassProperties(ballShapeId);
  checkResult(bmRes[0], 'HP_Shape_BuildMassProperties ball');
  const ballMassProps = bmRes[1];

  // Pre-build one sphere mesh per unique color key (all share the football texture)
  const sphereMeshByKey = {};
  for (const [key, color] of Object.entries(colorHash)) {
    // The reference balls use their colour as emissive as well and are lit by about 0.95 on the side turned
    // to the camera: Babylon shows the picture times min(1, colour x 1.95). Drawn unlit with that colour.
    // The factor is linear, hence the power.
    const shown = color.map((c) => Math.min(1, c * 1.95) ** 2.2);
    const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: false });
    mat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4([shown[0], shown[1], shown[2], 1]));
    mat.setTextureParameter('baseColorTexture', footballTex, sampler);
    const helper = Rn.MeshHelper.createSphere(engine, {
      radius,
      widthSegments: 16,
      heightSegments: 16,
      material: mat,
    });
    try { helper.getSceneGraph().isVisible = false; } catch (e) {} // hide the origin helper entity
    sphereMeshByKey[key] = helper.getMesh().mesh;
  }

  // Shared sphere collider wireframe (one mesh reused by every ball, instanced like the visual
  // meshes, so the debug pass doesn't issue 256 separate draws).
  const ballWireHelper = makeLineEntity(sphereLinePoints(radius), makeDebugMaterial(DEBUG_COLOR_DYNAMIC));
  try { ballWireHelper.getSceneGraph().isVisible = false; } catch (e) {} // hide the origin helper entity
  const ballWireMesh = ballWireHelper.getMesh().mesh;

  for (let x = 0; x < 16; x++) {
    for (let y = 0; y < 16; y++) {
      const colorKey = dataSet[y * 16 + x];
      const x1 = -13 + x * BALL_SIZE * 1.2 + Math.random() * 0.1;
      const y1 = 3 + (15 - y) * BALL_SIZE * 1.2 + Math.random() * 0.1;
      const z1 = Math.random() * 0.1;

      const bRes = HK.HP_Body_Create();
      checkResult(bRes[0], 'HP_Body_Create ball');
      const bodyId = bRes[1];
      HK.HP_Body_SetShape(bodyId, ballShapeId);
      HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
      HK.HP_Body_SetMassProperties(bodyId, ballMassProps);
      HK.HP_Body_SetPosition(bodyId, [x1, y1, z1]);
      HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
      HK.HP_World_AddBody(worldId, bodyId, false);
      bodyIds.push(bodyId);

      const entity = Rn.createMeshEntity(engine);
      entity.getMesh().setMesh(sphereMeshByKey[colorKey]);
      entities.push(entity);

      const debugEntity = Rn.createMeshEntity(engine);
      debugEntity.getMesh().setMesh(ballWireMesh);
      debugEntities.push(debugEntity);
      ballDebugEntities.push(debugEntity);
    }
  }

  // Camera
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0, 2, 30]);
  const cameraComponent = cameraEntity.getCamera();
  // Give the direction as the vector to the target, not as a rotation of the entity: the camera
  // controller orbits the point at its end. By default that point is only 1 unit ahead.
  cameraComponent.direction = Rn.Vector3.subtract(Rn.Vector3.fromCopyArray([0, 0, 0]), cameraEntity.localPosition);
  cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
  cameraComponent.zNear = 0.1;
  cameraComponent.zFar = 300;
  cameraComponent.setFovyAndChangeFocalLength(45.84);
  cameraComponent.aspect = window.innerWidth / window.innerHeight;
  window.addEventListener('resize', () => {
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
  });

  // RenderPass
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

  const expression = new Rn.Expression();
  expression.addRenderPasses([renderPass, debugRenderPass]);

  setWireframeVisible(showWireframe);

  const physicsEntityOffset = 1;

  const draw = function() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);

    for (let i = 0; i < bodyIds.length; i++) {
      const [, pos] = HK.HP_Body_GetPosition(bodyIds[i]);
      const [, ori] = HK.HP_Body_GetOrientation(bodyIds[i]);
      const entity = entities[physicsEntityOffset + i];
      entity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      entity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      const debugEntity = ballDebugEntities[i];
      debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      debugEntity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      if (pos[1] < -10) {
        const nx = -2.5 + Math.random() * 5;
        const ny = 20 + Math.random() * 10;
        const nz = -2.5 + Math.random() * 5;
        HK.HP_Body_SetPosition(bodyIds[i], [nx, ny, nz]);
        HK.HP_Body_SetLinearVelocity(bodyIds[i], [0, 0, 0]);
        HK.HP_Body_SetAngularVelocity(bodyIds[i], [0, 0, 0]);
      }
    }

    engine.process([expression]);
    requestAnimationFrame(draw);
  };

  draw();
};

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

document.body.onload = load;
