import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import HavokPhysics from '@babylonjs/havok';

const FIXED_TIMESTEP = 1 / 60;
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const SHOW_DEBUG_COLLIDERS = true;
let showWireframe = true;

const dataSet = [
    { imageFile: '../../../../assets/textures/Basketball.jpg', scale: 1.0 },
    { imageFile: '../../../../assets/textures/BeachBall.jpg',  scale: 0.9 },
    { imageFile: '../../../../assets/textures/Football.jpg',   scale: 1.0 },
    { imageFile: '../../../../assets/textures/Softball.jpg',   scale: 0.3 },
    { imageFile: '../../../../assets/textures/TennisBall.jpg', scale: 0.3 },
];

let HK, worldId;
let scene, camera, renderer, controls;

const meshes = [];
const bodyIds = [];
const debugMeshes = [];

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

function createStaticBox(size, pos) {
  const sRes = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, size);
  checkResult(sRes[0], 'HP_Shape_CreateBox static');
  // Materials as in the reference: the ground and the boards friction 0.4 / restitution 0.6, a
  // ball friction 0.4 / restitution 0.8, combined like Babylon's HavokPlugin (friction MINIMUM,
  // restitution MAXIMUM).
  HK.HP_Shape_SetMaterial(sRes[1], [0.4, 0.4, 0.6, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
  const bRes = HK.HP_Body_Create();
  checkResult(bRes[0], 'HP_Body_Create static');
  const bodyId = bRes[1];
  HK.HP_Body_SetShape(bodyId, sRes[1]);
  HK.HP_Body_SetMotionType(bodyId, HK.MotionType.STATIC);
  HK.HP_Body_SetPosition(bodyId, pos);
  HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
  HK.HP_World_AddBody(worldId, bodyId, false);
}

function initThree() {
  const container = document.getElementById('container');
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45.84, window.innerWidth / window.innerHeight, 0.01, 300);
  camera.position.set(0, 2, 30);

  // Lights as in the reference: two directional lights and no ambient term, a weak one pointing
  // down ((0.2, -1, 0.2), intensity 0.2, which casts the shadows) and the main one travelling
  // down and away from the camera ((-0.5, -0.5, 0.5) in Babylon's left-handed frame, z mirrored
  // here). three.js shades in linear space, so no one factor matches Babylon's gamma-space
  // lighting everywhere: 2 x Babylon's intensities gives the reference's ground (0.77 x the grass).
  const shadowLight = new THREE.DirectionalLight(0xffffff, 0.2 * 2);
  shadowLight.position.set(-0.2, 1, 0.2).multiplyScalar(20);
  shadowLight.castShadow = true;
  shadowLight.shadow.camera.left = shadowLight.shadow.camera.bottom = -20;
  shadowLight.shadow.camera.right = shadowLight.shadow.camera.top = 20;
  scene.add(shadowLight);
  const mainLight = new THREE.DirectionalLight(0xffffff, 2);
  mainLight.position.set(0.5, 0.5, 0.5);
  scene.add(mainLight);

  renderer = new THREE.WebGLRenderer();
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x33334b);
  renderer.shadowMap.enabled = true;
  container.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

function initPhysics() {
  const worldRes = HK.HP_World_Create();
  checkResult(worldRes[0], 'HP_World_Create');
  worldId = worldRes[1];
  checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
  checkResult(HK.HP_World_SetIdealStepTime(worldId, FIXED_TIMESTEP), 'HP_World_SetIdealStepTime');

  const grassTexture = new THREE.TextureLoader().load('../../../../assets/textures/grass.jpg');
  grassTexture.colorSpace = THREE.SRGBColorSpace;
  grassTexture.wrapS = grassTexture.wrapT = THREE.RepeatWrapping;
  grassTexture.repeat.set(2, 2);
  const matGround = new THREE.MeshLambertMaterial({ map: grassTexture });
  // The reference boards: white, lit, emissive 0.5 and half transparent.
  const matGroundTrans = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x808080, transparent: true, opacity: 0.5 });
  const geoBox = new THREE.BoxGeometry(1, 1, 1);

  // Ground
  createStaticBox([40, 0.4, 40], [0, -1.5, 0]);
  const groundMesh = new THREE.Mesh(geoBox, matGround);
  groundMesh.scale.set(40, 0.4, 40);
  groundMesh.position.set(0, -1.5, 0);
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
  if (SHOW_DEBUG_COLLIDERS) {
    const dbg = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(40, 0.4, 40)),
      new THREE.LineBasicMaterial({ color: 0x44ee88 })
    );
    dbg.position.set(0, -1.5, 0);
    scene.add(dbg);
  }

  // Walls
  const wallDefs = [
    { size: [5, 5,  0.5], pos: [ 0, 1, -2.5] },
    { size: [5, 5,  0.5], pos: [ 0, 1,  2.5] },
    { size: [0.5, 5, 5], pos: [-2.5, 1,  0] },
    { size: [0.5, 5, 5], pos: [ 2.5, 1,  0] },
  ];

  for (const { size, pos } of wallDefs) {
    createStaticBox(size, pos);
    const wallMesh = new THREE.Mesh(geoBox, matGroundTrans);
    wallMesh.scale.set(size[0], size[1], size[2]);
    wallMesh.position.set(pos[0], pos[1], pos[2]);
    scene.add(wallMesh);
    if (SHOW_DEBUG_COLLIDERS) {
      const dbg = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], size[1], size[2])),
        new THREE.LineBasicMaterial({ color: 0x44ee88 })
      );
      dbg.position.set(pos[0], pos[1], pos[2]);
      scene.add(dbg);
    }
  }

  // Balls
  const loader = new THREE.TextureLoader();
  const textures = dataSet.map(d => {
    const t = loader.load(d.imageFile);
    t.colorSpace = THREE.SRGBColorSpace; // the images are sRGB; without this they are drawn washed out
    return t;
  });
  const geoSphere = new THREE.SphereGeometry(1, 20, 10);

  for (let i = 0; i < 150; i++) {
    const x = -2.5 + Math.random() * 5;
    const y = 5 + Math.random() * 10 + i * 0.02;
    const z = -2.5 + Math.random() * 5;
    const idx = Math.floor(Math.random() * dataSet.length);
    const scale = dataSet[idx].scale;
    const radius = 1.5 * scale * 0.5;

    const ssRes = HK.HP_Shape_CreateSphere([0, 0, 0], radius);
    checkResult(ssRes[0], 'HP_Shape_CreateSphere ball');
    HK.HP_Shape_SetMaterial(ssRes[1], [0.4, 0.4, 0.8, HK.MaterialCombine.MINIMUM, HK.MaterialCombine.MAXIMUM]);
    HK.HP_Shape_SetDensity(ssRes[1], 1 / (4 / 3 * Math.PI * radius ** 3)); // every ball weighs 1
    const smRes = HK.HP_Shape_BuildMassProperties(ssRes[1]);
    checkResult(smRes[0], 'HP_Shape_BuildMassProperties ball');
    const sbRes = HK.HP_Body_Create();
    checkResult(sbRes[0], 'HP_Body_Create ball');
    const bodyId = sbRes[1];
    HK.HP_Body_SetShape(bodyId, ssRes[1]);
    HK.HP_Body_SetMotionType(bodyId, HK.MotionType.DYNAMIC);
    HK.HP_Body_SetMassProperties(bodyId, smRes[1]);
    HK.HP_Body_SetPosition(bodyId, [x, y, z]);
    HK.HP_Body_SetOrientation(bodyId, IDENTITY_QUATERNION);
    HK.HP_World_AddBody(worldId, bodyId, false);
    bodyIds.push(bodyId);

    const mesh = new THREE.Mesh(
      geoSphere,
      new THREE.MeshLambertMaterial({ map: textures[idx] })
    );
    mesh.scale.setScalar(radius);
    mesh.castShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
    if (SHOW_DEBUG_COLLIDERS) {
      const dbg = new THREE.LineSegments(
        sphereOutlineGeometry(radius),
        new THREE.LineBasicMaterial({ color: 0xff8844 })
      );
      scene.add(dbg);
      debugMeshes.push(dbg);
    }
  }
}

function updatePhysics() {
  HK.HP_World_Step(worldId, FIXED_TIMESTEP);
  for (let i = 0; i < bodyIds.length; i++) {
    const [, pos] = HK.HP_Body_GetPosition(bodyIds[i]);
    const [, ori] = HK.HP_Body_GetOrientation(bodyIds[i]);
    meshes[i].position.set(pos[0], pos[1], pos[2]);
    meshes[i].quaternion.set(ori[0], ori[1], ori[2], ori[3]);
    if (SHOW_DEBUG_COLLIDERS && debugMeshes[i]) {
      debugMeshes[i].position.set(pos[0], pos[1], pos[2]);
      debugMeshes[i].quaternion.set(ori[0], ori[1], ori[2], ori[3]);
    }

    if (pos[1] < -10) {
      const x = -2.5 + Math.random() * 5;
      const y = 10 + Math.random() * 10;
      const z = -2.5 + Math.random() * 5;
      HK.HP_Body_SetPosition(bodyIds[i], [x, y, z]);
      HK.HP_Body_SetLinearVelocity(bodyIds[i], [0, 0, 0]);
      HK.HP_Body_SetAngularVelocity(bodyIds[i], [0, 0, 0]);
    }
  }
}

function animate() {
  controls.update();
  requestAnimationFrame(animate);
  renderer.render(scene, camera);
}

async function main() {
  HK = await HavokPhysics();
  initThree();
  initPhysics();
  setInterval(updatePhysics, 1000 / 60);
  animate();
}

// Outline of a sphere: three great circles, drawn slightly larger than the sphere. (A coarse
// wireframe sphere of the same radius has its chords inside a smooth ball mesh, which hides it.)
function sphereOutlineGeometry(radius, segments = 32) {
  const r = radius * 1.01;
  const points = [];
  for (let axis = 0; axis < 3; axis++) {
    for (let i = 0; i < segments; i++) {
      for (const k of [i, i + 1]) {
        const t = (k / segments) * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r;
        if (axis === 0) points.push(0, c, s);
        else if (axis === 1) points.push(c, 0, s);
        else points.push(c, s, 0);
      }
    }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
}

function setWireframeVisible(visible) {
  showWireframe = visible;
  // W can be pressed while Havok is still loading; main() applies the state once the scene exists.
  if (scene) {
    scene.traverse((object) => {
      if (object.isLineSegments) {
        object.visible = visible;
      }
    });
  }
  const hint = document.getElementById('hint');
  if (hint) {
    hint.textContent = 'W: wireframe ' + (visible ? 'ON' : 'OFF');
  }
}

window.addEventListener('keydown', (event) => {
  if (event.repeat) {
    return;
  }
  if (event.code === 'KeyW' || event.key === 'w' || event.key === 'W') {
    setWireframeVisible(!showWireframe);
  }
});

main()
  .then(() => setWireframeVisible(showWireframe))
  .catch(console.error);
