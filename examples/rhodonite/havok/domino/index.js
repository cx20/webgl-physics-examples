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
const DOMINO_W = 0.2;
const DOMINO_H = 1.8;
const DOMINO_D = 1.5;
const BALL_RADIUS = 0.75;

let HK, worldId, engine;
const entities = [];
const bodyIds = [];

let showWireframe = true;
const debugEntities = [];          // all collider wireframes (W toggles visibility)
const physicsDebugEntities = [];   // per-body wireframes, parallel to bodyIds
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

// The line mesh of an outline helper, reused by every body of the same shape so the debug pass
// stays instanced instead of issuing one draw per collider.
function makeSharedWireMesh(helper) {
  // The helper is a drawable entity at the origin; we only want its mesh, so hide it.
  try { helper.getSceneGraph().isVisible = false; } catch (e) {}
  return helper.getMesh().mesh;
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

function createStaticBody(shapeSize, position) {
  const sRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, shapeSize);
  checkResult(sRes[0], 'HP_Shape_CreateBox static');
  // The reference ground: friction 1 / restitution 1, combined like Babylon's HavokPlugin.
  HK.HP_Shape_SetMaterial(sRes[1], [1.0, 1.0, 1.0, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  const bRes = HK.HP_Body_Create();
  checkResult(bRes[0], 'HP_Body_Create static');
  const bodyId = bRes[1];
  HK.HP_Body_SetShape(bodyId, sRes[1]);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(bodyId, position);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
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

  const grassTex = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/grass.jpg');
  const sampler = new Rn.Sampler(engine, {
    magFilter: Rn.TextureParameter.Linear,
    minFilter: Rn.TextureParameter.Linear,
    wrapS: Rn.TextureParameter.Repeat,
    wrapT: Rn.TextureParameter.Repeat,
  });

  // The reference scene (mirrored along z for this right-handed view): a 40 x 0.4 x 40 grass slab at
  // y = -2, 16 rows of 16 dominoes (0.2 x 1.8 x 1.5) standing on it, and a football (diameter 1.5)
  // above the first piece of each row. Materials as in the reference: ground friction 1 / restitution 1,
  // the dominoes and the balls Babylon's defaults (0.2 / 0.2); every piece weighs 1.
  // Babylon's HavokPlugin combines friction with MINIMUM and restitution with MAXIMUM, so a piece
  // meets the ground with friction 0.2 / restitution 1 and another piece with 0.2 / 0.2.
  const pieceMaterial = [0.2, 0.2, 0.2, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM];

  // Ground
  createStaticBody([40, 0.4, 40], [0, -2, 0]);
  // The reference ground shows the grass picture as it is, so it is not lit.
  const groundMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: false });
  groundMat.setTextureParameter('baseColorTexture', grassTex, sampler);
  const groundEntity = Rn.MeshHelper.createCube(engine, { material: groundMat });
  groundEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, -2, 0]);
  groundEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([40, 0.4, 40]);
  entities.push(groundEntity);
  createDebugBox([40, 0.4, 40], [0, -2, 0], DEBUG_COLOR_STATIC);

  // Shared domino physics shape (HP_Shape_CreateBox takes full side lengths)
  const dsRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, [DOMINO_W, DOMINO_H, DOMINO_D]);
  checkResult(dsRes[0], 'HP_Shape_CreateBox domino');
  const dominoShapeId = dsRes[1];
  HK.HP_Shape_SetMaterial(dominoShapeId, pieceMaterial);
  HK.HP_Shape_SetDensity(dominoShapeId, 1 / (DOMINO_W * DOMINO_H * DOMINO_D));
  const dmRes = HK.HP_Shape_BuildMassProperties(dominoShapeId);
  checkResult(dmRes[0], 'HP_Shape_BuildMassProperties domino');
  const dominoMassProps = dmRes[1];

  // Shared ball physics shape
  const bsRes = HK.HP_Shape_CreateSphere([0, 0, 0], BALL_RADIUS);
  checkResult(bsRes[0], 'HP_Shape_CreateSphere ball');
  const ballShapeId = bsRes[1];
  HK.HP_Shape_SetMaterial(ballShapeId, pieceMaterial);
  HK.HP_Shape_SetDensity(ballShapeId, 1 / (4 / 3 * Math.PI * BALL_RADIUS * BALL_RADIUS * BALL_RADIUS));
  const bmRes = HK.HP_Shape_BuildMassProperties(ballShapeId);
  checkResult(bmRes[0], 'HP_Shape_BuildMassProperties ball');
  const ballMassProps = bmRes[1];

  const footballTex = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/football.png');

  // Pre-build one cube mesh per unique color key
  const cubeMeshByKey = {};
  for (const [key, color] of Object.entries(colorHash)) {
    const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
    mat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4([color[0], color[1], color[2], 1]));
    // Not metallic: the PBR default (metallic 1) reflects no diffuse light, which left the pieces dark.
    mat.setParameter('metallicRoughnessFactor', Rn.Vector2.fromCopyArray2([0, 1]));
    const helper = Rn.MeshHelper.createCube(engine, { material: mat });
    try { helper.getSceneGraph().isVisible = false; } catch (e) {} // hide the origin helper entity
    cubeMeshByKey[key] = helper.getMesh().mesh;
  }

  // Pre-build shared sphere mesh for balls. The reference footballs are emissive white: the picture
  // as it is, not lit.
  const ballMat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: false });
  ballMat.setTextureParameter('baseColorTexture', footballTex, sampler);
  const ballHelper = Rn.MeshHelper.createSphere(engine, {
    radius: BALL_RADIUS,
    widthSegments: 16,
    heightSegments: 16,
    material: ballMat,
  });
  try { ballHelper.getSceneGraph().isVisible = false; } catch (e) {} // hide the origin helper entity
  const sharedBallMesh = ballHelper.getMesh().mesh;

  // Shared collider wireframes: one unit-cube mesh scaled per domino, one sphere mesh per ball.
  const dominoWireMesh = makeSharedWireMesh(makeLineEntity(boxLinePoints(), makeDebugMaterial(DEBUG_COLOR_DYNAMIC)));
  const ballWireMesh = makeSharedWireMesh(makeLineEntity(sphereLinePoints(BALL_RADIUS), makeDebugMaterial(DEBUG_COLOR_DYNAMIC)));

  // 16x16 dominos
  for (let row = 0; row < 16; row++) {
    for (let col = 0; col < 16; col++) {
      const colorKey = dataSet[col + (15 - row) * 16];
      const x1 = -10 + col * 1.5;
      const y1 = -1.8 + DOMINO_H / 2;
      const z1 = 15 - row * 1.8;

      const bRes = HK.HP_Body_Create();
      checkResult(bRes[0], 'HP_Body_Create domino');
      const bodyId = bRes[1];
      HK.HP_Body_SetShape(bodyId, dominoShapeId);
      HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
      HK.HP_Body_SetMassProperties(bodyId, dominoMassProps);
      HK.HP_Body_SetPosition(bodyId, [x1, y1, z1]);
      HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
      HK.HP_World_AddBody(worldId, bodyId, false);
      bodyIds.push(bodyId);

      const entity = Rn.createMeshEntity(engine);
      entity.getMesh().setMesh(cubeMeshByKey[colorKey]);
      entity.getTransform().localScale = Rn.Vector3.fromCopyArray([DOMINO_W, DOMINO_H, DOMINO_D]);
      entities.push(entity);

      const debugEntity = Rn.createMeshEntity(engine);
      debugEntity.getMesh().setMesh(dominoWireMesh);
      debugEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([DOMINO_W, DOMINO_H, DOMINO_D]);
      debugEntities.push(debugEntity);
      physicsDebugEntities.push(debugEntity);
    }
  }

  // 16 balls
  for (let i = 0; i < 16; i++) {
    const x1 = -10.5;
    const y1 = 1.0 + Math.random() * 0.1;
    const z1 = 15 - i * 1.8;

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
    entity.getMesh().setMesh(sharedBallMesh);
    entities.push(entity);

    const debugEntity = Rn.createMeshEntity(engine);
    debugEntity.getMesh().setMesh(ballWireMesh);
    debugEntities.push(debugEntity);
    physicsDebugEntities.push(debugEntity);
  }

  // Camera
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  // Reference view: eye (0, 10, 30) looking at the origin.
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0, 10, 30]);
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

  // Physics entities start at index 1 (after ground)
  const physicsEntityOffset = 1;

  const draw = function() {
    HK.HP_World_Step(worldId, FIXED_TIMESTEP);

    for (let i = 0; i < bodyIds.length; i++) {
      const [, pos] = HK.HP_Body_GetPosition(bodyIds[i]);
      const [, ori] = HK.HP_Body_GetOrientation(bodyIds[i]);
      const entity = entities[physicsEntityOffset + i];
      entity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      entity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);

      const debugEntity = physicsDebugEntities[i];
      debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([pos[0], pos[1], pos[2]]);
      debugEntity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([ori[0], ori[1], ori[2], ori[3]]);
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
