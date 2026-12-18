import Rn from 'rhodonite';

// Collider wireframe overlay; the W key toggles it.
let showWireframe = true;
const debugEntities = [];   // all collider wireframes (W toggles visibility)
const debugLinks = [];      // wireframe / drawn entity pairs, synced every frame
const debugWireMeshes = {};
const DEBUG_COLOR_DYNAMIC = [1.0, 0.5, 0.2, 1.0];
const DEBUG_COLOR_STATIC = [0.2, 1.0, 0.4, 1.0];

// PbrUber + RN_USE_WIREFRAME; the mesh needs un-indexed geometry with barycentric coordinates.
function makeDebugMaterial(color) {
  const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: false, isSkinning: false, isMorphing: false });
  try { mat.addShaderDefine('RN_USE_WIREFRAME'); } catch (e) {}
  try { mat.setParameter('wireframe', Rn.Vector3.fromCopy3(1, 0, 1)); } catch (e) {}
  try { mat.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4(color)); } catch (e) {}
  return mat;
}

// One shared unit mesh per shape and colour, scaled per collider.
function getDebugWireMesh(shape, isStatic) {
  const key = shape + (isStatic ? ':static' : ':dynamic');
  if (!debugWireMeshes[key]) {
    const material = makeDebugMaterial(isStatic ? DEBUG_COLOR_STATIC : DEBUG_COLOR_DYNAMIC);
    const helper = shape === 'sphere'
      ? Rn.MeshHelper.createSphere(engine, { radius: 1, widthSegments: 12, heightSegments: 8, material })
      : Rn.MeshHelper.createCube(engine, { material });
    try { helper.getSceneGraph().isVisible = false; } catch (e) {}
    const mesh = helper.getMesh().mesh;
    try {
      for (const prim of mesh.primitives) prim.convertToUnindexedGeometry();
      mesh._calcBaryCentricCoord();
    } catch (e) { console.warn('baryCentric failed:', e); }
    debugWireMeshes[key] = mesh;
  }
  return debugWireMeshes[key];
}

// Outlines a collider ('box' with its full extents, 'sphere' with its radius on each axis) that
// follows the drawn entity `source`.
function addColliderWireframe(shape, scale, source, isStatic) {
  const debugEntity = Rn.createMeshEntity(engine);
  debugEntity.getMesh().setMesh(getDebugWireMesh(shape, isStatic));
  debugEntity.getTransform().localScale = Rn.Vector3.fromCopyArray(scale);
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

// Collider wireframes are drawn in a second pass on top (no depth test).
function createDebugRenderPass(cameraComponent) {
  const debugRenderPass = new Rn.RenderPass(engine);
  debugRenderPass.cameraComponent = cameraComponent;
  debugRenderPass.toClearColorBuffer = false;
  try { debugRenderPass.isDepthTest = false; } catch (e) {}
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

let engine;
let world;
let cubeBody;

function syncBody(entity, body) {
    const position = body.getPosition();
    const rotation = body.getQuaternion();
    entity.position = Rn.Vector3.fromCopyArray([position.x, position.y, position.z]);
    entity.rotation = Rn.Quaternion.fromCopyArray([rotation.x, rotation.y, rotation.z, rotation.w]);
}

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
      size: [4, 0.1, 4],
      pos: [0, 0, 0],
      move: false,
      density: 1,
      friction: 0.5,
      restitution: 0.2
    });

    const entities = [];

    const texture = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/frog.jpg');

    const sampler = new Rn.Sampler(engine, {
      magFilter: Rn.TextureParameter.Linear,
      minFilter: Rn.TextureParameter.Linear,
      wrapS: Rn.TextureParameter.ClampToEdge,
      wrapT: Rn.TextureParameter.ClampToEdge,
    });
    
    const material = Rn.MaterialHelper.createClassicUberMaterial(engine);
    material.setTextureParameter('diffuseColorTexture', texture, sampler)

    // Ground
    const entity1 = Rn.MeshHelper.createCube(engine, {
        material: material
    });
    entity1.tryToSetTag({
        tag: "type",
        value: "ground"
    });
    entity1.scale = Rn.Vector3.fromCopyArray([4, 0.1, 4]);
    entities.push(entity1);
    addColliderWireframe('box', [4, 0.1, 4], entity1, true);

    // Cube
    const entity2 = Rn.MeshHelper.createCube(engine, {
        material: material
    });
    entity2.tryToSetTag({
        tag: "type",
        value: "cube"
    });
    entity2.position = Rn.Vector3.fromCopyArray([0, 2, 0]);
    entity2.scale = Rn.Vector3.fromCopyArray([1, 1, 1]);
    entities.push(entity2);
    addColliderWireframe('box', [1, 1, 1], entity2, false);
    cubeBody = world.add({
      type: 'box',
      size: [1, 1, 1],
      pos: [0, 2, 0],
      move: true,
      density: 1,
      friction: 0.5,
      restitution: 0.2
    });

    const startTime = Date.now();

    // camera
    const cameraEntity = Rn.createCameraControllerEntity(engine);
    // Fixed reference view (ground is 4 wide at y = 0): eye (0, 0.8, 4) looking at (0, 0.4, 0).
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0, 0.8, 4]);
    cameraEntity.localEulerAngles = Rn.Vector3.fromCopyArray([-Math.atan2(0.4, 4), 0, 0]);
    const cameraComponent = cameraEntity.getCamera();
    cameraComponent.zNear = 0.1;
    cameraComponent.zFar = 100;
    cameraComponent.setFovyAndChangeFocalLength(45.84);
    cameraComponent.aspect = window.innerWidth / window.innerHeight;

    // renderPass
    const renderPass = new Rn.RenderPass(engine);
    renderPass.cameraComponent = cameraComponent;
    renderPass.toClearColorBuffer = true;
    renderPass.clearColor = Rn.Vector4.fromCopyArray4([1, 1, 1, 1]);
    renderPass.addEntities(entities);

    // expression
    const expression = new Rn.Expression();
    expression.addRenderPasses([renderPass, createDebugRenderPass(cameraComponent)]);

    const draw = function(time) {
        world.step();
        syncBody(entity2, cubeBody);
        syncColliderWireframes();
        engine.process([expression]);

        requestAnimationFrame(draw);
    }

    draw();

}

document.body.onload = load;
