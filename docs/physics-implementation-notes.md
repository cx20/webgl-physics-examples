# Physics Implementation Notes

A technical reference for the physics used in this repository: the third‑party physics
**libraries** that are wired into each renderer, and the bespoke **WGSL compute‑shader physics**
under `wgsl_compute`. It collects the architecture, the algorithms, and — most usefully — the
**gotchas** discovered while building and cross‑checking the samples, so that the dozens of
renderer × engine combinations stay visually and behaviourally consistent.

> Audience: anyone adding a new sample, porting one between renderers, or trying to understand
> why two “identical” samples look different.

---

## 1. How the repository is organised

Samples live under `examples/<renderer>/<engine>/<scene>/`. It is a matrix:

- **Renderers** (16): `ashes`, `babylon-lite`, `babylonjs`, `claygl`, `czpg`, `filament`,
  `glboost`, `grimoirejs`, `hilo3d`, `playcanvas`, `rhodonite`, `threejs`, `webgl1`, `webgl2`,
  `webgpu`, `xenogl`.
- **Physics** (10): `ammo`, `ammo_legacy`, `cannon`, `cannon-es`, `havok`, `oimo`,
  `oimophysics`, `physx`, `rapier`, **`wgsl_compute`**.

The same scene (e.g. *Falling Shogi*, *Falling Marbles*, *Falling Football*) is reproduced across
many cells of the matrix. Because the **scene** is meant to be the constant and only the
**renderer + engine** varies, the single most important rule is:

> **Keep the scene parameters identical across every implementation of a scene** — piece count,
> spawn region, floor size/position, gravity, collider sizes, camera. A reader compares cells
> side by side; any divergence reads as a bug in one of them.

A practical checklist for that is in [§6](#6-cross-implementation-consistency-checklist).

---

## 2. Third‑party physics libraries

All of these are **CPU** engines. The renderer only draws; each frame you step the world and copy
each body’s transform onto the matching mesh/node.

| Engine | Notes |
| --- | --- |
| **Havok** (`havok`) | WASM build (`HavokPhysics()`), low‑level `HP_*` handle API. Fast, stable, good sleeping. Used as the reference for several scenes. |
| **ammo.js** (`ammo`, `ammo_legacy`) | Emscripten port of Bullet. `ammo_legacy` pins an older build for renderers that need it. |
| **cannon / cannon‑es** (`cannon`, `cannon-es`) | Pure‑JS. `cannon-es` is the maintained fork (pinned to `0.20.0`, loaded from jsDelivr `dist/cannon-es.js`). Easy to read, weaker stacking. |
| **Oimo** (`oimo`, `oimophysics`) | Pure‑JS. `oimophysics` is the newer rewrite (pinned to the `1.2.4` tag, loaded from jsDelivr `gh/saharan/OimoPhysics@1.2.4/bin/js/`; npm only has 1.2.2). |
| **PhysX** (`physx`) | WASM build of NVIDIA PhysX ([physx-js-webidl](https://github.com/fabmax/physx-js-webidl), pinned to `2.9.1` = PhysX 5.12). Current releases ship **only as an ES module** (`physx-js-webidl.mjs` + `.wasm` on npm/jsDelivr — no classic `<script>` build, and it refuses to run under Node): map it in the import map and `import initPhysX from 'physx-js-webidl'`. Prefer the qualified names used by upstream (`PhysX.CreateFoundation`, `PhysX.PxShapeFlagEnum.eSIMULATION_SHAPE`, `PhysX.PxIDENTITYEnum.PxIdentity`); the old `PxTopLevelFunctions.prototype.*` / `_emscripten_enum_*()` forms still exist but are legacy. |
| **Rapier** (`rapier`) | Rust/WASM, deterministic, modern API. Pinned to `@dimforge/rapier3d-compat@0.21.0`, imported straight from the published ES module on jsDelivr (`.../dist/rapier.mjs`) — Skypack does not serve this version. |

### 2.1 The universal integration pattern

```text
init:   create world, set gravity, create static colliders (floor/walls), create dynamic bodies
frame:  world.step(fixedDt)
        for each body: read world transform → write to render mesh
        recycle bodies that fell out of bounds
```

Use a **fixed timestep** for the physics step (`1/60` or `1/200`) even though rendering is
variable — it keeps stacking stable and makes samples reproducible.

The Babylon cells are the exception. Babylon.js's physics plugins step by the **real frame time**,
capped at 0.1 s (`useDeltaForWorldStep` defaults to `true`). A `setTimeStep(...)` call in a
Babylon.js sample therefore has no effect. Babylon Lite does the same unless `scene.fixedDeltaMs`
is set, and its samples leave it unset (§5.4). The cells that step a fixed `1/60` per frame run in
real time at 60 fps only. Below 60 fps they fall behind the Babylon cells, and on displays above
60 Hz they run ahead of them.

### 2.2 Library gotchas worth knowing

- **Havok `HP_Shape_CreateBox` takes FULL side lengths, not half‑extents.** This is the single
  most common mistake when porting. If a sample passes “half” values it silently builds a box
  **2× too big**, and the collider wireframe is visibly larger than the mesh. (Bullet/ammo and
  most engines, by contrast, use **half‑extents** for boxes — always check which convention the
  engine you are porting *from* and *to* use.)
- **Havok body teleport must not infer velocity.** When recycling a body by moving it, set the
  transform and then **zero linear and angular velocity**; do not also re‑orient it in a way the
  engine reads as motion. See the Babylon‑specific note in [§5.1](#51-babylonjs--havok).
- **Havok `HP_Shape_CreateConvexHull` / `HP_Shape_CreateMesh` take WASM heap pointers, not typed
  arrays.** Copy the data into the heap (`HK._malloc`, a view on `HK.HEAPU8.buffer`), call
  `HP_Shape_CreateConvexHull(posPtr, numVertices)` /
  `HP_Shape_CreateMesh(posPtr, numVertices, triPtr, numTriangles)`, then `HK._free`. Passing a
  `Float32Array` directly does not throw: the call reports success and returns shape id `0`. The
  WebGL1 / WebGL2 glTF‑physics samples did this and quietly ran on their sphere / box fallback
  shapes — a "mesh shapes may not be supported" warning there means the call is wrong, not the
  Havok build.
- **Havok's debug geometry is inset by the convex radius.** `HP_Shape_CreateDebugDisplayGeometry`
  returns a box, cylinder or convex hull shrunk on every side (a `1 × 1 × 1` box comes back as
  `±0.485`, a cylinder loses `0.015` of radius and of each end, a unit‑cube hull comes back as
  `±0.491`; spheres and capsules are exact). A wireframe built from it lies just *inside* a
  render mesh of the collider's real size and is hidden by it. For a box or cylinder, draw the
  outline from the size you created the shape with instead: the raw WebGL / WebGPU
  `gltf_physics_Basic_Shapes` samples skip the debug geometry for those two types
  (`node.debugShapeType`) and also outline the box / cylinder children of a compound body
  (`node.debugChildOutlines`); `gltf_physics_Materials_Friction` does it for boxes. The cylinder
  outline's rings are circumscribed about the circle, because inscribed chords dip below the
  surface and get hidden again. Drawing the lines without the depth test also reveals them, but
  in a scene with a dense static mesh (the `Basic_Shapes` terrain) its wires then cover every
  body.
- **Collider wireframe boxes: do not scale twice, and centre them on the collider.** In the raw
  WebGL / WebGPU glTF‑physics samples the collider `size` already includes the node's world
  scale, so the overlay matrix is the body's **rotation + translation only**
  (`node.debugTransformMatrix`), then `translate(debugCenter)`, then `scale(debugSize)`. Using
  `node.worldMatrix` applied the scale a second time (a scaled bar got a wireframe far longer
  than itself), and a mesh / convex‑hull collider needs its own bounding‑box centre
  (`debugCenter`) because its vertices are not centred on the node origin.
- **cannon‑es friction over‑grips slopes.** A `ContactMaterial`’s friction is ignored if the two
  `Material`s already set per‑material friction; and the default model makes boxes grip slopes far
  more than other engines. Scenes with ramps need a `FRICTION_SCALE` fudge to match. (See
  `reference_cannon_es_friction_slope`.)
- **PlayCanvas + ammo.js texture/winding quirks.** Pre‑allocate textures at the exact image
  dimensions, use `flipY = false` for custom UVs, fix normal winding, and beware
  `btConvexHullShape` jitter when stacking. (See `reference_playcanvas_ammo_gotchas`.)
- **PlayCanvas `new pc.Texture({width, height})` + `setSource(img)` must use the image's real
  size** (applies to every PlayCanvas sample, Havok ones included). If the texture was already
  drawn before the image arrived, `setSource` uploads with `texSubImage2D` into the pre-allocated
  storage: a smaller allocation (e.g. 72×72 for the 512×512 `grass.jpg`) logs
  `GL_INVALID_VALUE: glTexSubImage2D: Offset overflows texture dimensions` and the texture stays
  **black**. A *larger* allocation (e.g. 512×512 for a 450×271 image) logs nothing, but the image
  only fills a corner of the storage, so the mesh is mostly black. It depends on load timing, so
  it shows up only on some page loads — typically a slow or first, uncached load. To reproduce,
  delay the image responses by a couple of seconds.
- **PlayCanvas renames duplicate sibling nodes.** Its GLB parser appends a counter to the 2nd and
  later children that share a name under one parent (`jointSpaceA`, `jointSpaceA1`, …). A glTF
  node → entity map built by matching names must apply the same rule, or those nodes are silently
  unmapped — in `JointTypes` two of the eleven joints were never created, so the second box of the
  two chained examples fell away.
- **Default materials differ.** Two engines with “default” friction/restitution will pile
  differently. When matching a reference, copy its friction/restitution (or its *lack* of them)
  explicitly rather than relying on defaults.
- **Pin library URLs to a version, tag or commit.** Unpinned URLs break samples silently when
  upstream moves:
  - three.js itself: the `threejs/{ammo,havok,rapier}` samples (`three.module.js`) and the
    `threejs/wgsl_compute` samples (`three.webgpu.js`) import `three@0.187.0` from jsDelivr's
    **npm** path. The bare `cdn.jsdelivr.net/gh/mrdoob/three.js/...` URL serves the
    *dev* branch, and the `gh` path returns sporadic 403s for this repo.
  - three.js **removed `examples/jsm/libs/ammo.wasm.js` in r185**; the `threejs/ammo` samples load
    it from `three@0.184.0`.
  - `kripken/ammo.js` `master` builds no longer work with the Grimoire.js / GLBoost samples
    (`Component Rigid is not found`, or a blank canvas with no error). They pin the 2019 build
    `11b2af2b…`, the same one `threejs/ammo_legacy` uses.
  - PlayCanvas: every `playcanvas/{ammo,havok}` sample maps `playcanvas` and
    `playcanvas/scripts/esm/camera-controls.mjs` to `playcanvas@2.24.3` on jsDelivr's npm path
    (bump both entries together). Four glTF-physics ammo samples (`Filtering`, `JointTypes`,
    `Motion_Properties`, `Triggers`) additionally load ammo.js from the gltf-test
    `libs/playcanvas/dev/ammo/` folder via `PC_ROOT` (see the next bullet).
  - Havok has two sources, chosen by how the sample's `index.js` is loaded. Where it is an ES
    module (`<script type="module">`: all of `babylon-lite`, `threejs`, `playcanvas`, `rhodonite`,
    and the `balls`, `coins`, `cone`, `gltf`, `gltf_physics_*` and `marbles` samples of `webgl1`,
    `webgl2`, `webgpu`), the import map maps `@babylonjs/havok` to
    `esm.sh/@babylonjs/havok@1.3.14/lib/esm/HavokPhysics_es.js` and the sample does
    `import HavokPhysics from '@babylonjs/havok'` and calls `HavokPhysics()` with no `locateFile`.
    Where it is a classic script (`babylonjs`, `filament`, `glboost`, and the remaining `webgl1`,
    `webgl2`, `webgpu` samples), the page loads
    `gltf-test/libs/babylonjs/dev/HavokPhysics_umd.js` (see the next bullet). Either build fetches
    `HavokPhysics.wasm` from next to its script. Do not use `cdn.babylonjs.com/havok/`: it has no
    version in the URL. Keep the two sources on the same release: when gltf-test's `dev` moves to
    a new Havok, bump the `esm.sh` version to match. The build carries no version string — to
    tell which release `dev` holds, compare the hash of its `HavokPhysics.wasm` with
    `lib/umd/HavokPhysics.wasm` of the npm releases (1.3.14 as of 2026-12-08).
  - Versioned folders under `cx20.github.io/gltf-test/libs/` are **deleted when that repo moves
    on**, which silently breaks every sample pointing at them (it happened with Filament
    `v1.70.1`). Libraries loaded from gltf-test are therefore the deliberate exception to pinning
    and use its `dev` folder, which always holds the newest hosted build:
    Rhodonite (`libs/rhodonite/dev/esm/index.js`, all `rhodonite/*` samples), Filament
    (`libs/filament/dev/filament.js`, all `filament/*` samples), the Havok UMD build and the
    PlayCanvas ammo.js files above. The price is that a new upstream release can change or break these samples without
    any commit here — when one misbehaves, check which build `dev` currently serves (Rhodonite
    prints its version in the console banner). It happened with Rhodonite v0.28.0, which renamed
    `Rn.ProcessApproach` to `Rn.RenderBackend` and the `Rn.Engine.init()` option `approach` to
    `backend`: every `rhodonite/*` sample threw `Cannot read properties of undefined (reading
    'WebGL2')` and rendered nothing until it was changed to
    `Rn.Engine.init({ backend: Rn.RenderBackend.WebGL2, canvas })` (`dev` holds v0.28.2 as of
    2026-12-11).
    It also happened with Filament v1.82.0 (2026-12-17): four `filament/havok` samples loaded
    precompiled `.filamat` materials built for v1.81.0 and rendered nothing — see §5.3.
- **Babylon.js factory functions are not constructors.** `new BABYLON.Mesh.CreateBox(...)` throws
  `is not a constructor` on current Babylon.js; call `BABYLON.MeshBuilder.CreateBox(name, {size}, scene)`
  without `new`.

---

## 3. Custom GPU physics (`wgsl_compute`)

These samples run the **entire simulation in a WGSL compute shader** and draw the bodies with an
instanced render pass — no CPU physics engine. There are two families:

- **Spheres** — *Falling Marbles*, *Falling Football*, *Falling Coins/Balls*. Cheap narrow‑phase
  (distance test), so they scale to thousands of bodies with a spatial grid.
- **Oriented boxes (OBB)** — *Falling Shogi*, *Falling Eraser*. Box‑box collision via the
  Separating Axis Theorem, with sleeping so dense heaps settle.

### 3.1 Architecture

Per‑body state is packed into a storage buffer as 4 × `vec4<f32>` (64 bytes):

```wgsl
struct State {
    position   : vec4<f32>,   // xyz + a packed scalar (seed)
    velocity   : vec4<f32>,   // xyz + a packed scalar (sleepTimer)
    rotation   : vec4<f32>,   // quaternion
    angularVel : vec4<f32>,   // xyz
}
```

- **Ping‑pong buffers.** Two state buffers `A`/`B`; the compute reads `src` and writes `dst`, then
  they swap. Bodies read their **neighbours’ previous‑frame state** from `src`, which makes the
  step order‑independent (no race between threads).
- **Sub‑steps.** Each frame runs `SUBSTEPS` (4–8) compute dispatches with `dt = frameDt /
  SUBSTEPS`. More sub‑steps = less penetration per step = more stable stacking, at linear cost.
- **Dispatch.** One thread per body: `dispatchWorkgroups(ceil(COUNT / 64))` with
  `@workgroup_size(64)`, guarded by `if (i >= COUNT) { return; }`.

> **Keep the shader’s `COUNT` and the buffer length in lock‑step.** A hardcoded `const COUNT :
> u32 = 200u` while the buffers hold 150 bodies makes the inner loop read **past the buffer**;
> WebGPU returns zeros, which appear as **phantom colliders at the origin** that shove real bodies
> around. Inject `COUNT` from JS (string‑replace a `__COUNT__` token, or build the WGSL as a
> template literal) so the two can never disagree.

### 3.2 Broad phase: O(N²) → uniform spatial grid (O(N))

The naive narrow loop is `for j in 0..COUNT` — every body tests every other (O(N²)). For a few
hundred bodies on a GPU that is fine; for thousands it is the bottleneck. The marbles/football
samples replace it with a **uniform spatial grid**:

1. **clear** pass: zero the grid (`cs-clear`).
2. **build** pass: each body `atomicAdd`s itself into the cell for its position (`cs-build`,
   capacity‑capped per cell).
3. **step** pass: each body scans only the **3×3×3 neighbouring cells**.

```wgsl
const GRID_X=64u; const GRID_Y=64u; const GRID_Z=64u;
const CELL_CAPACITY=12u;
const CELL_SIZE = /* injected: must be >= the largest body diameter */;
```

- `CELL_SIZE` must be **≥ the largest collision diameter** so the 3×3×3 scan can’t miss an
  overlapping pair. Inject it from JS based on the actual body radius.
- The grid is rebuilt **every sub‑step** (clear → build → step) because positions change each
  sub‑step.
- This turns O(N²) into roughly O(N) and lets the marbles sample run ~1500 bodies smoothly.

### 3.3 Narrow phase

**Spheres** — trivial:

```wgsl
let d = posA - posB; let dist = length(d);
if (dist < rA + rB) { /* overlap: resolve along n = d/dist */ }
```

**OBB (shogi/eraser)** — Separating Axis Theorem using **only the six face normals** (the three
axes of each box), deliberately *not* the edge–edge cross products. Face‑only SAT gives a **stable
face‑direction contact normal** (no jitter/crawl as the minimal axis flips between frames), which
matters far more for a calm heap than the occasional missed deep edge contact.

```wgsl
// minimal penetration over the 6 face axes → contact normal n
// if any axis separates (pen <= 0): no contact
```

### 3.4 Contact resolution

Two parts, applied per contact:

- **Positional (Baumgarte) push‑out** to remove penetration, clamped so a deep overlap can’t
  launch a body:
  `pos += n * min(max(pen - SLOP, 0) * pushFactor * BAUMGARTE, MAX_PUSH)`.
- **Velocity impulse**: a restitution impulse along `n` (only if approaching, `vn < 0`) plus a
  tangential friction impulse. For the box samples the impulse also feeds **angular** velocity via
  `cross(r_i, J)` where `r_i` is the contact lever.

`pushFactor`/`impFactor` are `1.0` against an immovable static (floor/wall) and `0.5` for a
movable pair, so a body is pushed fully out of the floor but only half‑way out of another body
(the other body resolves its half).

### 3.5 Rolling without slipping (spheres)

A sphere that merely translates looks like it is **sliding**. To make it visibly roll, drive the
spin from the contact:

```wgsl
// On the ground, the zero‑velocity contact point gives, for a sphere of radius r:
//   omega_x =  vz / r,   omega_z = -vx / r
let rolling = vec3<f32>(vel.z / r, angVel.y * 0.96, -vel.x / r);
angVel = mix(angVel, rolling, k);
```

> **Get the signs right.** The naïve guess (`-vz/r`, `+vx/r`) spins the ball **backwards** — it
> looks like it is skidding, not rolling. Derive it from “velocity of the contact point = 0”:
> `v = ω × r_contact` with `r_contact = (0,-r,0)` gives `ω_x = v_z/r`, `ω_z = -v_x/r`. With a
> textured ball the wrong sign is obvious; with a plain sphere you can’t tell, which is how such a
> bug survives.

### 3.6 Sleeping & settling (boxes)

A dense heap of thin tiles never fully stops if every body is integrated every frame. Each body
carries a `sleepTimer` (packed into `velocity.w`):

- A body may accumulate sleep time only when it has a **stable support** (the floor or an
  **already‑sleeping** neighbour), is **slow** (`|v| < WAKE_LIN`, `|ω| < WAKE_ANG`), and its
  **push‑out has converged** (`pushMag < PUSH_REST` — so a body still being shoved out of a deep
  overlap does not freeze mid‑penetration and look like it is floating).
- After `SLEEP_TIME`, velocities are zeroed; a sleeping body is treated by its neighbours as an
  **immovable static** (full push‑out, and it counts as stable support) so heaps lock from the
  bottom up.
- A sleeping body still wakes if a fast mover pokes it or its support disappears.

**Toppling tiles upright vs. a natural jumble.** A flat tile balanced on its edge is a *metastable*
state the discrete solver can leave frozen. Two torques manage this:

- A **gravity‑about‑contact torque** `cross(-rAvg, (0,-g,0)) * GTIP` topples a body quickly toward
  a flat rest (it vanishes once balanced, i.e. when the average contact lever is vertical). This
  is the fast, realistic one.
- It **vanishes for a perfectly upright tile** (lever is vertical), so a tiny extra **bias toward
  flat**, applied *only to near‑upright bodies*, breaks that balance.

The decisive trick for a *natural* heap (rather than a tidy flat stack **or** a frozen‑on‑edge
mess) is **when** to apply the toppling torque:

```wgsl
let settledSupport = stableSupport && |v| < WAKE_LIN && |ω| < WAKE_ANG;
if (!settledSupport) { angVel += gravityTipTorque; }   // only topple bodies still in motion
if (abs(zaxis.y) < 0.35) { angVel += smallFlatBias; }  // only un-balance near-upright bodies
```

- A **moving** body is toppled by gravity (fast).
- A body **already slow on a stable support** is left alone, so settled and **buried** bodies
  actually come to rest and **stay put** (otherwise the torque keeps nudging them and the bottom
  of the pile visibly squirms — which is unphysical).
- Bodies sleep at **whatever angle they wedge at**, giving a Havok‑like jumble instead of an
  unnaturally tidy flat stack.

> This is a bespoke OBB solver, not a full rigid‑body engine: it will never match a production
> engine like Havok exactly. The goal is a *plausible, calm* heap with the **same scene
> parameters** as the engine‑backed samples.

### 3.7 Recycling (the “fountain”)

Bodies that spill off the small floor are teleported back to the top instead of being lost:

```wgsl
if (pos.y < RESET_Y) {
    pos = randomSpawnAboveThePlate();
    vel = vec3(0, -0.3, 0);     // small downward kick so it is awake and falls
    rot = randomOrientation();
    angVel = randomTumble();    // so it lands at a varied angle (keeps the jumble)
    sleepTimer = 0;
}
```

A small downward velocity (rather than exactly zero) keeps the recycled body from being considered
asleep in mid‑air.

### 3.8 Falling Coins — fixed‑axis spin model

The *Falling Coins* samples (`wgsl_compute/coins`) use a different rotation scheme from the OBB
boxes. Coins are sphere colliders, so spin has no effect on collisions, but it must look right
visually — a coin tumbling through the air must *spin*, slow down when it hits the floor, and
not accumulate angular error over thousands of frames.

#### State layout (per coin, 4 × `vec4<f32>` = 64 bytes)

```wgsl
struct CoinState {
    position : vec4<f32>,   // xyz = world position, w = seed (packed scalar)
    velocity : vec4<f32>,   // xyz = linear velocity,  w unused
    axis     : vec4<f32>,   // xyz = fixed unit rotation axis (set once at spawn, w unused)
    spin     : vec4<f32>,   // x = accumulated angle (radians), y = per‑coin spin rate (zw unused)
}
```

The key design choice is that **each coin has one fixed rotation axis** assigned at spawn time
(uniformly distributed on the sphere) and a **fixed spin rate** (uniform in `[0.5, 2.0]` rad/s
base). The visible spin is driven by those two constants plus the current linear speed:

```wgsl
const SPIN_BASE    : f32 = 4.0;   // base angular rate multiplier
const SPIN_SPEED_K : f32 = 0.5;   // extra rate per (m/s) of linear speed
const FLOOR_SPIN_F : f32 = 0.3;   // spin factor while on the floor

let inAir      = !onFloor || pos.y - radius > groundY + 0.05;
let spinFactor = select(FLOOR_SPIN_F, 1.0, inAir);
angle += spinRate * (SPIN_BASE + speed * SPIN_SPEED_K) * spinFactor * dt;
```

- **Why fixed axis, not quaternion × angular velocity?** Quaternion integration needs angular
  damping to converge; over many substeps a coin's spin decays to near‑zero and it slides without
  rotating. The fixed‑axis model removes the damping problem: every coin always has its assigned
  rate, driven by how fast it is moving, so coins moving slowly spin slowly and fast‑moving or
  airborne coins tumble quickly.
- **Why `spinFactor`?** Coins tumble freely in air (`spinFactor=1.0`) but visually slow down when
  they touch the floor (`spinFactor=0.3`), mimicking friction without coupling the physics into
  the rotation model.
- **Speed cap.** A `MAX_SPEED = 25 m/s` clamp prevents runaway coins from accumulating infinite
  speed after many substeps of overlapping collisions.

#### Jacobi collision response

The old sequential model accumulated impulses *in‑place* inside the neighbour loop:

```wgsl
// sequential (old)
for j in neighbours { pos += halfCorrection; vel += impulse; }
```

Because reads came from `srcStates` (previous frame) but writes went directly to the
current local `pos`/`vel`, corrections from later neighbours in the scan built on partially‑corrected
state. The scan order isn't random — it follows the grid cell order — so one hemisphere of
contacts consistently "wins", creating a subtle but visible directional drift in dense piles.

The **Jacobi** model accumulates all corrections into separate accumulators and applies once:

```wgsl
// Jacobi (new)
var posCorr = vec3<f32>(0.0);
var velCorr = vec3<f32>(0.0);
for j in neighbours {
    posCorr += halfCorrection;
    velCorr += impulse;
}
pos += posCorr;
vel += velCorr;
```

All inputs come from `srcStates` (the ping‑pong read buffer), so no contact overrides another;
the response to all neighbours is symmetric and order‑independent.

#### Update ordering

The old code applied `pos += vel * dt` before the floor and collision tests, meaning gravity
could push a coin through the floor before the floor correction ran. The Babylon.js‑style
ordering fixes this:

```text
1. gravity        → vel.y -= g * dt
2. coin–coin      → Jacobi posCorr / velCorr
3. floor contact  → clamp pos.y, apply restitution + friction multiplier
4. speed cap      → clamp |vel| to MAX_SPEED
5. position step  → pos += vel * dt     ← always last
6. spin update    → angle += …
7. linear damping → vel *= damping
```

Moving the position step to after all collision corrections means the floor and coin–coin
responses act on the *updated* velocity, not the pre‑collision one, giving more stable stacking.

#### Floor friction

Rather than a full tangential impulse model, the floor applies a simple velocity multiplier to
the horizontal components:

```wgsl
vel.x *= params.friction;   // friction = 0.92
vel.z *= params.friction;
```

This is enough to make coins slow their lateral drift when they land, without the oscillation
that a full Coulomb friction model can introduce in a simple explicit integrator.

---

## 4. Debugging GPU physics

You cannot `console.log` from a compute shader. To diagnose behaviour, **read the state buffer
back to the CPU** every N frames and aggregate it:

1. Add `COPY_SRC` usage to the state buffers and create a mappable readback buffer
   (`COPY_DST | MAP_READ`).
2. After `submit`, `copyBufferToBuffer(latestState, readback)`, then `mapAsync(READ)`; guard with a
   `busy` flag so you never map twice concurrently.
3. Aggregate into an on‑screen overlay: counts of *airborne / settled / asleep*, the **tilt
   distribution** of settled bodies (flat / leaning / standing), max speed, max angular velocity,
   average/max height.

This turns “it looks wrong” into numbers — e.g. it revealed that shogi pieces were freezing at
~74° (standing) rather than settling flat, and later that the bottom of the pile never stopped
moving. **Remove the instrumentation (and the `COPY_SRC`) before committing.**

---

## 5. Renderer‑specific integration gotchas

### 5.1 Babylon.js + Havok

- **Teleporting a body** (recycle): set `body.disablePreStep = false`, move
  `body.transformNode.position`, then `setLinearVelocity(0)` / `setAngularVelocity(0)`. Do **not**
  re‑assign `transformNode.rotationQuaternion` to a new random orientation while teleporting —
  Havok derives a large angular velocity from the orientation jump and the piece **spins up**.
  Re‑enabling the prestep optimisation (`disablePreStep = true`) on the next frame can also leave
  a dynamic body in a bad “animated” state where it **falls slowly or not at all**; the
  battle‑tested pattern across the repo’s Babylon+Havok samples is to leave `disablePreStep =
  false` and simply **not re‑orient** on recycle.
- **Custom collider extents**: `new BABYLON.PhysicsAggregate(mesh, BOX, { ..., extents })` lets you
  give a box a collider size different from the mesh bounding box. `extents` are **full**
  dimensions.
- **Never put the body on a loaded glTF's root.** `result.meshes[0]` of `ImportMeshAsync` is the
  `__root__` node, which has no geometry, so its bounding box is empty. A `PhysicsImpostor` (or a
  `PhysicsAggregate` without `extents`) on it becomes a **zero‑size box**: the model has no
  collision volume, only its origin collides. With Oimo.js and ammo.js the model happens to stay
  upright, so nothing looks wrong; with Cannon.js the point body rotates on impact and the model
  comes to rest on its side or upside down, **inside the ground**, differently on every run.
  Wrap the model instead: create an invisible box sized from
  `mesh.getHierarchyBoundingVectors()`, place it at the centre of those bounds,
  `mesh.setParent(box)` and give the body to the box (the `gltf` samples of
  `babylonjs/{ammo,cannon,oimo,havok}` do this). The box `scene.forceShowBoundingBoxes` draws is the mesh's bounding box, not the
  collider — check the collider with `impostor.getObjectExtents()`.
- **The collider wireframe is on by default, except where it hides the scene.** Samples start
  with `showWireframe = true` so the physics shapes are visible (`W` toggles). Babylon's
  `PhysicsViewer` (and Babylon Lite's `showPhysicsBody`) draws every collider triangle as an opaque
  white line, so spheres, cylinders, convex hulls and dense heaps turn solid white and the
  textures disappear. Those samples start with `showWireframe = false` and the hint
  `W: wireframe OFF`: `balls`, `coins`, `cone`, `eraser`, `football`, `marbles`, `shogi`,
  `gltf_physics_Basic_Shapes`, `gltf_physics_Materials_Restitution` and
  `gltf_physics_Motion_Properties` under `babylonjs/{ammo,cannon,havok,oimo}` and
  `babylon-lite/havok`. Box-only scenes (`minimum`, `box`, `domino`, …) stay on. When changing a
  default, change the flag, the initial hint text in `index.html`, and make sure the code that
  first shows the debug bodies honours the flag.

### 5.2 Babylon.js + WGSL (shared device)

The compute/render passes run on **Babylon’s own WebGPU device** (`engine._device`) and composite
into the scene via a `RenderTargetTexture` + `Layer`. Note the **Y flip**: Babylon’s clip space
differs, so the WGSL vertex shader emits `vec4(clip.x, -clip.y, clip.z, clip.w)`.

### 5.3 Filament + Havok / Rhodonite + Havok

- **Filament**: skip punctual lights at feature level 1 to avoid a froxel UBO crash; remember
  `popRenderable`, colour grading, and the node→entity map. (See
  `reference_filament_havok_gltf_physics`.) Static geometry is often a flat **quad** for the floor
  while the physics body is a thin **box** — keep their top surfaces aligned.
- **Filament: do not load a precompiled `.filamat`.** A compiled material carries a material
  version (the `MAT_VERS` chunk at the start of the file) that must equal the `MATERIAL_VERSION`
  of the Filament build that loads it, and that number follows the release (76 in v1.76.0, 81 in
  v1.81.x, 82 in v1.82.0). On a mismatch `engine.createMaterial()` throws a C++ exception:
  the console shows only a bare number (the exception pointer) from `main().catch()`, the canvas
  stays at 300x150 and nothing is drawn. Because the samples follow gltf-test's `dev` build
  (§2.2), a hosted `.filamat` breaks on every Filament bump until it is recompiled with the
  matching `matc`. No `filament/havok` sample loads one: the primitive scenes emit an **in-code
  glTF (GLB)** and load it through gltfio, whose materials ship inside the Filament build itself —
  solid colours are `baseColorFactor` (linear — convert the sRGB values), tinted textures are
  `baseColorTexture` x `baseColorFactor`, and collider wireframes are `mode: 1` (LINES)
  primitives with `KHR_materials_unlit`.
- **Filament: wind triangles counter-clockwise seen from outside.** gltfio culls back faces, and
  for a `doubleSided` material Filament flips the normal of a back-facing fragment. A ground quad
  wound the wrong way with `doubleSided: true` is therefore shaded as if seen from below (dark, no
  sun, no shadows), and a sphere wound the wrong way shows its far inside surface. Check each
  mesh: `cross(p1 - p0, p2 - p0)` must point the same way as the vertex normals.
- **Filament: a clear colour near white is not the linear value of the sRGB colour.** With the
  `LINEAR` tone mapper these samples use, the output is compressed near white and not quite
  neutral: measured, a clear colour of `0.9` comes out as `(242, 240, 241)`, `1.0` as
  `(249, 247, 248)`. The `gltf_physics_*` background `(247, 247, 249)` is therefore
  `clearColor: [0.96, 1.0, 1.02, 1.0]` — values found by measuring the canvas, not by converting
  the colour. These scenes set no skybox (`scene.setSkybox`), only the IBL.
- **Rhodonite**: entity names carry a `_(NN)` suffix and the `gltfNodeIndex` is unreliable; the
  Havok constraint/trigger API and the wireframe overlay have their own patterns. (See
  `reference_rhodonite_havok_gltf_physics`.)
- **Rhodonite's importer has its own `KHR_physics_rigid_bodies` support** (a built-in Rapier
  backend; present in v0.27.1 and unchanged in v0.28.2), and there is
  no loader option to turn it off. `GltfImporter.importFromUrl` on
  a glTF-physics model therefore logs `KHR_physics_rigid_bodies: … must reference exactly one
  implicit shape` and `… Rapier is not loaded or not initialized; N physics binding(s) were
  skipped`. The `rhodonite/{havok,rapier}/gltf_physics_*` samples drive the engine themselves, so
  they import through an `importModel()` helper that raises `Rn.Logger.default.logLevel` to
  `Rn.LogLevel.Error` for the duration of the import. **Do not call
  `RapierPhysicsStrategy.initialize()`** in these samples — that would switch the built-in
  physics on and simulate every body twice.
- **Rhodonite does not turn the normal around on a back face.** A `doubleSided` material
  (`material.cullFace === false`) is drawn on both sides but lit with the vertex normal as it
  is, so a mesh modelled inside out is black from outside. The floor of
  `Materials_Restitution.glb` is such a mesh (triangles and normals both face into the box;
  its signed volume is negative). The two `rhodonite/*/gltf_physics_Materials_Restitution` cells
  negate the normals of every double-sided primitive with a negative signed volume
  (`fixInsideOutNormals`), before the first frame uploads the vertex data. The hand-written
  shaders of `webgl1` / `webgl2` / `webgpu` need the same care: `if (!gl_FrontFacing) N = -N;`
  (WGSL: `@builtin(front_facing)`) for anything drawn without culling.

### 5.4 Babylon Lite + Havok (glTF Physics extension)

This is the set of [Babylon Lite](https://github.com/BabylonJS/Babylon-Lite) samples under
`examples/babylon-lite/havok/` — the *Falling X* scenes and the seven
**`gltf_physics_*`** examples that load the Khronos
[`KHR_physics_rigid_bodies`](https://github.com/eoineoineoin/glTF_Physics) sample assets
(Basic Shapes, Materials Friction/Restitution, Motion Properties, Filtering, Triggers,
JointTypes). Babylon.js **Lite** is a minimal, WebGPU‑only, tree‑shakeable rewrite with a small
functional API (`createEngine`, `loadGltf`, `createHavokWorld`, `createPhysicsAggregate`, …); it is
**not** the full Babylon.js, so most of [§5.1](#51-babylonjs--havok) does not apply.

Libraries are referenced via an **importmap** in `index.html`
(`@babylonjs/lite`, `@babylonjs/havok`) so `index.js` carries no version string; Havok is
`await HavokPhysics()` (the WASM resolves relative to the mapped ESM module).

**Do not set `scene.fixedDeltaMs`.** It advances the Havok world by that fixed amount on every
rendered frame, whatever time has passed. At 30 fps, a `1000 / 60` setting runs the scene at
half speed, and the `gltf` sample's `1000 / 30` ran it at double speed at 60 fps. Without it,
Lite steps by the frame time and caps it at 100 ms, like Babylon.js (§2.1).

#### No built‑in glTF‑physics loader → parse the glb yourself

Full Babylon.js has a rigid‑body loader that auto‑creates physics from `KHR_physics_rigid_bodies`.
**Lite has none.** Like the three.js / Rhodonite / PlayCanvas ports, fetch the `.glb`, parse its
JSON chunk, and read `extensions.KHR_implicit_shapes.shapes` + `extensions.KHR_physics_rigid_bodies`
(per‑node `collider` / `trigger` / `motion`, plus scene‑level `physicsMaterials`, `collisionFilters`,
`physicsJoints`) yourself.

#### The top‑level anchor pattern (the central gotcha)

The Lite Havok wrapper writes a body’s **world** pose back into its bound node’s **local**
`position`/`rotationQuaternion`, and `loadGltf` puts the whole asset under a synthetic `__root__`
whose **scale.x = −1** (the right‑handed‑glTF → left‑handed‑Babylon flip). So binding a body
directly to a loaded glTF node seeds it from the node’s *local, un‑flipped* transform — the body
(and its W‑key collider wireframe) ends up at the **mirror‑X** of the rendered mesh. This is exactly
the bug that made *Falling Marbles*’ colliders not line up with the marbles.

This describes Lite up to 1.46.0. Since 1.47.0 the physics sync takes the parent transforms into
account ([#985](https://github.com/BabylonJS/Babylon-Lite/pull/985)). The samples keep the pattern
below, which also works with 1.48.0; binding a body directly to a loaded node has not been retried.

The fix used by every `gltf_physics_*` example (and now marbles): give each body an **invisible,
unit‑scale, top‑level anchor** (`createTransformNode`) placed at the Babylon left‑handed world pose,
and **reparent the asset’s own mesh/subtree under that anchor** for the visual:

```text
anchorWorldPose = decompose( F · nodeWorldMatrix )      // F = diag(-1, 1, 1)
anchor.position/rotationQuaternion = anchorWorldPose     // body binds here (top-level → local == world)
subtree.parent = anchor;  subtree.scaling = decompose.scale   // its negative X reproduces the __root__ flip
```

- `nodeWorldMatrix` is the product of the glTF ancestor local TRS — **not** including `__root__`.
- Decompose pushing a negative determinant onto **scale.x** (matching `__root__`). The body gets a
  proper (reflected) quaternion; the visual subtree’s decomposed scale carries the −X, which keeps
  normals/winding correct (and, for marbles, the iridescent IBL — removing the −X turned the spheres
  near‑black). The compose/decompose/`matToQuat` math is worth **unit‑testing in Node** — you cannot
  see a sign error until it renders.

> **Reparenting must update `children`, not just `.parent`.** Setting `subtree.parent = anchor`
> alone is enough for *rendering* and for primitive colliders, but the **mesh/convex shape
> accumulator walks `anchor.children`** — splice the node out of its old `parent.children` and push
> it onto `anchor.children`, or `createPhysicsShape({type: MESH|CONVEX_HULL, …})` throws *“Cannot
> create physics mesh shape without vertex positions.”*

> **Don’t reparent the array you’re iterating.** `for (const n of root.children)` while the reparent
> splices nodes out of `root.children` skips half of them (some marbles stayed frozen at their model
> positions). Iterate a **copy**: `for (const n of [...root.children])`.

#### Camera azimuth is per‑scene

Lite’s `ArcRotateCamera` `alpha` is offset by ~π from full Babylon, **and** each asset’s “front”
faces a different way, so the un‑mirrored scene still needs a per‑example azimuth (`+π/2` for the
Materials scenes, `−π/2` for Motion Properties, …). Expect a *“rotate 180°”* follow‑up per scene;
`beta ≈ π/2.2`.

#### Building colliders with the Lite wrapper

Prefer `createTransformNode` anchors + `createPhysicsShape` + `createPhysicsBody` over aggregates —
it handles every shape uniformly:

- **Primitive**: `createPhysicsShape(world, {type, parameters:{center, extents|radius|pointA/pointB}})`.
  Box `extents` are **FULL** dimensions, same as the full‑Babylon convention (see
  [§2.2](#22-library-gotchas-worth-knowing)). Havok has no tapered capsule/cone (nor do
  Rapier and ammo.js), so a glTF capsule/cylinder with `radiusTop !== radiusBottom` is built as a
  **convex hull**, as the reference's loader (`babylon-gltf-rigid-body-loader`) does: a cone
  frustum from two rings of 30 points (`radiusTop` at `+h/2`, `radiusBottom` at `-h/2`), a
  tapered capsule from the points of its two end spheres (centred at `±h/2`, 16 segments × 8
  latitude steps). Every `gltf_physics_Basic_Shapes` cell has the same
  `taperedShapePoints(type, rTop, rBottom, height)` helper (#534; they used to collapse the shape
  to the average / larger radius, so the collider did not match the mesh). Notes:
  - The wireframe of such a hull is drawn from the shape definition (rings, side lines, cap
    arcs). Havok's own debug geometry is inset by the convex radius (about 0.01) for hulls too,
    so it lies inside the render mesh and is hidden, like its boxes and cylinders.
  - Babylon Lite's `CONVEX_HULL` only accepts a loaded mesh node, so its cell calls
    `HP_Shape_CreateConvexHull` itself and wraps the result as `{ _hkShape, _type }`, the
    library's internal shape layout (checked against the 1.43.0 bundle; re‑check on an upgrade).
  - `RAPIER.ColliderDesc.convexHull` can return `null`; guard it.
  - The two `wgsl_compute` cells already follow the taper in their own solver (per‑cap radii).
- **Mesh / convex**: `createPhysicsShape(world, {type: MESH|CONVEX_HULL, mesh: anchor,
  includeChildMeshes: true})` — it accumulates the reparented subtree’s `_cpuPositions` in
  anchor‑local space (scale included).
- **Loaded `boundMin`/`boundMax` are already WORLD‑space** (`loadGltf` bakes the node world matrix
  via `computeAabb`). Use `boundMax − boundMin` directly; multiplying by the node scale again makes
  colliders 2× too big (this made the *Triggers* boxes huge).

#### Materials, mass, filtering, triggers, joints, compounds

- **Material combine.** `createPhysicsAggregate` defaults friction combine to **MINIMUM**, so a
  zero‑friction floor cancels each body’s friction (both *Materials Friction* boxes slid the same).
  The glTF samples / ports use **MAXIMUM** — override after building the shape:
  `hknp.HP_Shape_SetMaterial(shape._hkShape, [f, f, r, MaterialCombine.MAXIMUM, MaterialCombine.MAXIMUM])`.
- **Mass properties.** `setPhysicsBodyMassProperties(world, body, {mass, centerOfMass, inertia,
  inertiaOrientation})` (inertia component `0` ⇒ locked axis; `mass 0` + motion ⇒ DYNAMIC
  infinite‑mass). `gravityFactor` has **no** wrapper setter — call
  `hknp.HP_Body_SetGravityFactor(body._hkBody, f)` (negative ⇒ balloons float up).
- **Collision filtering.** Map each named `collisionSystems`/`collideWithSystems` to a bit, OR into
  membership/collide masks, apply with `setPhysicsShapeFilterMembershipMask` / `…CollideMask`.
- **Triggers.** `setPhysicsShapeIsTrigger(world, shape, true)` + a STATIC body → bodies pass
  through. `onPhysicsTrigger` only reports ENTERED/EXITED (**not which volume**) — do manual
  distance overlap for per‑volume highlighting. **Do not recolour a loaded PBR mesh’s material**
  (it is already built as a PBR renderable → crash in `buildPbrRenderables`/`addTex`); hide the
  loaded mesh (`setMeshVisible(mesh, false)`) and add a separate primitive + standard material you
  can tint.
- **Joints.** glTF joints are generic 6‑DoF (`limits` with `linearAxes`/`angularAxes` + min/max), so
  build every one as a `SIX_DOF` constraint and lock/limit/free each axis (`LINEAR_X/Y/Z = 0..2`,
  `ANGULAR_X/Y/Z = 3..5`; min == max ⇒ locked, unlisted ⇒ free). The joint frame is a `jointSpace`
  node’s transform relative to its body (F cancels in the body‑relative frame, but apply the body’s
  decomposed scale to the pivot/axes).
- **Kinematic spinners.** Lite’s step **snaps every `ANIMATED` body to its node each pre‑step**, so
  `setPhysicsBodyAngularVelocity` on a kinematic body is overwritten — it won’t spin. Instead
  **rotate its anchor node every step** in `onPhysicsAfterStep` (world‑frame increment `dq · q`); the
  pre‑step teleport carries the body and drives its joint. Angular velocity is a **pseudovector**
  under F: `(ωx, ωy, ωz) → (ωx, −ωy, −ωz)`.
- **Compound bodies.** A node with `motion` but no collider of its own, whose children *are*
  colliders (e.g. a “car” of wheel cylinders + a chassis convex), becomes a
  `createPhysicsShape({type: CONTAINER})`; add each child with
  `addPhysicsShapeChildFromParent(world, container, compoundAnchor, childShape, childTN)` (reparent
  the compound subtree first so `childTN.worldMatrix` is current). Two‑pass: collect the compound’s
  descendant collider nodes into a `consumed` set, then skip them in the main loop. Decorative /
  trigger descendants (the headlights) just ride along visually.

### 5.5 Raw WebGPU (`webgpu/*`) — one uniform buffer per draw

`device.queue.writeBuffer()` does not run in step with the draws of the pass being encoded: every
write made before `queue.submit()` is applied first, and only then does the pass execute. So this
loop draws **all** objects with the last object's uniforms:

```js
for (const node of physicsNodes) {
    writeLineUniforms(sharedUniformBuffer, model, color);   // queue.writeBuffer(...)
    pass.drawIndexed(...);
}
```

Five `webgpu/havok/gltf_physics_*` samples drew their collider wireframes this way and showed a
single box. Give each drawn object its own uniform buffer and bind group, created once (see
`createDebugLineUniforms(node)` there), and call `pass.setBindGroup` per draw. The WebGL versions
of the same loop are fine, because `gl.uniform*` takes effect immediately.

### 5.6 Legacy renderers — placing a camera at a given eye/target

Matching the reference view (see §6) needs an exact eye and target, and three of the older
renderers do not take them at face value:

- **Grimoire.js (`MouseCameraControl`, preset-basic 1.11.20)** — the control builds its orbit
  frame in `$initialized` from a transform that has not been updated yet, so a camera whose eye is
  not level with `center` ends up level and off-axis (and a `rotation` attribute or a pitched
  parent `<object>` only moves the error around). The samples keep the control and fix its frame
  from `index.js` (`aimCamera(ex, ey, ez)`: sets `distance`, `_initialDirection`,
  `_initialRotation`, and clears `_lastCenter` so the next `$update` re-applies it). The background
  is the page's CSS `background`: the render stage clears to transparent, `bgColor` has no effect.
- **GLBoost (camera controller)** — `createCameraController()` multiplies the centre→eye vector
  by `1 / tan(fovy / 2)`. Pre-divide the offset (`eyeScale = Math.tan(fovy / 2)`), or the camera
  sits ~2.4× too far at the reference FOV. Cells without a controller take the raw eye.
- **ClayGL (`OrbitControl`)** — set the view with
  `setOption({ center, distance, alpha, beta })` (`alpha` = elevation in degrees); the camera's own
  `position`/`lookAt` is overwritten on the first update.

Also note the raw `webgl1|webgl2/oimo` shaders carry their own `lookAt()`; its translation column
must be `-dot(u, eye), -dot(v, eye), -dot(w, eye)` — a copy that repeated `u` went unnoticed while
every target was the origin.

### 5.7 Legacy renderers — drawing the collider wireframe

The `W` overlay (static = green, dynamic = orange) has one idiom per renderer; copy the sibling
cell. Things that were not obvious:

- **Grimoire.js** — a geometry type added with `GeometryFactory.addType()` is **not built unless
  the goml declares it** (`<geometry name="collider-box-wire" type="collider-box-wire"/>` before
  `<scene>`); only `quad`, `cube` and `sphere` exist by default. Without the declaration a mesh
  that names the geometry is created without error and simply never draws. The outline is a child
  `mesh` of the rigid node (the node transform *is* the collider), so it needs no per-frame sync;
  the built-in geometries also carry a triangle `indexGroup="wireframe"`, but it has diagonals and
  the default sphere (50×50) is too dense to read.
- **Hilo3d / CZPG / Ashes** — a real `LINES` mesh: `new Hilo3d.Geometry({ mode: LINES, … })` under
  the body mesh; `new CZPG.Mesh(…, { drawMode: CZPG.LINES })` with `GridAxisShader` (its
  `u_colors` palette gives the two colours; toggle with `scene.add` / `scene.remove`); an Ashes
  `Mesh` built with `WebGL2RenderingContext.LINES` on a child entity (toggle with
  `Transform.isVisible`). Ashes 0.3.0 uploads a `vec4` uniform with `uniform4f(location, array)`
  and throws, so the colour uniform is a `vec3`.
- **XenoGL** — one program and one vertex layout per sample, so the outline is the cube drawn a
  second time with `uWire = 1`: the fragment shader keeps only a `fwidth`-wide border of each
  face's 0..1 UVs, and the vertex shader pulls it slightly toward the camera.
- **ClayGL / GLBoost / Rhodonite / three.js** — line meshes (`clay.Mesh.LINES`, `GLBoost.LINES`),
  Rhodonite's line primitives in a second render pass (§5.8), and `EdgesGeometry`
  `LineSegments` parented to the body mesh.
- **An outline that toggles without error can still be invisible** — check it with ON / OFF
  captures on a real GPU. Three causes were found:
  - *three.js*: `WireframeGeometry(new SphereGeometry(r, 8, 6))` (or a coarse `CapsuleGeometry`)
    at the collider's radius has its chords up to 8 % inside a smooth ball mesh, so the depth test
    hides everything but dots at the shared vertices. A sphere is outlined with three great
    circles 1 % larger than the collider (`sphereOutlineGeometry()`, 32 segments), a capsule with
    rings, side lines and cap arcs (`capsuleOutlineGeometry()`).
  - *ClayGL*: opaque meshes are sorted by `renderOrder`, then program, material and geometry —
    not by creation order or depth. Lines with `depthTest = false` are therefore not guaranteed
    to be drawn after the bodies, and in `box` / `domino` / `football` the bodies were drawn over
    them. The outlines are depth-tested instead and 2 % larger than the collider
    (`DEBUG_OUTSET`).
  - *Grimoire.js*: a line box exactly on the edges of the mesh loses the depth test, so the wire
    child is scaled by `WIRE_OUTSET` = 1.03 (the cameras use `near="0.01"`, which leaves little
    depth precision). `grimoirejs/oimo/eraser` still loads grimoirejs-preset-basic 1.9.28, whose
    default material takes `color`; `albedo` / `emission` are ignored there without an error and
    the lines come out white.

### 5.8 Rhodonite / PlayCanvas — thin, depth‑tested collider outlines

Both renderers used to draw the overlay **without the depth test** (Rhodonite as a triangle
wireframe of the whole collider mesh), so a heap of bodies disappeared under the lines of every
collider behind it. The overlay is now a few line segments per collider, depth‑tested, and stays
on by default.

- **One outline per shape, not the triangles.** A box is its 12 edges, a sphere three great
  circles, a cylinder / capsule two rings and four side lines (plus two arcs over each capsule
  cap), a cone its base ring and lines to the apex. A mesh collider is the edges of its triangles
  in Rhodonite (each edge once, vertices welded by position) and its bounding box in PlayCanvas;
  Rhodonite also falls back to the bounding box when the triangles are too small to read as lines
  (mean edge under `DEBUG_MESH_MIN_EDGE` = 0.1 m — the fruit, cross and crate of
  `gltf_physics_Motion_Properties` are 0.03–0.07 m and came out as solid blobs; the
  `Basic_Shapes` terrain is 0.39 m and stays a grid).
- **Draw the outline slightly outside the collider.** A depth‑tested line that lies exactly on
  the surface of the visible mesh is swallowed by it, and neither renderer gives lines a polygon
  offset. PlayCanvas scales the local points by `_DBG_OUTSET` = 1.02, Rhodonite the wire entity by
  `DEBUG_OUTSET` / `DEBUG_SCALE` = 1.03. A ring drawn as an N‑gon needs more than `1 / cos(π/N)`
  to keep its chords outside a round mesh (1.0196 for 16 segments, 1.0086 for 24), so PlayCanvas
  adds another 1 % to its 16‑gon rings. A **mesh** is moved along its vertex normals instead
  (`DEBUG_MESH_OUTSET`): scaling it about its origin does not move every face outwards, and the
  terrain wire came out patchy.
- **PlayCanvas: `app.drawWireAlignedBox()` and `app.drawWireSphere()` are empty stubs in the
  release build** (checked in 2.24.3) — they return without drawing and without an error, so box
  outlines never appeared. Build every outline from `app.drawLines(positions, color, depthTest)`,
  which works in the release build and accepts a single `pc.Color` for all the lines
  (`_drawWireBox()` in the samples).
- **Rhodonite: the second pass must keep the depth buffer.** A `RenderPass` clears depth by
  default, so `isDepthTest = true` alone changes nothing; set `toClearColorBuffer = false`,
  `toClearDepthBuffer = false` and `isDepthTest = true`. A line mesh is
  `Rn.Primitive.createPrimitive(engine, { attributes: [positions], attributeSemantics:
  [Rn.VertexAttribute.Position.XYZ], indices, primitiveMode: Rn.PrimitiveMode.Lines, material })`
  added to a `new Rn.Mesh(engine)` and set on `Rn.createMeshEntity(engine)`; the material is an
  unlit PbrUber with `baseColorFactor`. Bodies of the same shape share one mesh (scaled per
  entity), which keeps the pass instanced.

### 5.9 Safari / iPhone

- **WebGPU needs Safari 26 (iOS 26).** Without it, a sample that only logs the error leaves an
  empty page, and a phone has no console. Show the start-up error in `#hint`, large enough to read.
  A page without a viewport meta tag is shrunk to about 40 % on a phone, so the text must be larger.
- **A viewport meta tag needs a canvas in device pixels**, or the scene gets blurry: the page is then
  about 390 CSS px wide instead of 980. PlayCanvas ignores the pixel ratio by default, even with
  `RESOLUTION_AUTO`; set `app.graphicsDevice.maxPixelRatio = window.devicePixelRatio` before
  `setCanvasResolution()`. three.js needs `renderer.setPixelRatio(window.devicePixelRatio)` before
  `setSize()`. Babylon.js needs `{ adaptToDeviceRatio: true }` in the options of `Engine` or
  `WebGPUEngine`. Rhodonite's `engine.resizeCanvas()` takes device pixels and does not set the CSS size,
  so set `canvas.style.width` / `height` too. Babylon Lite needs nothing: it draws in device pixels by
  default and follows size changes itself. ClayGL and Ashes also draw in device pixels, but need a
  `resize` handler. Hilo3d keeps the canvas at about 1024 pixels unless `Stage` gets `pixelRatio`.
  XenoGL has no size or viewport call: set both by hand. GLBoost's `renderer.resize()` is like
  Rhodonite's. Grimoire.js uses the size of `<goml>` both as the buffer and as CSS pixels: set its
  `width` / `height` in device pixels, and override the size of `.gr-container` and its canvas in the
  style sheet.
- **A `resize` can arrive while a sample is still starting.** Set the canvas size in the handler, but
  return before using GPU objects that do not exist yet.
- **Update the projection on `resize`, not only the canvas and viewport**, or the scene is stretched
  when the phone is rotated. This includes matrices that contain it, such as a floor MVP written once.
  GLBoost and Hilo3d: set `camera.aspect` again. Ashes: also call `Camera.updateProjectionMatrix(cam)`.
  Rhodonite: set `cameraComponent.aspect` again. The `marbles` cells that render through
  `ForwardRenderPipeline` also need `forwardRenderPipeline.resize(w, h)`, which rebuilds the frame
  buffers at the new size and keeps the expressions and the IBL textures.
- **One-finger drags need `touch-action: none` on the canvas** when the camera listens to pointer events
  (PlayCanvas, Filament, Babylon Lite) or touch events (Rhodonite). Otherwise the browser takes the drag
  as a scroll and sends `pointercancel` after the first move. Babylon.js sets it itself. GLBoost,
  Grimoire.js, ClayGL and Hilo3d call `preventDefault()` on the touch events, so they do not need it
  either. Grimoire.js 1.9.28 (`oimo/eraser`) has no touch support; the sample adds it.
- **Rhodonite: give the camera the vector to its target, not a rotation of the entity.** The camera
  controller orbits the end point of `cameraComponent.direction`, by default only 1 unit ahead, so a
  drag turned the camera on the spot and the scene left the view. Set `direction` to target − eye and
  leave the entity unrotated; then set `up` again, because the `direction` setter changes it. A
  double tap is the controller's own reset: it moves the camera to about 0.4 × the start distance.
  That is enough only when the eye is straight ahead of the target on the +Z side. A vertical drag turns
  about the entity's own X axis (the library converts an angle that is already in radians), so from −Z it
  tilts the wrong way and from ±X it hardly tilts at all. There, turn the entity about Y to face the target
  (`atan2(-dx, -dz)` of target − eye) and set `direction` to `(0, dy, -hypot(dx, dz))`, as the
  `marbles`, `coins`, `cone` and `gltf_physics_*` cells do.
- **Havok and PhysX need Safari 16.4 (iOS 16.4).** Their WASM uses SIMD (fixed-width), so an older
  Safari cannot compile it. Rapier needs Safari 15.1 (bulk memory, saturating conversions). The
  ammo.js builds use neither.
- **No engine uses WASM threads.** None declares shared memory, so no COOP/COEP headers are needed.
- **PlayCanvas textures from another origin.** Safari rejects the image ("The operation is
  insecure") unless the asset has `options = { crossOrigin: 'anonymous' }`. Chrome loads it without.
- WebKitGTK (Ubuntu package `webkit2gtk-driver`, with `xvfb-run`) runs the WebGL samples in Safari's
  engine without a Mac. It has no WebGPU, like iOS 18 and earlier.

---

## 6. Cross‑implementation consistency checklist

When a scene exists in several renderer × engine cells, line them up against these. (Concrete
values are from *Falling Shogi*; the principle is general.)

- [ ] **World scale / units.** Model the scene at the **reference's size**, so that gravity can
      stay `-9.81` (next item). Falling time for a height `h` is `t = sqrt(2h/g)`: a `1/10`‑scale
      world with unchanged `g = 9.81` falls `~sqrt(10) ≈ 3×` too fast even when the scaled camera
      frames it the same (*Minimum* did, at 1/5; see §6.1). Scaling gravity by the length scale
      (`g → g * 0.1`) also fixes the motion, but leaves sleep thresholds and solver tolerances at
      the wrong scale; use it only where a cell cannot be rebuilt. A rescale has to cover
      everything, including **hard‑coded spawn
      offsets**: when Hilo3d + Oimo domino was rescaled, `-60 + x * DOT_SIZE` kept its `-60` and
      the pieces spawned far outside the ground. Write offsets as multiples of the unit size
      (`-7.5 * DOT_SIZE + x * DOT_SIZE`) so they follow a rescale.
- [ ] **Gravity magnitude.** `-9.81` everywhere (not a mix of `-9.8 / -9.81 / -10`). In
      OimoPhysics call `world.setGravity()`: assigning `world.gravity` has no effect there (it
      works in Oimo.js). Set it
      explicitly instead of relying on the engine default, because the defaults differ:
      Oimo (`new OIMO.World()`) and Rhodonite's built-in Rapier world
      (`RapierPhysicsStrategy.initialize(RAPIER)`) use `-9.8`; pass `gravity: [0, -9.81, 0]`,
      resp. a world property as the second argument. PlayCanvas's rigidbody system already
      defaults to `-9.81`. A value far from `9.81` in an unscaled world usually hides another bug:
      GLBoost + ammo.js used `-100` because its loop advanced `1/60` s only every 60 ms; the fix
      was the loop interval, not the gravity.
- [ ] **Body count.** Same `PIECE_COUNT` (e.g. 300).
- [ ] **Spawn region.** Same `x,z ∈ ±7.5`, `y ∈ 15..30`.
- [ ] **Recycle threshold.** Same `y < -15`.
- [ ] **Floor.** Same footprint and height **and the same surface level** (e.g. a `13 × 0.1 × 13`
      slab with its top at `y ≈ -9.95`). A heap overflowing a small floor is part of the look.
- [ ] **Collider size = mesh size.** Watch the half‑vs‑full‑extents convention; an oversized
      collider changes how loosely the heap packs and shows up in the wireframe.
- [ ] **Thin static floors tunnel.** A box collider only a few cm thick lets a fast body sink past
      the box centre, flipping the SAT push‑out normal **downward** and dropping the body through.
      Make the **physics** floor thick (its **rendered** plate can stay thin) and keep their top
      surfaces aligned.
- [ ] **Camera.** Same eye/target/FOV (e.g. eye `(0,0,40)`, target origin, 45° vertical FOV) and
      **no auto‑rotation** — comparisons need a fixed, identical viewpoint. The `gltf_physics_*` scenes
      use the camera authored in the model (§6.1).

### 6.1 Reference values per scene

The reference cell is `babylonjs/havok/<scene>`. Babylon.js is left‑handed, so a reference eye
with a negative `z` becomes `+z` in the right‑handed renderers; the vertical FOV is Babylon's
default `0.8` rad (45.84°).

| Scene | Bodies | Ground | Start / recycle | Camera (right‑handed eye → target) |
|-------|--------|--------|-----------------|------------------------------------|
| `balls` | 150 balls, diameter `1.5 × {1, 0.9, 1, 0.3, 0.3}` (mass 1, friction 0.4, restitution 0.8) | `40 × 0.4 × 40` grass slab at `y = -1.5` (2 × 2 tiles, lit); four `5 × 5 × 0.5` boards at `x` or `z = ±2.5`, `y = 1`: white, emissive 0.5, alpha 0.5 (ground and boards friction 0.4, restitution 0.6) | `x,z ∈ ±2.5`, `y = 5 + rand·10 + 0.02·i`; below `-10` → `y ∈ 10..20` | `(0, 2, 30)` → origin, FOV 0.8 rad, background `#33334b` |
| `box` | 256 boxes of size 1.5 (mass 1, friction 1, restitution 0), coloured `dataSet[x + (15 - y) * 16]` | `40 × 0.4 × 40` grass slab at `y = -10` (2 × 2 tiles; friction 1, restitution 1) | `x = -13 + x·1.8 + rand·0.1`, `y = 3 + y·1.8`, `z = rand·0.1`; below `-10` → `x,z ∈ ±2.5`, `y ∈ 20..30`, velocity zeroed | `(0, 3, 30)` → origin, background `#33334b` |
| `cone` | 200 cones, base radius 1, tip radius 0.1, height 4 | `40 × 4 × 40` dark slab at `y = -2`, four `10 × 10 × 1` semi‑transparent walls at `±5` (`y = 5`) | `x,z ∈ ±3.5`, `y ∈ 20..30`; below `-10` → the same region | `(18, 20, 30)` → origin, FOV 60°, background `#3d4047` |
| `domino` | 16 × 16 dominoes `0.2 × 1.8 × 1.5` (mass 1, friction 0.2, restitution 0.2), coloured `dataSet[x + (15 - y) * 16]`; 16 footballs of diameter 1.5 (mass 1, friction 0.2, restitution 0.2), unlit | `40 × 0.4 × 40` grass slab at `y = -2` (2 × 2 tiles; friction 1, restitution 1) | dominoes at `x = -10 + x·1.5`, `z = -15 + y·1.8`, standing on the ground; a football per row at `x = -10.5`, `y ≈ 1.0` that drops onto the first piece | `(0, 10, -30)` → origin (left‑handed; `(0, 10, 30)` with `z` mirrored in right‑handed renderers), FOV 0.8 rad, background `#33334b` |
| `eraser` | 200 erasers `4.0 × 0.8 × 2.0` (half‑extents `2.0 × 0.4 × 1.0`), mass 1 | `20 × 0.1 × 20` grass slab at `y = -10` (4 × 4 tiles), no walls | `x,z ∈ ±6`, `y ∈ 14..28`, random orientation; below `-15` → the same region | `(0, 0, 40)` → origin, FOV 45°, background `(0.5, 0.5, 0.8)` |
| `coins` | one coin per Duck triangle (4212: the first index of each, interval 3); gold / silver / copper discs of diameter `1.0 / 0.8 / 0.6`, sphere colliders of the same diameter (mass 1, friction 0.4, restitution 0.8) | `20 × 20` with its top at `y = -10` (Babylon's default material, friction 0.2, restitution 0.2) | model positions `× 0.1`, `y - 10`; below `-50` → `x,z ∈ ±2.5`, `y ∈ 10..11`, velocity zeroed | `(20.17, 5.81, 11.64)` → `(0, -8, 0)` |
| `gltf` | unscaled Duck, box collider `1.5 × 1.5 × 1.0` (invisible; mass 1, friction 0.5, restitution 0) | `20 × 20` white plane, top at `y = 0`, which renders as a uniform grey of 180 (see the note) | `y = 10`, tilt quaternion `(0.0695, -0.0061, 0.0869, 0.9938)`, angular velocity `(0, 0, 4.5)` | `(0, 14, 15.59)` → `(0, 5, 0)`, background `#33334b` |
| `marbles` | all 343 spheres of the model, radius 1 | `40 × 0.4 × 40` grass (2 × 2 tiles) at `y = -1.5` | the model's own 7 × 7 × 7 grid (spacing 3.5, `±10.5`) plus `0..1` jitter in `x,z`; below `-10` → `x,z ∈ ±5`, `y ∈ 20..40` | `(25.98, 15, 0)` → origin |
| `minimum` | one cube of size 5 (mass 1, friction 0.2, restitution 0.5), frog texture on every face, emissive white | `20 × 0.1 × 20` frog‑textured box at `y = -2` (friction 0.1, restitution 0.1) | `y = 10`, tilted 10° about `x` and `z`; no recycling | `(0, 2, 20)` → origin, background white |

Notes:

- *Falling Coins* camera. The reference builds `ArcRotateCamera(alpha -30°, beta 76°, radius 24)`
  about the origin and **then** calls `setTarget((0, -8, 0))`. `setTarget` keeps the eye where it is
  and recomputes the angles, so the eye stays at `(20.17, 5.81, -11.64)` (left‑handed), 27.07 from
  the new target and 30.66° above it (`beta` 59.34°). Applying the original angles and radius to
  the new target puts the eye 8 too low (`y = -2.19`); every cell did that until it was read back
  from the running reference (`scene.activeCamera.position`). The same trap made
  `babylonjs/wgsl_compute/marbles` look steeply down from far away: it meant the reference view
  about a lower target, so the target now goes into the `ArcRotateCamera` constructor.
- *Falling Coins* body count. `playcanvas/ammo` is the exception: the ammo.js build PlayCanvas
  ships has a fixed heap and aborts with `OOM` at roughly 400 bodies, so that cell places a coin on
  every 12th Duck triangle (351 coins). ammo.js also multiplies the two bodies' material values,
  so its ground is `0.5 / 1.0` to give a coin on the ground the reference's `0.2 / 0.8`.
- *Falling Coins* ground and environment. The reference ground is a white `StandardMaterial` under
  one hemispheric light `(1, 1, 0)`: a flat grey of 218 on screen (not grass). The three.js,
  WebGL1/2/WebGPU, Rhodonite, PlayCanvas and Filament cells draw it unlit in that grey (Rhodonite
  and Filament: linear `0.7083`; PlayCanvas: `useLighting = false` with the grey as `emissive`).
  The papermill panorama behind the heap must show the **sunlit bushes on the left**:
  - Raw WebGL: `loadTexture()` leaves `UNPACK_FLIP_Y_WEBGL` on, and it also flips the
    `ArrayBufferView` faces of a cube map uploaded later, so the sky came out upside down (brick
    walls and windows instead of the forest). Reset it before the cube upload.
  - The equirect → cube conversion of the raw WebGL/WebGPU cells needs `phi + 90°`, and three.js
    needs `scene.backgroundRotation.y = scene.environmentRotation.y = π` (it mirrors cube maps in
    `x`). PlayCanvas needs `scene.skyboxRotation` of 180° about `y`, and `skyboxMip = 0`: mip 1
    blurred the panorama into a yellow haze. Filament needs `IndirectLight.setRotation` of 180°
    about `y`; its skybox follows the IBL rotation.
  - Babylon applies no tone mapping by default. The raw cells' Reinhard `c / (c + 1)` halved the
    metal coins and the sky; they now only clamp. Rhodonite's sky needs `makeOutputSrgb` on: its
    LDR sRGB faces are decoded to linear and came out dark.
  - Rhodonite's metal coins need image‑based lighting (`setIBLCubeMap` with the papermill
    diffuse / specular cube maps, as in its marbles cells), or they render dark. The ~70 cube
    images take seconds to load: they are loaded alongside the Duck and applied once they arrive,
    rather than awaited before the first frame.
- *Duck* ground grey. The reference ground has no material (white) and the only light is a
  hemispheric one from straight above with intensity 0.7, without shadows: the whole ground is a
  flat grey of `0.7 × 255 ≈ 180`, whatever the view. The cells had 89 to 167, or white. Rather than
  rebuilding each renderer's lighting, the ground is made to show that grey:
  - three.js: `MeshBasicMaterial({ color: 0xb4b4b4 })` (unlit).
  - Raw WebGL / WebGPU: the shader multiplies by `max(dot(n, normalize(0.6, 1, 0.5)), …)`, 0.788
    for a face turned up, so the base colour is `0.896` (`0.896 × 0.788 = 0.706`).
  - Rhodonite: an unlit PBR material; its factor is linear and the output is gamma‑encoded, so the
    factor is `(180 / 255)^2.2 = 0.4647` (`180 / 255` came out as 218).
  - Babylon Lite: the same hemispheric light on a white `diffuseColor` (0.5 gave 89).
  - `babylonjs/wgsl_compute`: an unlit `StandardMaterial` with `emissiveColor` `180 / 255` (the
    PBR ground lit by the environment texture was white).
  - PlayCanvas has no hemispheric light. It converts each light term from gamma to linear space,
    adds them, and encodes the sum: a white face shows `(ambient^2.2 + (N·L · intensity)^2.2)^(1/2.2)`
    (measured: ambient 0.35 alone → 89, a directional light of 0.5 alone → 128). Ambient 0.35 plus
    a directional light pointing straight down with intensity
    `(0.7^2.2 - 0.35^2.2)^(1/2.2) = 0.626` gives 180 on the ground and 0.35 on vertical faces, as
    the hemispheric light does.
  The two PlayCanvas cells also drew the collider as a translucent box around the Duck, which
  darkened it; the collider is invisible in the reference (the wireframe toggle shows it).

- *Falling Balls* is lit by two directional lights and **no ambient or hemispheric term**: a weak
  one pointing down (`(0.2, -1, 0.2)`, intensity 0.2, which casts the shadows) and the main one
  (`(-0.5, -0.5, 0.5)`, intensity 1.0, left‑handed; mirror `z` in right‑handed renderers). The
  main light has to travel **away from the camera**: the eye is at `-z`, so its `z` is positive.
  While the camera orbited, a light pointing the other way went unnoticed; with the fixed camera
  it left every ball nearly black. `box`, `domino`, `football`, `cone`, `coins`, `gltf`,
  `marbles`, `shogi` and `eraser` have a hemispheric light and `minimum` an emissive material,
  so they are not sensitive to this.
- *Falling Balls* lighting equivalents. With the `StandardMaterial` formula of the *Domino* note
  below, the ground's top shows `0.77 ×` the grass (`0.2 · 0.96 + 0.58`) and a board
  `min(light + 0.5, 1)`. Every cell was matched on the median colour of the ground band
  (reference `(66, 78, 31)` in a 1280 × 720 capture):
  - Raw WebGL / WebGPU and `wgsl_compute` shaders: `min(c · light + emissive, 1) · texture` with
    `light = 0.2 · max(dot(n, l1), 0) + max(dot(n, l2), 0)`, `l1 = normalize(-0.2, 1, 0.2)`,
    `l2 = normalize(0.5, 0.5, 0.5)` (right‑handed; `babylonjs/wgsl_compute` draws in Babylon's
    left‑handed frame, `(-0.2, 1, -0.2)` and `(0.5, 0.5, -0.5)`). WebGL blending of the boards
    must keep the canvas alpha, `gl.blendFuncSeparate(SRC_ALPHA, ONE_MINUS_SRC_ALPHA, ZERO, ONE)`,
    or the page shows through them. `babylonjs/wgsl_compute` blends the boards into its render
    target, so its `Layer` composites with `ALPHA_PREMULTIPLIED`.
  - ClayGL, GLBoost and PlayCanvas match with Babylon's intensities (0.2 and 1). PlayCanvas shines
    a directional light along the entity's `-Y` (`lookAt(dir)`, then `rotateLocal(90, 0, 0)`).
  - The other linear‑space renderers need a factor that only holds for the ground: three.js 2
    (not `π`), Rhodonite 1.3, Grimoire.js 2, Filament 2.5 lux at exposure 1. No one factor
    matches Babylon's gamma‑space sum everywhere.
  - GLBoost: the Lambert shader adds `ambient light × ambientColor` without the surface colour, so
    an ambient light of 1 with the boards' `ambientColor` 0.5 is their emissive term (every other
    lit material sets `ambientColor` 0). The shader also sums the alpha over the directional
    lights, so with two lights the boards need `baseColor` alpha 0.5 and `opacity` 0.5.
  - Filament: `KHR_materials_specular` on an `alphaMode: 'BLEND'` material makes gltfio draw it
    opaque, so the boards leave it out; the ground keeps `specularFactor 0`.
  - Grimoire.js: a directional light travels along `R · (0, 0, -1)` (the cell sets the rotation
    as a quaternion), and the PBR material has no UV scale, so the ground uses a `tiled-cube`
    geometry with texture coordinates `0..2`.
  - Rhodonite: `metallicRoughnessFactor [0, 1]` (as in *Domino*), the boards `emissiveFactor` 0.5.
- *Falling Balls* materials: the HavokPlugin combines friction `MINIMUM` and restitution `MAXIMUM`,
  so a ball meets the ground, the boards and another ball with friction 0.4 and restitution 0.8.
  The raw Havok cells pass those modes and `HP_Shape_SetDensity(1 / volume)` for mass 1, the Rapier
  cells set Min / Max rules (Rhodonite through `_getWorld()`, as in *Stacked Boxes*); cannon,
  ammo.js (PlayCanvas included) and Oimo keep their own combine. The `wgsl_compute` solver uses
  restitution 0.8 for every ball and one friction value; its friction is a damping of the sliding
  speed per step, not a coefficient.
- *Stacked Boxes* collapses because the **ground bounces the bottom row**: Babylon's
  HavokPlugin combines friction with `MINIMUM` and restitution with `MAXIMUM` (its defaults),
  so a box meets the ground with restitution 1. The raw Havok cells pass the same modes,
  `HP_Shape_SetMaterial(shape, [static, dynamic, restitution, MINIMUM, MAXIMUM])`; with Havok's
  default material the wall lands and stands. Rapier and PhysX have no Babylon.js plugin, so they
  set Min / Max combine rules too (Rapier uses the higher‑priority rule of the two colliders, so
  every collider sets them; Rhodonite's Rapier strategy has no API for it, so its cell sets them on
  the world from `Rn.RapierPhysicsStrategy._getWorld()`). ammo.js, cannon and Oimo keep their own
  combine (product, product, square root of the product), as Babylon's plugins for them do.
- *Stacked Boxes* differences that remain: the Rapier cells get the bounce, but the box above
  stops the bottom box at once and Rapier keeps the 16‑high columns standing. The ammo.js cells,
  `babylonjs/ammo` included, collapse late or only in part; they disable deactivation
  (`setActivationState(4)`) as Babylon's AmmoJSPlugin does. The `wgsl_compute` cells keep their
  own layout (unit boxes, spacing `1.5 × 1.2`, floor at `y = -2`); their stack‑stress solver
  sways the columns rather than collapsing them. The Rapier and `wgsl_compute` walls stood before
  the alignment too.
- Step the boxes in real time (`1/60` per frame at 60 fps). Several cells stepped `1/30` or even
  `1/10` per frame, which made the fall two to six times too fast.
- *Stacked Boxes* lighting is the reference's `StandardMaterial` lit by a hemispheric light
  (`(0, 1, 0)`, ground colour black) and a directional light (`(0, -1, 0.5)`, left‑handed), both
  intensity 1, the same as in *Domino*: Babylon multiplies the colour by the light sum and clamps
  afterwards, so a top face shows `min(c · 1.89, 1)` (the skin `#FFCCCC` white, the cardboard
  pale yellow, the brown bright red), the faces turned to the camera ≈ 0.95 of the colour, and
  the ground's top the grass picture as it is (2 × 2 tiles, not lit). Every box cell uses the
  lights of the domino cell of its renderer (the *Domino* lighting note below has the formula and
  the equivalents); the raw WebGL / WebGPU and `wgsl_compute` shaders compute
  `min(c · light, 1) · texture`. A few renderer details:
  - three.js: `HemisphereLight(0xffffff, 0x000000, Math.PI)` and a `DirectionalLight` of
    intensity `Math.PI` at `(0, 1, 0.5)` (lights are physical); the ground is a
    `MeshBasicMaterial`.
  - GLBoost: `createDirectionalLight(intensity, rotate)` takes the rotation in **degrees**, and
    `R · (0, 1, 0)` points toward the light.
  - Rhodonite: the PBR default `metallic 1` leaves no diffuse, so the boxes set
    `metallicRoughnessFactor [0, 1]`. The ground is drawn unlit.
  - PlayCanvas: an ambient light of 0.5 (`scene.ambientLight` is sRGB, `0.735` ≈ 0.5 linear), a
    directional light of 0.5 straight down and the main one, no shadows; a directional light
    shines along the entity's `-Y`. The grass is unlit with `diffuseMapTiling` 2.
  - ClayGL: the ground uses the unlit `clay.basic` shader.
  - Filament: the ground material is `KHR_materials_unlit`.
  - Grimoire.js uses the domino cells' two lights, still darker than the reference. The ground is
    unlit (`material="new(unlit)"`) with a `tiled-cube` geometry for the 2 × 2 tiles: the two
    lights left its top black.
  Rhodonite draws the faces turned to the camera paler than the reference (cardboard ≈
  `(233, 206, 167)` against `(206, 163, 101)`), with its earlier lights as well.
- *Domino* materials: the reference's `PhysicsAggregate`s pass no friction or restitution for the
  pieces, so they get Babylon's defaults, 0.2 and 0.2; the ground has 1 and 1. Combined by the
  HavokPlugin (friction `MINIMUM`, restitution `MAXIMUM`), a piece meets the ground with friction
  0.2 and restitution 1, and another piece with 0.2 and 0.2. The other cells set the same values
  and the same combine rules as in *Stacked Boxes*; every piece weighs 1 (density = 1 / volume, or
  `mass: 1`; PhysX also sets the inertia, which otherwise stays `(1, 1, 1)`). Step `1/60` per
  frame: several cells stepped `1/30`, and `glboost/cannon` had the dominoes down within 3 s.
- *Domino* placement: the reference places the dominoes at `y = -1`, 0.1 into the ground, and
  Havok lifts them out gently. The other engines throw them (cannon) or stall (Oimo), so every
  other cell stands them on the ground (`y = -1.8 + 0.9`). The `wgsl_compute` cells keep their
  own scripted chain (`2 × 4 × 0.6` dominoes, spacing 3, no footballs, the first row starts
  tipped) seen from the side, `(57, 23.6, 2.5) → (-3, 3.6, 2.5)`; their picture and toppling
  direction match the reference on screen (`babylonjs/wgsl_compute` uses a right‑handed scene so
  that it reads the shared state the same way).
- *Domino* lighting. The reference's `StandardMaterial` computes
  `clamp(diffuseBase · diffuseColor + emissive + ambient, 0, 1) · baseColor`: the **colour** is
  multiplied by the light sum and clamped per channel afterwards, and a **texture** multiplies
  after the clamp. With the hemispheric light (`(0, 1, 0)`, ground colour black) and the
  directional light (`(0, -1, 0.5)`), a face turned up shows `min(c · 1.89, 1)` (cardboard
  `#DCAA6B` reads `(255, 255, 201)`), a face turned to the camera `c · 0.95` and a side
  `c · 0.5`; the grass shows as it is, and the footballs, emissive white, show the picture unlit.
  Equivalents:
  - Raw WebGL / WebGPU and `wgsl_compute` shaders: `min(c · (0.5 + 0.5 · n.y + max(dot(n, l), 0)), 1)`
    with `l = normalize(0, 1, 0.5)` (right‑handed); the side‑view `wgsl_compute` cells use
    `l = normalize(0.5, 1, 0)`, so the light still travels away from the camera.
  - ClayGL and Hilo3d (gamma space, so the result matches): ambient 0.5, a directional light of
    0.5 straight down for the rest of the hemispheric term, and the main directional light.
  - GLBoost: its ambient term is not multiplied by the colour, so five directional lights stand
    in: 1 along the reference's light, 1 from above, 0.5 from the camera's side and 0.5 from
    either side (`±x`).
  - Rhodonite: the same five directional lights (`π` = Babylon's 1), `metallicRoughnessFactor
    [0, 1]`.
  - Filament: two bands of spherical harmonics give the hemispheric term exactly
    (`irradianceSh(2, [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0, …])`, Filament evaluates
    `sh[0] + sh[1] · n.y + …`), a directional light of `π` lux, and the exposure at 1
    (`setExposure(1, 1.2, 100)`).
  - three.js, PlayCanvas, Rhodonite and Filament light in linear space, so a face turned up shows
    `sRGB(linear(c) · 1.89)`: the cardboard comes out tan rather than pale and the brown
    (`#800000`) stays dark red where the reference shows it bright red. In Filament, a colour
    pushed past 1 also shifts in hue (the saturated blue turns a little violet), and the dominoes
    set `KHR_materials_specular` `specularFactor 0`, or the white indirect light greys them. PlayCanvas with
    `GAMMA_NONE` was darker still (the colours stay linearised), so the cells keep the linear
    pipeline.
  - Grimoire.js keeps its own lights: the OimoPhysics cell's two directional lights in all four
    cells (the other three had one light from above, which left the faces turned to the camera
    black). The grass is unlit and tiled 2 × 2, as in the *Stacked Boxes* cells.
- *Domino* differences that remain: the chain runs at each engine's pace (the reference finishes
  in about 8 s; the last dominoes bounce off the ground with restitution 1 in the Havok, Rapier
  and PhysX cells), and the footballs roll back at different speeds.
- *Falling Eraser*: every cell uses the `4.0 × 0.8 × 2.0` eraser. Ten cells used to be
  `2.4 × 0.6 × 1.2`, which made the heap visibly lower from the same camera. With the larger
  body the heap overflows the `20 × 20` floor and the spilled erasers are recycled, so the
  reference keeps raining; the `wgsl_compute` solver spills at first as well, but builds a
  steeper heap that comes to rest within about 40 s. The two probe builds
  `webgpu/{havok,wgsl_compute}/eraser_debug` still use the smaller eraser, because their fixed
  probe poses (`x = -6, -3, 0, 4, 6` at one height) are laid out for it.
- *Falling Marbles* has no container: the lower grid layers start **below** the ground, fall
  straight out and are recycled above it, which is what produces the continuous rain.
- The marbles are metallic. A renderer without image‑based lighting draws them black, so a cell
  that only adds a sky background also needs the IBL cube maps (Rhodonite:
  `meshRenderer.setIBLCubeMap(diffuse, specular)` on each marble entity).
- *Falling Cone* spawns 200 cones in a `7 × 10 × 7` volume, so they start deeply overlapped.
  Havok, Rapier, ammo.js and OimoPhysics push them apart gently; **Oimo.js separates them
  explosively** and throws cones across the scene. The Oimo cells therefore spread the *first*
  drop in height (`y = 20 + rand * 10 + i * 0.5`) and use the plain region only for recycling.
- *Falling Balls* drops 150 balls into a region that cannot hold them without overlap (even
  thousands of random tries leave about 20 overlapping pairs). Havok and ammo.js separate them
  gently. In the Babylon.js cells at the reference scale (`PHYSICS_SCALE = 1/10`), cannon and
  Oimo.js throw them out at 100–200 m/s. Those two cells therefore take, of up to 200 random points
  in the same region, the one that overlaps the balls already placed the least (at most about
  0.25), and use the same search when recycling. Cannon still turns a 0.2 overlap into about
  40 m/s, so its cell also sets `contactEquationRelaxation` 30 (stiffness `1e6`, 20 iterations).
  Resting balls then sink at most a few centimetres.
- The `wgsl_compute` cells keep their own body count and world scale; only their camera
  direction and background follow the reference (in *Stacked Boxes* also the grass floor and the
  lighting, in *Falling Football* the grass floor, in *Cone* the slab's grey-blue top and the
  see-through container walls, alpha 0.6, so that the cones inside stay visible). *Minimum* and
  *Falling Balls* are the exceptions: their `wgsl_compute` cells use the reference scene (for
  *Minimum* see below; *Falling Balls* has the 150 balls of the reference sizes and drop region,
  the ground, the boards and the lights).
- *Falling Football*'s ground shows the grass texture as it is, tiled 2 × 2: the reference's
  hemispheric light (up) and directional light `(0, -1, 0.5)` add up to more than 1 on it and
  Babylon clamps the sum. The other cells draw it unlit.
- *Falling Football*'s balls use their colour as `diffuseColor` **and** `emissiveColor`, so Babylon
  shows `min(1, colour × (1 + light)) × picture` plus a white highlight: the tan and pink balls look
  nearly white, the brown ones red. Lit-only materials leave them dark. How the cells get there (#552):
  - The raw WebGL / WebGPU and `wgsl_compute` cells evaluate that formula in the fragment shader.
  - three.js uses `MeshPhongMaterial` with `emissive` / `emissiveMap` and the reference's two lights
    at intensity π. Babylon adds up light in gamma space, so these cells turn colour management off
    (`ColorManagement.enabled = false`, `outputColorSpace = LinearSRGBColorSpace`); the grass texture
    then must **not** be tagged `SRGBColorSpace`.
  - ClayGL (ambient light) and GLBoost (directional lights from six sides) add the emissive part as light.
  - PlayCanvas, Rhodonite, Filament and Grimoire.js draw the balls unlit with the colour the reference
    shows on the side turned to the camera, `min(1, colour × 1.95)`, without shading or highlight.
    PlayCanvas multiplies unlit materials by `scene.ambientLight`, so it has to be white.
  - The `wgsl_compute` cells keep their own ball size (radius 0.5), start grid and camera distance.
- *Minimum* is built at the reference's scale in every cell: the `20 × 0.1 × 20` floor centred
  at `y = -2`, the size‑5 cube dropped from `y = 10`, the eye at `(0, 2, 20)`. Most cells used to
  model it at 1/5 (a `4 × 0.1 × 4` floor, a unit cube; PlayCanvas at 1/2) with a scaled camera,
  which framed the same but, with the unscaled `-9.81`, fell `√5 ≈ 2.2×` faster. Of the two ways
  out — scaling gravity or modelling at the reference size — the samples take the second, so
  that gravity stays `-9.81` everywhere (#579).
  Moving the floor off the origin (the small cells had its top at `y = 0`) exposed code that only
  worked there: `threejs/physx` created the static body with an identity pose and moved only the
  mesh (the cube stopped in mid‑air above the drawn floor); `webgl1/oimo` overwrote the floor's
  translation with the rotation matrix; the XenoGL cells applied the body position in view
  space (translation × view × rotation instead of view × translation × rotation); Filament's
  cube mesh was a hard‑coded unit cube. Renderer specifics at this size: Ashes applies the camera
  translation twice (`translate` = eye / 2, `lookAt` = `translate` + target − eye); ClayGL's and
  Grimoire.js' built‑in cube is 2 units wide, so the draw scale is half the size.
- *Minimum* materials and start pose. Every engine-backed cell uses the ground's `0.1 / 0.1`
  (friction / restitution), the cube's `0.2 / 0.5` and mass 1 (`density = 1 / 125`; PhysX also needs
  the inertia `m · size² / 6`). The raw Havok, Rapier and PhysX cells set the HavokPlugin's
  combine modes (friction `MINIMUM`, restitution `MAXIMUM`); ammo.js, cannon and Oimo keep
  their own, as Babylon's plugins for them do.
  - The tilt is 10° about `x` and `z` in Babylon's **left‑handed** frame. In a right‑handed
    renderer the angle about `x` (and `y`) changes sign: quaternion
    `(-0.0868, 0.0076, 0.0868, 0.9924)`, Oimo.js `rot: [-10, 0, 10]`. With `[10, 0, 10]` the cube
    leans towards the camera instead of away from it.
  - Set a Babylon.js mesh's rotation **before** creating its `PhysicsAggregate`. The body takes its
    pose when it is created and then overwrites a rotation set afterwards: the reference itself
    dropped the cube level until this was fixed.
  - PhysX's default of 4 position iterations does not resolve the landing on a corner, and the cube
    rolls onto another face; `setSolverIterationCounts(16, 1)` lets it rest on its base (8 is enough).
  - OimoPhysics: `world.gravity = …` has **no effect** (the world keeps its default `-9.80665`);
    call `world.setGravity(new OIMO.Vec3(0, -9.81, 0))`.
- *Minimum* is judged mostly by the texture, so its orientation is part of the scene: on the
  cube's **front** face the frog is upright and not mirrored; on the floor's **top** face it
  lies with its head to the **left** as seen from the camera (picture‑up → `-x`, picture‑right
  → away from the camera). The renderers' box UVs differ. Where the built‑in box draws the
  picture upright on the top face (its top edge away from the camera), the cell turns the
  top‑face UVs a quarter turn:
  - three.js and ClayGL (flip‑Y, `v = 1` is the picture top): `(u, v) → (v, 1 − u)`.
  - PlayCanvas (`v = 0` is the picture top): `(u, v) → (1 − v, u)`.
  - Hilo3D sets the top face with `setTopUV([[0, 0], [0, 1], [1, 1], [1, 0]])`.
  - The wrong direction gives a head‑**right** frog, which is not mirrored and so easy to miss.
  - Rhodonite, GLBoost, CZPG, Ashes and Filament get explicit front and top UVs; the raw WebGL /
    WebGPU / XenoGL cells flip the image on upload (`UNPACK_FLIP_Y_WEBGL`, `flipY: true`,
    `imageOrientation: 'flipY'`) and set their top‑face coordinates to match.
  - Grimoire.js uses a custom `frog-ground` geometry type for the floor.
  - Grimoire.js draws *Minimum* with preset-basic's default unlit material, i.e. without loading
    `grimoirejs-forward-shading`: lit by it, the floor's top was black.
- Other *Minimum* gotchas: a three.js texture of a photo needs
  `texture.colorSpace = THREE.SRGBColorSpace`, otherwise it is drawn washed out. Filament's tone
  mapping compresses a clear colour of `1.0` to an off‑white `(249, 247, 248)`; `1.5` gives pure
  white. CZPG's `renderer.setSize('100%', '100%')` keeps the viewport of the old 150‑px canvas,
  so the sample sets `gl.viewport` again after resizing.
- **three.js: `DoubleSide` also flips the normal of a back-facing triangle.** Stored normals that
  point outward on triangles wound clockwise are then lit from the inside. The shogi piece mixes
  both windings, so in `threejs/wgsl_compute/shogi` the back and most sides were nearly black. Use
  `geometry.computeVertexNormals()`, which follows the winding, as the other three.js shogi cells
  do. For shadows use `light.shadow.bias`, not `normalBias`: the latter moves along the unflipped
  normal and pushes those faces into their own shadow.
- The `wgsl_compute` *Minimum* drops the cube **level** instead of with the 10° tilt: the solver
  turns the tilted landing into a tumble toward the camera and the cube comes to rest on its
  side, while the reference settles on its base.

#### `gltf_physics_*` — the model's own camera

Every glTF-physics sample asset carries an authored camera (vertical FOV `0.4` rad ≈ 22.92°). All
renderers use it, fixed (no auto-rotation, no fit-to-bounds): fitting gave a different distance
in each renderer, and its minimum distances made the two small scenes tiny. `target` is the point
on the camera's view axis nearest the scene centre, for the orbit controls.

| Scene (model) | Eye (right-handed, glTF space) | Target |
|---------------|--------------------------------|--------|
| `Basic_Shapes` (`ShapeTypes.glb`) | `(-0.03, 5.09, -14.08)` | `(0.09, 1.55, 0.29)` |
| `Filtering` | `(-0.28, 7.28, 21.28)` | `(-0.28, 2.49, 0.19)` |
| `JointTypes` | `(0.45, 4.92, 15.30)` | `(0.40, 2.78, -0.42)` |
| `Materials_Friction` | `(-13.78, 8.08, 13.24)` | `(0.19, 1.30, -0.57)` |
| `Materials_Restitution` | `(-0.02, 2.53, 7.24)` | `(-0.02, 0.39, 0.12)` |
| `Motion_Properties` (`MotionProperties.glb`) | `(-0.06, 3.09, -17.24)` | `(0.07, 2.09, -0.03)` |
| `Triggers` | `(-0.02, 2.53, 7.24)` | `(-0.02, 0.41, 0.17)` |

- **Babylon.js / Babylon Lite mirror `x`.** The glTF loader converts the scene to the left-handed
  space as `(x, y, z) → (-x, y, z)`, so these cells negate the `x` of both points (the
  `babylonjs/wgsl_compute` cell sets `useRightHandedSystem` and does not).
- **`ArcRotateCamera`: pass the target to the constructor, then `setPosition(eye)`.** Calling
  `setTarget()` after constructing with `alpha/beta/radius` re-derives `beta` from the unchanged
  position, so the elevation is not the one passed in.
- **Background: plain `(0.97, 0.97, 0.98)`, on screen `(247, 247, 249)`, no skybox.** An
  environment map may still light the scene; it is not drawn. PlayCanvas hides it by taking the
  skybox layer off the camera
  (`camera.camera.layers = camera.camera.layers.filter((id) => id !== pc.LAYERID_SKYBOX)`);
  Babylon.js sets `scene.environmentTexture` without `createDefaultSkybox`; Filament needs a
  measured clear colour (§5.3). The two `wgsl_compute` cells also draw the green plane of the
  solver's catch floor (`GROUND_Y`) below the model, which the other cells do not have.

---

## 7. Quick lessons

- Keep the **scene** constant; vary only the **renderer + engine**.
- Inject `COUNT` (and other shader constants) from one source of truth.
- Know your box convention: **half‑extents (most engines) vs full lengths (Havok)**.
- Make static floors **thick in physics**, thin in render.
- Derive rolling spin from the contact constraint and **check the sign**.
- For GPU physics, **read back and measure**; don’t eyeball it.
- For a calm heap: **sleep from the bottom up**, and stop torquing bodies once they have settled.
- Match **gravity to the world scale**, and match **materials explicitly** when comparing engines.
- For **Babylon Lite**, drive each loaded‑glTF body from a **top‑level anchor at the left‑handed
  world pose** (`decompose(diag(-1,1,1) · nodeWorld)`) with the mesh reparented under it — binding a
  body straight to a `__root__`‑nested node mirrors the collider in X.
