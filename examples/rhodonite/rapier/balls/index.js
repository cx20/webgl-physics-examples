import Rn from 'rhodonite';

let entities = [];
const PHYSICS_SCALE = 1/10;
let engine;

let showWireframe = true;
const debugEntities = [];        // all collider wireframes (W toggles visibility)
const ballEntities = [];         // physics-driven ball entities
const ballDebugEntities = [];    // per-ball wireframes, parallel to ballEntities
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

// Static box collider wireframe (full size), placed at a fixed transform.
function createDebugBox(scale, pos, color) {
  const entity = makeLineEntity(boxLinePoints(), makeDebugMaterial(color));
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

const dataSet = [
    {imageFile:"../../../../assets/textures/Basketball.jpg", scale:1.0},
    {imageFile:"../../../../assets/textures/BeachBall.jpg",  scale:0.9},
    {imageFile:"../../../../assets/textures/Football.jpg",   scale:1.0},
    {imageFile:"../../../../assets/textures/Softball.jpg",   scale:0.3},
    {imageFile:"../../../../assets/textures/TennisBall.jpg", scale:0.3},
];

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

    const textures = await Promise.all(dataSet.map(d => Rn.Texture.loadFromUrl(engine, d.imageFile)));

    const sampler = new Rn.Sampler(engine, {
      magFilter: Rn.TextureParameter.Linear,
      minFilter: Rn.TextureParameter.Linear,
      wrapS: Rn.TextureParameter.Repeat,
      wrapT: Rn.TextureParameter.Repeat,
    });

    const materialGround = Rn.MaterialHelper.createPbrUberMaterial(engine, {
        isLighting: true
    });
    const grassTexture = await Rn.Texture.loadFromUrl(engine, '../../../../assets/textures/grass.jpg');
    materialGround.setTextureParameter('baseColorTexture', grassTexture, sampler);
    materialGround.setParameter('metallicRoughnessFactor', Rn.Vector2.fromCopyArray2([0, 1])); // not metallic: PBR's default metallic 1 reflects no diffuse light

    const materialGroundTrans = Rn.MaterialHelper.createPbrUberMaterial(engine, {
        isLighting: true
    });
    // The reference boards are white, lit, emissive 0.5 and half transparent.
    materialGroundTrans.setParameter('baseColorFactor', Rn.Vector4.fromCopyArray4([1, 1, 1, 0.5]));
    materialGroundTrans.setParameter('emissiveFactor', Rn.Vector3.fromCopyArray3([0.5, 0.5, 0.5]));
    materialGroundTrans.setParameter('metallicRoughnessFactor', Rn.Vector2.fromCopyArray2([0, 1]));
    materialGroundTrans.alphaMode = Rn.AlphaMode.Blend;

    // Ground
    const entity1 = Rn.MeshHelper.createCube(engine, {
        physics: {
            use: true,
            engine: 'rapier',
            move: false,
            density: 1,
            friction: 0.4,
            restitution: 0.6,
        },
        material: materialGround
    });
    entity1.tryToSetTag({
        tag: "type",
        value: "ground"
    });
    entity1.scale = Rn.Vector3.fromCopyArray([400 * PHYSICS_SCALE, 4 * PHYSICS_SCALE, 400 * PHYSICS_SCALE]);
    entity1.position = Rn.Vector3.fromCopyArray([0, -15 * PHYSICS_SCALE, 0]);
    entities.push(entity1);
    createDebugBox([400 * PHYSICS_SCALE, 4 * PHYSICS_SCALE, 400 * PHYSICS_SCALE], [0, -15 * PHYSICS_SCALE, 0], DEBUG_COLOR_STATIC);

    // Box walls (shared transparent material)
    const boxDataSet = [
        { size:[50, 50,  5], pos:[ 0, 10,-25] },
        { size:[50, 50,  5], pos:[ 0, 10, 25] },
        { size:[ 5, 50, 50], pos:[-25, 10, 0] },
        { size:[ 5, 50, 50], pos:[ 25, 10, 0] }
    ];

    for (let i = 0; i < boxDataSet.length; i++) {
        const size = boxDataSet[i].size;
        const pos = boxDataSet[i].pos;

        const wallEntity = Rn.MeshHelper.createCube(engine, {
            physics: {
                use: true,
                engine: 'rapier',
                move: false,
                density: 1,
                friction: 0.4,
                restitution: 0.6,
            },
            material: materialGroundTrans
        });
        wallEntity.tryToSetTag({
            tag: "type",
            value: "wall"
        });
        wallEntity.scale = Rn.Vector3.fromCopyArray([size[0] * PHYSICS_SCALE, size[1] * PHYSICS_SCALE, size[2] * PHYSICS_SCALE]);
        wallEntity.position = Rn.Vector3.fromCopyArray([pos[0] * PHYSICS_SCALE, pos[1] * PHYSICS_SCALE, pos[2] * PHYSICS_SCALE]);
        entities.push(wallEntity);
        createDebugBox(
            [size[0] * PHYSICS_SCALE, size[1] * PHYSICS_SCALE, size[2] * PHYSICS_SCALE],
            [pos[0] * PHYSICS_SCALE, pos[1] * PHYSICS_SCALE, pos[2] * PHYSICS_SCALE],
            DEBUG_COLOR_STATIC
        );
    }

    // Pre-build one material per ball type
    const materials = dataSet.map((d, idx) => {
        const mat = Rn.MaterialHelper.createPbrUberMaterial(engine, { isLighting: true });
        mat.setTextureParameter('baseColorTexture', textures[idx], sampler);
        mat.setParameter('metallicRoughnessFactor', Rn.Vector2.fromCopyArray2([0, 1]));
        return mat;
    });

    // Shared ball collider wireframe (unit-radius sphere reused by every ball, scaled per
    // entity by its radius).
    const ballWireHelper = makeLineEntity(sphereLinePoints(1), makeDebugMaterial(DEBUG_COLOR_DYNAMIC));
    try { ballWireHelper.getSceneGraph().isVisible = false; } catch (e) {}
    const ballWireMesh = ballWireHelper.getMesh().mesh;

    populate(materials, ballWireMesh);

    // Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a
    // ball friction 0.4 / restitution 0.8 and mass 1, combined like Babylon's HavokPlugin (friction
    // the smaller, restitution the larger). Rhodonite leaves Rapier's default rule (the average),
    // so set the rules on every collider of its world.
    const rapierWorld = Rn.RapierPhysicsStrategy._getWorld(engine);
    rapierWorld.forEachCollider((collider) => {
        collider.setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min);
        collider.setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Max);
    });

    // camera
    const cameraEntity = Rn.createCameraControllerEntity(engine);
    cameraEntity.localPosition = Rn.Vector3.fromCopyArray([0 * PHYSICS_SCALE, 20 * PHYSICS_SCALE, 300 * PHYSICS_SCALE]);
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

    // Lights as in the reference: two directional lights and no ambient term, a weak one pointing
    // down ((0.2, -1, 0.2), intensity 0.2) and the main one travelling down and away from the
    // camera ((-0.5, -0.5, 0.5) in Babylon's left-handed frame), z mirrored here. Rhodonite shades
    // in linear space, so no one factor matches Babylon's gamma-space lighting everywhere: 1.3 x
    // Babylon's intensities gives the reference's ground (0.77 x the grass). The lights shine along
    // their local -z: turned by x first, then y, -z becomes (-cos x sin y, sin x, -cos x cos y).
    const lights = [
      [0.2 * 1.3, [-Math.asin(1 / Math.hypot(0.2, 1, 0.2)), -Math.PI / 4, 0]], // along (0.2, -1, -0.2)
      [1.3, [-Math.asin(1 / Math.sqrt(3)), Math.PI / 4, 0]], // along (-0.5, -0.5, -0.5)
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
        // Recycle balls that fell off the ground back above the container, as in the reference.
        // Rhodonite drives the entities from the Rapier bodies, so teleport the bodies themselves.
        rapierWorld.forEachRigidBody((body) => {
            if (body.isDynamic() && body.translation().y < -100 * PHYSICS_SCALE) {
                body.setTranslation({
                    x: (-25 + Math.random() * 50) * PHYSICS_SCALE,
                    y: (100 + Math.random() * 100) * PHYSICS_SCALE,
                    z: (-25 + Math.random() * 50) * PHYSICS_SCALE,
                }, true);
                body.setLinvel({ x: 0, y: 0, z: 0 }, true);
                body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            }
        });
        // Sync per-ball collider wireframes to the physics-driven ball transforms.
        for (let i = 0; i < ballEntities.length; i++) {
            const t = ballEntities[i].getTransform();
            const dt = ballDebugEntities[i].getTransform();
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

function populate(materials, ballWireMesh) {
    const max = 150;

    for (let i = 0; i < max; i++) {
        const x = -25 + Math.random() * 50;
        const y = 50 + Math.random() * 100 + i * 0.2;
        const z = -25 + Math.random() * 50;
        const w = 15;

        const pos = Math.floor(Math.random() * dataSet.length);
        const scale = dataSet[pos].scale;
        const radius = (w * scale) / 2;

        const entity = Rn.MeshHelper.createSphere(engine, {
            radius: radius * PHYSICS_SCALE,
            widthSegments: 20,
            heightSegments: 10,
            physics: {
                use: true,
                engine: 'rapier',
                move: true,
                density: 1 / (4 / 3 * Math.PI * (radius * PHYSICS_SCALE) ** 3), // mass 1, as in the reference
                friction: 0.4,
                restitution: 0.8,
            },
            material: materials[pos]
        });
        entity.tryToSetTag({
            tag: "type",
            value: "ball"
        });
        entity.position = Rn.Vector3.fromCopyArray([x * PHYSICS_SCALE, y * PHYSICS_SCALE, z * PHYSICS_SCALE]);
        entities.push(entity);
        ballEntities.push(entity);

        const debugEntity = Rn.createMeshEntity(engine);
        debugEntity.getMesh().setMesh(ballWireMesh);
        const r = radius * PHYSICS_SCALE;
        debugEntity.getTransform().localScale = Rn.Vector3.fromCopyArray([r, r, r]);
        debugEntity.getTransform().localPosition = Rn.Vector3.fromCopyArray([x * PHYSICS_SCALE, y * PHYSICS_SCALE, z * PHYSICS_SCALE]);
        debugEntities.push(debugEntity);
        ballDebugEntities.push(debugEntity);
    }
}

document.body.onload = load;
