import Rn from 'rhodonite';

let engine;
let entityCube;

let showWireframe = true;
const debugEntities = [];     // collider wireframes (W toggles visibility)
let cubeDebugEntity = null;   // dynamic cube wireframe (follows the physics body)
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
        physics: {
            use: true,
            engine: 'rapier',
            move: false,
            density: 1,
            friction: 0.1,
            restitution: 0.1,
        },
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

    // Cube
    const entity2 = Rn.MeshHelper.createCube(engine, {
        physics: {
            use: true,
            engine: 'rapier',
            move: true,
            density: 1 / 125, // mass 1
            friction: 0.2,
            restitution: 0.5,
        },
        material: material
    });
    entity2.tryToSetTag({
        tag: "type",
        value: "cube"
    });
    entity2.position = Rn.Vector3.fromCopyArray([0, 10, 0]);
    // Tilted by 10 degrees about x and z, as in the reference. Babylon.js is left-handed: mirrored to
    // this right-handed frame, the angle about x is negative.
    entity2.localRotation = Rn.Quaternion.fromCopyArray([-0.0868241, 0.0075961, 0.0868241, 0.9924039]);
    entity2.scale = Rn.Vector3.fromCopyArray([5, 5, 5]);
    entities.push(entity2);
    setFrogUVs(entity2);
    entityCube = entity2;

    // Rhodonite's Rapier strategy sets friction and restitution but leaves Rapier's Average
    // combine rule. Rapier has no Babylon.js plugin, so take the reference's effective values:
    // friction combined with Min and restitution with Max, as Babylon's HavokPlugin does.
    Rn.RapierPhysicsStrategy._getWorld().forEachCollider((collider) => {
        collider.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
        collider.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
    });

    // Collider wireframes (green = static ground, orange = dynamic cube)
    createDebugBox([20, 0.1, 20], [0, -2, 0], DEBUG_COLOR_STATIC);
    cubeDebugEntity = createDebugBox([5, 5, 5], [0, 10, 0], DEBUG_COLOR_DYNAMIC);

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
        // Rhodonite's physics drives the cube's transform; keep its wireframe in sync.
        if (cubeDebugEntity && entityCube) {
            const p = entityCube.getTransform().localPosition;
            const q = entityCube.getTransform().localRotation;
            cubeDebugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([p.x, p.y, p.z]);
            cubeDebugEntity.getTransform().localRotation = Rn.Quaternion.fromCopyArray([q.x, q.y, q.z, q.w]);
        }

        engine.process([expression]);

        requestAnimationFrame(draw);
    }

    draw();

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

document.body.onload = load;
