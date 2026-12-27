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

const modelUrl = 'https://cx20.github.io/gltf-test/tutorialModels/IridescenceMetallicSpheres/glTF/IridescenceMetallicSpheres.gltf';
const scale = 1.0;
const PHYSICS_SCALE = 1/10;
let engine;
let world;
const sphereBodies = [];

function syncBody(entity, body) {
  const position = body.getPosition();
  const rotation = body.getQuaternion();
  entity.position = Rn.Vector3.fromCopyArray([position.x, position.y, position.z]);
  entity.rotation = Rn.Quaternion.fromCopyArray([rotation.x, rotation.y, rotation.z, rotation.w]);
}

const canvas = document.getElementById('world');

(async () => {
  engine = await Rn.Engine.init({
    backend: Rn.RenderBackend.WebGL2,
    canvas,
  });

  world = new OIMO.World({
    timestep: 1 / 60,
    iterations: 8,
    gravity: [0, -9.81, 0]
  });
  world.add({
    type: 'box',
    size: [400 * PHYSICS_SCALE, 0.01 * 400 * PHYSICS_SCALE, 400 * PHYSICS_SCALE],
    pos: [0, -15 * PHYSICS_SCALE, 0],
    move: false,
    density: 1,
    friction: 0.2,
    restitution: 0.3
  });

  Rn.MeshRendererComponent.isDepthMaskTrueForTransparencies = true;

  resizeCanvas();
  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    engine.resizeCanvas(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr));
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;
  }

  // Create ForwardRenderPipeline
  const forwardRenderPipeline = new Rn.ForwardRenderPipeline(engine);
  forwardRenderPipeline.setup(canvas.width, canvas.height, {
    isBloom: false,
    isShadow: false,
  });
  
  // Camera
  // Reference view: 30 units from the origin, 60 deg from the vertical, looking down -x.
  const camEye = [25.98, 15, 0];
  const camTarget = [0, 0, 0];
  const cameraEntity = Rn.createCameraControllerEntity(engine);
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray(camEye);
  const cameraComponent = cameraEntity.getCamera();
  // The camera controller orbits the end point of `direction`, and a vertical drag turns about the
  // entity's own X axis. So turn the entity about Y to face the target, and give the direction as the
  // vector to the target in the entity's space; otherwise a camera off the Z axis tilts the wrong way.
  const [dx, dy, dz] = camTarget.map((v, i) => v - camEye[i]);
  cameraEntity.localEulerAngles = Rn.Vector3.fromCopyArray([0, Math.atan2(-dx, -dz), 0]);
  cameraComponent.direction = Rn.Vector3.fromCopyArray([0, dy, -Math.hypot(dx, dz)]);
  cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
  cameraComponent.zNear = 0.1;
  cameraComponent.zFar = 1000.0;
  cameraComponent.setFovyAndChangeFocalLength(45.84);
  cameraComponent.aspect = canvas.width / canvas.height;
  window.addEventListener('resize', () => {
    resizeCanvas();
    forwardRenderPipeline.resize(canvas.width, canvas.height);
    cameraComponent.aspect = canvas.width / canvas.height;
  });

  // Create ground with physics
  const materialGround = Rn.MaterialHelper.createPbrUberMaterial(engine, {
    isLighting: true
  });
  const grassTexture = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/grass.jpg');
  const sampler = new Rn.Sampler(engine, {
    magFilter: Rn.TextureParameter.Linear,
    minFilter: Rn.TextureParameter.Linear,
    wrapS: Rn.TextureParameter.Repeat,
    wrapT: Rn.TextureParameter.Repeat,
  });
  materialGround.setTextureParameter('baseColorTexture', grassTexture, sampler);

  const groundEntity = Rn.MeshHelper.createCube(engine, {
    material: materialGround
  });
  groundEntity.tryToSetTag({
    tag: "type",
    value: "ground"
  });
  groundEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([400 * PHYSICS_SCALE, 0.01 * 400 * PHYSICS_SCALE, 400 * PHYSICS_SCALE]);
  groundEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, -15 * PHYSICS_SCALE, 0]);

  // Load glTF model
  const assets = await Rn.defaultAssetLoader.load({
    mainExpression: (await Rn.GltfImporter.importFromUrl(
      engine,
      modelUrl,
      {
        defaultMaterialHelperArgumentArray: [
          {
            makeOutputSrgb: false,
          },
        ],
      }
    ))
  });

  // Environment Cube
  const envExpression = await createEnvCubeExpression(engine, 'https://cx20.github.io/gltf-test/textures/papermill_hdr', cameraEntity);

  const mainRenderPass = assets.mainExpression.renderPasses[0];
  mainRenderPass.cameraComponent = cameraComponent;
  
  // Add ground to render pass
  mainRenderPass.addEntities([groundEntity]);
  addColliderWireframe('box', [400 * PHYSICS_SCALE, 0.01 * 400 * PHYSICS_SCALE, 400 * PHYSICS_SCALE], groundEntity, true);
  
  // Create physics-enabled spheres based on original model
  const sphereEntities = [];
  const entitiesToRemove = [];
  
  mainRenderPass.entities.forEach(entity => {
    const entityName = entity.uniqueName || entity.getTagValue('name') || '';
    
    // Remove Plane (label) meshes
    if (entityName.includes('Plane')) {
      entitiesToRemove.push(entity);
      console.log('Removing label:', entityName);
    }
    // Process Sphere entities
    else if (entityName.includes('Sphere')) {
      const meshComponent = entity.getMesh();
      if (meshComponent && meshComponent.mesh) {
        const primitive = meshComponent.mesh.getPrimitiveAt(0);
        if (primitive) {
          const transform = entity.getTransform();
          const currentPos = transform.localPosition;
          const currentScale = transform.localScale;
          const material = primitive.material;
          
          // Create new sphere with physics
          const randomX = (Math.random() - 0.5) * 2;
          const randomY = Math.random() * 20;
          const randomZ = (Math.random() - 0.5) * 2;
          
          const physicsSphere = Rn.MeshHelper.createSphere(engine, {
            radius: currentScale.x, // Use original scale as radius
            widthSegments: 32,
            heightSegments: 32,
            material: material,
          });
          
          physicsSphere.getTransform().localPosition = Rn.Vector3.fromCopyArray([
            currentPos.x + randomX,
            currentPos.y + randomY,
            currentPos.z + randomZ
          ]);
          
          physicsSphere.tryToSetTag({
            tag: "type",
            value: "physicsSphere"
          });
          
          sphereEntities.push(physicsSphere);
          sphereBodies.push(world.add({
            type: 'sphere',
            size: [currentScale.x],
            pos: [
              currentPos.x + randomX,
              currentPos.y + randomY,
              currentPos.z + randomZ
            ],
            move: true,
            density: 1,
            friction: 0.1,
            restitution: 0.3
          }));
          mainRenderPass.addEntities([physicsSphere]);
          addColliderWireframe('sphere', [currentScale.x, currentScale.x, currentScale.x], physicsSphere, false);
          
          console.log('Created physics sphere:', entityName, 'at position:', physicsSphere.getTransform().localPosition);
        }
      }
      
      // Mark original sphere for removal
      entitiesToRemove.push(entity);
    }
  });
  
  // Remove original entities from render pass
  entitiesToRemove.forEach(entity => {
    const sceneGraph = entity.getSceneGraph();
    if (sceneGraph) {
      sceneGraph.isVisible = false;
    }
  });
  
  console.log(`Created ${sphereEntities.length} physics spheres and removed ${entitiesToRemove.length} original entities`);
  
  assets.mainExpression.addRenderPasses([createDebugRenderPass(cameraComponent)]);
  await forwardRenderPipeline.setExpressions([envExpression, assets.mainExpression]);

  // IBL Textures
  const diffuseCubeTexture = new Rn.CubeTexture(engine);
  await diffuseCubeTexture.loadTextureImages({
    baseUrl: "https://cx20.github.io/gltf-test/textures/papermill_hdr/diffuse/diffuse",
    isNamePosNeg: true,
    hdriFormat: Rn.HdriFormat.RGBE_PNG,
    mipmapLevelNumber: 1
  });

  const specularCubeTexture = new Rn.CubeTexture(engine);
  await specularCubeTexture.loadTextureImages({
    baseUrl: "https://cx20.github.io/gltf-test/textures/papermill_hdr/specular/specular",
    isNamePosNeg: true,
    hdriFormat: Rn.HdriFormat.RGBE_PNG,
    mipmapLevelNumber: 10
  });
  
  await forwardRenderPipeline.setIBLTextures(diffuseCubeTexture, specularCubeTexture);

  // Set Camera
  Rn.CameraComponent.current = cameraComponent.componentSID;
  const zFar = cameraComponent.zFar * 0.95;
  envExpression.renderPasses[0].entities[0].getTransform().localScale = Rn.Vector3.fromCopy3(-zFar, zFar, zFar);

  // Animation Loop
  let startTime = Date.now();

  const randomNumber = (min, max) => {
    if (min == max) {
      return min;
    }
    const random = Math.random();
    return ((random * (max - min)) + min);
  };

  const getNextPosition = (y) => {
    return Rn.Vector3.fromCopyArray([
      randomNumber(-50, 50) * PHYSICS_SCALE, 
      (randomNumber(0, 200) + y) * PHYSICS_SCALE, 
      randomNumber(-50, 50) * PHYSICS_SCALE
    ]);
  };

  const draw = function (frame) {
    world.step();
    for (let i = 0; i < sphereBodies.length; i++) {
      syncBody(sphereEntities[i], sphereBodies[i]);
    }

    const date = new Date();
    const time = (date.getTime() - startTime) / 1000;
    Rn.AnimationComponent.globalTime = time;
    if (time > Rn.AnimationComponent.endInputValue) {
      startTime = date.getTime();
    }

    // Reset spheres that fall below the ground
    sphereEntities.forEach((sphere, index) => {
      const currentPos = sphere.getTransform().localPosition;
      if (currentPos.y < -100 * PHYSICS_SCALE) {
        const nextPosition = getNextPosition(200);
        sphereBodies[index].resetPosition(nextPosition.x, nextPosition.y, nextPosition.z);
        sphereBodies[index].resetRotation(0, 0, 0);
      }
    });

    syncColliderWireframes();
    engine.process(frame);
  };

  forwardRenderPipeline.startRenderLoop(draw);
})();

async function createEnvCubeExpression(engine, baseuri, cameraEntity) {
  const environmentCubeTexture = new Rn.CubeTexture(engine);
  await environmentCubeTexture.loadTextureImages({
    baseUrl: baseuri + '/environment/environment',
    isNamePosNeg: true,
    hdriFormat: Rn.HdriFormat.LDR_SRGB,
    mipmapLevelNumber: 1
  });

  const sphereMaterial = Rn.MaterialHelper.createEnvConstantMaterial(engine);
  const sampler = new Rn.Sampler(engine, {
    wrapS: Rn.TextureParameter.ClampToEdge,
    wrapT: Rn.TextureParameter.ClampToEdge,
    minFilter: Rn.TextureParameter.Linear,
    magFilter: Rn.TextureParameter.Linear,
  });
  sphereMaterial.setTextureParameter("colorEnvTexture", environmentCubeTexture, sampler);
  sphereMaterial.setParameter("envHdriFormat", Rn.HdriFormat.LDR_SRGB.index);
  sphereMaterial.setParameter("makeOutputSrgb", 0);
  
  const spherePrimitive = new Rn.Sphere(engine);
  spherePrimitive.generate({
    radius: 1,
    widthSegments: 40,
    heightSegments: 40,
    material: sphereMaterial,
  });

  const sphereMesh = new Rn.Mesh(engine);
  sphereMesh.addPrimitive(spherePrimitive);

  const sphereEntity = Rn.createMeshEntity(engine);
  sphereEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([-1, 1, 1]);
  sphereEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([0, 0, 0]);

  const sphereMeshComponent = sphereEntity.getMesh();
  sphereMeshComponent.setMesh(sphereMesh);

  const sphereRenderPass = new Rn.RenderPass(engine);
  sphereRenderPass.addEntities([sphereEntity]);
  sphereRenderPass.cameraComponent = cameraEntity.getCamera();

  const sphereExpression = new Rn.Expression();
  sphereExpression.addRenderPasses([sphereRenderPass]);

  return sphereExpression;
}