import Rn from 'rhodonite';
import HavokPhysics from '@babylonjs/havok';

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const PIECE_COUNT = 300;

let HK, worldId, engine;
const entities = [];
const bodyIds = [];

let showWireframe = true;
const debugEntities = [];         // all collider wireframes (for the W toggle)
const pieceDebugEntities = [];    // per-piece wireframes, parallel to bodyIds
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];

// Collider outlines are line primitives (the 12 edges of a box). They are drawn in a
// depth-tested pass, slightly larger than the collider, so that the visible mesh does not
// swallow them.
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

function createStaticBody(size, pos) {
  const sRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, size);
  checkResult(sRes[0], 'HP_Shape_CreateBox static');
  const bRes = HK.HP_Body_Create();
  checkResult(bRes[0], 'HP_Body_Create static');
  const bodyId = bRes[1];
  HK.HP_Body_SetShape(bodyId, sRes[1]);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(bodyId, pos);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
}

function createShogiGeometry(w, h, d) {
  const positions = new Float32Array([
    -0.5*w, -0.5*h,  0.7*d,   0.5*w, -0.5*h,  0.7*d,   0.35*w,  0.5*h,  0.4*d,  -0.35*w,  0.5*h,  0.4*d,
    -0.5*w, -0.5*h, -0.7*d,   0.5*w, -0.5*h, -0.7*d,   0.35*w,  0.5*h, -0.4*d,  -0.35*w,  0.5*h, -0.4*d,
     0.35*w, 0.5*h,  0.4*d,  -0.35*w, 0.5*h,  0.4*d,  -0.35*w,  0.5*h, -0.4*d,   0.35*w,  0.5*h, -0.4*d,
    -0.5*w, -0.5*h,  0.7*d,   0.5*w, -0.5*h,  0.7*d,   0.5*w, -0.5*h, -0.7*d,  -0.5*w, -0.5*h, -0.7*d,
     0.5*w, -0.5*h,  0.7*d,   0.35*w, 0.5*h,  0.4*d,   0.35*w,  0.5*h, -0.4*d,   0.5*w, -0.5*h, -0.7*d,
    -0.5*w, -0.5*h,  0.7*d,  -0.35*w, 0.5*h,  0.4*d,  -0.35*w,  0.5*h, -0.4*d,  -0.5*w, -0.5*h, -0.7*d,
    -0.35*w, 0.5*h,  0.4*d,   0.35*w, 0.5*h,  0.4*d,   0.0*w,   0.6*h,  0.35*d,
    -0.35*w, 0.5*h, -0.4*d,   0.35*w, 0.5*h, -0.4*d,   0.0*w,   0.6*h, -0.35*d,
     0.35*w, 0.5*h,  0.4*d,   0.35*w, 0.5*h, -0.4*d,   0.0*w,   0.6*h, -0.35*d,  0.0*w,  0.6*h,  0.35*d,
    -0.35*w, 0.5*h,  0.4*d,  -0.35*w, 0.5*h, -0.4*d,   0.0*w,   0.6*h, -0.35*d,  0.0*w,  0.6*h,  0.35*d,
  ]);

  const nFY = 0.3, nFZ = 0.9;
  const normals = new Float32Array([
     0, nFY,  nFZ,   0, nFY,  nFZ,   0, nFY,  nFZ,   0, nFY,  nFZ,
     0, nFY, -nFZ,   0, nFY, -nFZ,   0, nFY, -nFZ,   0, nFY, -nFZ,
     0, 1, 0,   0, 1, 0,   0, 1, 0,   0, 1, 0,
     0, -1, 0,  0, -1, 0,  0, -1, 0,  0, -1, 0,
     nFZ, nFY, 0,  nFZ, nFY, 0,  nFZ, nFY, 0,  nFZ, nFY, 0,
    -nFZ, nFY, 0, -nFZ, nFY, 0, -nFZ, nFY, 0, -nFZ, nFY, 0,
     0, 0.5, 0.87,  0, 0.5, 0.87,  0, 0.5, 0.87,
     0, 0.5, -0.87, 0, 0.5, -0.87, 0, 0.5, -0.87,
     0.87, 0.5, 0,  0.87, 0.5, 0,  0.87, 0.5, 0,  0.87, 0.5, 0,
    -0.87, 0.5, 0, -0.87, 0.5, 0, -0.87, 0.5, 0, -0.87, 0.5, 0,
  ]);

  const texcoords = new Float32Array([
    0.5, 0.5,  0.75, 0.5,  0.75-0.25/8, 1.0,  0.5+0.25/8, 1.0,
    0.5, 0.5,  0.25, 0.5,  0.25+0.25/8, 1.0,  0.5-0.25/8, 1.0,
    0.75, 0.5, 0.5, 0.5,  0.5, 0.0,  0.75, 0.0,
    0.0, 0.5,  0.25, 0.5,  0.25, 1.0,  0.0, 1.0,
    0.0, 0.5,  0.0, 0.0,  0.25, 0.0,  0.25, 0.5,
    0.5, 0.5,  0.5, 0.0,  0.25, 0.0,  0.25, 0.5,
    0.75, 0.0, 1.0, 0.0,  1.0, 0.5,
    0.75, 0.0, 1.0, 0.0,  1.0, 0.5,
    0.75, 0.0, 1.0, 0.0,  1.0, 0.5,  0.75, 0.5,
    0.75, 0.0, 1.0, 0.0,  1.0, 0.5,  0.75, 0.5,
  ]);

  const indices = new Uint16Array([
     0,  1,  2,   0,  2,  3,
     4,  6,  5,   4,  7,  6,
     8,  9, 10,   8, 10, 11,
    12, 14, 13,  12, 15, 14,
    16, 18, 17,  16, 19, 18,
    20, 21, 22,  20, 22, 23,
    24, 25, 26,
    27, 29, 28,
    30, 31, 33,  31, 32, 33,
    34, 36, 35,  34, 37, 36,
  ]);

  return { positions, normals, texcoords, indices };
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
    wrapS: Rn.TextureParameter.ClampToEdge,
    wrapT: Rn.TextureParameter.ClampToEdge,
  });
  const shogiTex = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/shogi_001/shogi.png');

  // Ground: small low floor (no walls), matching the other Havok shogi samples - a
  // 13 x 0.1 x 13 slab at y = -10 that the heap overflows.
  createStaticBody([13, 0.1, 13], [0, -10, 0]);
  const groundMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
  groundMat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4([0.24, 0.25, 0.26, 1]));
  const groundEntity = Rn.MeshHelper.createCube(engine, { material: groundMat });
  groundEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, -10, 0]);
  groundEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([13, 0.1, 13]);
  entities.push(groundEntity);
  createDebugBox([13, 0.1, 13], [0, -10, 0], DEBUG_COLOR_STATIC);

  const pieceW = 1.6;
  const pieceH = 1.6;
  const pieceD = 0.32;
  // Collider matches the other Havok samples' SHOGI_PHYSICS_SIZE = [w, h*1.2, d*1.4].
  const colliderSize = [pieceW, pieceH * 1.2, pieceD * 1.4];

  // Shared physics shape
  const psRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, colliderSize);
  checkResult(psRes[0], 'HP_Shape_CreateBox shogi');
  const pieceShapeId = psRes[1];
  const pmRes = HK.HP_Shape_BuildMassProperties(pieceShapeId);
  checkResult(pmRes[0], 'HP_Shape_BuildMassProperties shogi');
  const pieceMassProps = pmRes[1];

  // Shared material, primitive, mesh — created ONCE for all pieces
  const sharedMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
  sharedMat.setTextureParameter('baseColorTexture', shogiTex, sampler);

  const geo = createShogiGeometry(pieceW, pieceH, pieceD);
  const sharedPrimitive = Rn.Primitive.createPrimitive(engine, {
    indices: geo.indices,
    attributeSemantics: [
      Rn.VertexAttribute.Position.XYZ,
      Rn.VertexAttribute.Normal.XYZ,
      Rn.VertexAttribute.Texcoord0.XY,
    ],
    attributes: [geo.positions, geo.normals, geo.texcoords],
    material: sharedMat,
    primitiveMode: Rn.PrimitiveMode.Triangles,
  });
  const sharedMesh = new Rn.Mesh(engine);
  sharedMesh.addPrimitive(sharedPrimitive);

  // Shared box-shaped collider outline (one line mesh reused by every body).
  const pieceWireMesh = makeLineMesh(boxLinePoints(colliderSize[0], colliderSize[1], colliderSize[2]), makeDebugMaterial(DEBUG_COLOR_DYNAMIC));

  for (let i = 0; i < PIECE_COUNT; i++) {
    const x = (Math.random() - 0.5) * 15;
    const y = (Math.random() + 1.0) * 15;
    const z = (Math.random() - 0.5) * 15;
    const qx = Math.random() - 0.5;
    const qy = Math.random() - 0.5;
    const qz = Math.random() - 0.5;
    const qw = Math.random() - 0.5;
    const qlen = Math.sqrt(qx*qx + qy*qy + qz*qz + qw*qw);

    const bRes = HK.HP_Body_Create();
    checkResult(bRes[0], 'HP_Body_Create shogi');
    const bodyId = bRes[1];
    HK.HP_Body_SetShape(bodyId, pieceShapeId);
    HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
    HK.HP_Body_SetMassProperties(bodyId, pieceMassProps);
    HK.HP_Body_SetPosition(bodyId, [x, y, z]);
    HK.HP_Body_SetOrientation(bodyId, [qx/qlen, qy/qlen, qz/qlen, qw/qlen]);
    HK.HP_World_AddBody(worldId, bodyId, false);
    bodyIds.push(bodyId);

    const entity = Rn.createMeshEntity(engine);
    entity.getMesh().setMesh(sharedMesh);
    entities.push(entity);

    const debugEntity = Rn.createMeshEntity(engine);
    debugEntity.getMesh().setMesh(pieceWireMesh);
    debugEntities.push(debugEntity);
    pieceDebugEntities.push(debugEntity);
  }

  // Camera
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  // Fixed head-on view matching the other Havok shogi samples (eye at (0,0,40) looking at the
  // origin, 45 deg FOV); no auto-rotation.
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0, 0, 40]);
  const cameraComponent = cameraEntity.getCamera();
  // Give the direction as the vector to the target, not as a rotation of the entity: the camera
  // controller orbits the point at its end. By default that point is only 1 unit ahead.
  cameraComponent.direction = Rn.Vector3.subtract(Rn.Vector3.fromCopyArray([0, 0, 0]), cameraEntity.localPosition);
  cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
  cameraComponent.zNear = 0.1;
  cameraComponent.zFar = 1000;
  cameraComponent.setFovyAndChangeFocalLength(45);
  cameraComponent.aspect = window.innerWidth / window.innerHeight;
  window.addEventListener('resize', () => {
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
  });

  // Lights
  const lightEntity1 = Rn.createLightEntity(engine);
  const lc1 = lightEntity1.getLight();
  lc1.type = Rn.LightType.Directional;
  lc1.intensity = 2.1;
  lightEntity1.localEulerAngles = Rn.Vector3.fromCopyArray([-Math.PI / 4, Math.PI / 6, 0]);
  const lightEntity2 = Rn.createLightEntity(engine);
  const lc2 = lightEntity2.getLight();
  lc2.type = Rn.LightType.Directional;
  lc2.intensity = 0.9;
  lightEntity2.localEulerAngles = Rn.Vector3.fromCopyArray([Math.PI / 4, -Math.PI / 4, 0]);

  // RenderPass
  const renderPass = new Rn.RenderPass(engine);
  renderPass.cameraComponent = cameraComponent;
  renderPass.toClearColorBuffer = true;
  renderPass.clearColor = Rn.Vector4.fromCopyArray4([0.17, 0.19, 0.22, 1]);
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

  // 1 ground (no walls) static entity before the piece entities
  const physicsEntityOffset = 1;

  const draw = function() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);

    for (let i = 0; i < bodyIds.length; i++) {
      const [, pos] = HK.HP_Body_GetPosition(bodyIds[i]);
      const [, ori] = HK.HP_Body_GetOrientation(bodyIds[i]);
      const entity = entities[physicsEntityOffset + i];
      entity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      entity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      const debugEntity = pieceDebugEntities[i];
      debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      debugEntity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      if (pos[1] < -15) {
        const nx = (Math.random() - 0.5) * 15;
        const ny = (Math.random() + 1.0) * 15;
        const nz = (Math.random() - 0.5) * 15;
        const qx2 = Math.random() - 0.5;
        const qy2 = Math.random() - 0.5;
        const qz2 = Math.random() - 0.5;
        const qw2 = Math.random() - 0.5;
        const ql = Math.sqrt(qx2*qx2 + qy2*qy2 + qz2*qz2 + qw2*qw2);
        HK.HP_Body_SetPosition(bodyIds[i], [nx, ny, nz]);
        HK.HP_Body_SetOrientation(bodyIds[i], [qx2/ql, qy2/ql, qz2/ql, qw2/ql]);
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
