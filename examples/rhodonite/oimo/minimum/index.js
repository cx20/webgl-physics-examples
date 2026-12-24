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

let engine;
let world;
let cubeBody;

function syncBody(entity, body) {
    const position = body.getPosition();
    const rotation = body.getQuaternion();
    entity.position = Rn.Vector3.fromCopyArray([position.x, position.y, position.z]);
    entity.rotation = Rn.Quaternion.fromCopyArray([rotation.x, rotation.y, rotation.z, rotation.w]);
}

// Rn.MeshHelper.createCube maps the picture with v = 0 at its top row: the frog stands upside down
// on the side faces, and on the top face its top edge points away from the camera. Set the UVs of
// the two faces that are seen so that the frog stands upright on the cube (front face, vertices
// 8-11) and lies head to the left on the ground (top face, vertices 0-3), as in the Babylon.js
// reference. Call it before the first frame, while the vertex data has not been uploaded yet.
function setFrogUVs(entity) {
    const primitive = entity.tryToGetMesh().mesh.primitives[0];
    const uv = primitive.getAttribute(Rn.VertexAttribute.Texcoord0.XY).getTypedArray();
    uv.set([1, 0, 1, 1, 0, 1, 0, 0], 0);  // top face
    uv.set([0, 1, 1, 1, 1, 0, 0, 0], 16); // front face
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
        const dpr = window.devicePixelRatio || 1;
        engine.resizeCanvas(Math.floor(window.innerWidth * dpr), Math.floor(window.innerHeight * dpr));
        c.style.width = `${window.innerWidth}px`;
        c.style.height = `${window.innerHeight}px`;
    }

    world = new OIMO.World({
      timestep: 1 / 60,
      iterations: 8,
      gravity: [0, -9.81, 0]
    });
    world.add({
      type: 'box',
      size: [20, 0.1, 20],
      pos: [0, -2, 0],
      move: false,
      density: 1,
      friction: 0.1,
      restitution: 0.1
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
    entity1.position = Rn.Vector3.fromCopyArray([0, -2, 0]);
    entity1.scale = Rn.Vector3.fromCopyArray([20, 0.1, 20]);
    entities.push(entity1);
    setFrogUVs(entity1);
    addColliderWireframe('box', [20, 0.1, 20], entity1, true);

    // Cube
    const entity2 = Rn.MeshHelper.createCube(engine, {
        material: material
    });
    entity2.tryToSetTag({
        tag: "type",
        value: "cube"
    });
    entity2.position = Rn.Vector3.fromCopyArray([0, 10, 0]);
    entity2.scale = Rn.Vector3.fromCopyArray([5, 5, 5]);
    entities.push(entity2);
    setFrogUVs(entity2);
    addColliderWireframe('box', [5, 5, 5], entity2, false);
    cubeBody = world.add({
      type: 'box',
      size: [5, 5, 5],
      pos: [0, 10, 0],
      rot: [-10, 0, 10], // the reference's 10 degree tilt, mirrored to a right-handed frame
      move: true,
      density: 1 / 125, // mass 1
      friction: 0.2,
      restitution: 0.5
    });

    const startTime = Date.now();

    // camera
    const cameraEntity = Rn.createCameraControllerEntity(engine);
    // Fixed reference view: eye (0, 2, 20) looking at the origin.
  cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0, 2, 20]);
    const cameraComponent = cameraEntity.getCamera();
    // Give the direction as the vector to the target, not as a rotation of the entity: the camera
    // controller orbits the point at its end. By default that point is only 1 unit ahead.
    cameraComponent.direction = Rn.Vector3.subtract(Rn.Vector3.fromCopyArray([0, 0, 0]), cameraEntity.localPosition);
    cameraComponent.up = Rn.Vector3.fromCopyArray([0, 1, 0]); // the direction setter changes it
    cameraComponent.zNear = 0.1;
    cameraComponent.zFar = 500;
    cameraComponent.setFovyAndChangeFocalLength(45.84);
    cameraComponent.aspect = window.innerWidth / window.innerHeight;
    window.addEventListener('resize', () => {
        cameraComponent.aspect = window.innerWidth / window.innerHeight;
    });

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
