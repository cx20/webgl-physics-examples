import * as pc from 'playcanvas';
import { CameraControls } from 'playcanvas/scripts/esm/camera-controls.mjs';
import { loadWasmModuleAsync } from 'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/wasm-loader.js';

const MODEL_URL = 'https://raw.githubusercontent.com/eoineoineoin/glTF_Physics/9dc61cb3474ff9a51f58d3592f79d5c9e572056a/samples/Materials_Friction/Materials_Friction.glb';
const RESET_Y_THRESHOLD = -20;

const _DBG_COLOR_DYNAMIC = new pc.Color(0, 1, 0, 1);
const _DBG_COLOR_STATIC  = new pc.Color(1, 1, 0, 1);

// Collider outlines are depth-tested, so a body hides the outlines behind it. They are drawn
// slightly outside the collider (_DBG_OUTSET) so the visible mesh does not swallow them.
const _DBG_OUTSET = 1.02;
const _DBG_BOX_EDGES = [0, 1, 1, 3, 3, 2, 2, 0, 4, 5, 5, 7, 7, 6, 6, 4, 0, 4, 1, 5, 2, 6, 3, 7];
// app.drawWireAlignedBox() is an empty stub in the release build of PlayCanvas, so the box is
// built from line segments.
function _drawWireBox(app, min, max, color, mat) {
    const corners = [];
    for (let i = 0; i < 8; i++) {
        const p = new pc.Vec3(
            (i & 1 ? max.x : min.x) * _DBG_OUTSET,
            (i & 2 ? max.y : min.y) * _DBG_OUTSET,
            (i & 4 ? max.z : min.z) * _DBG_OUTSET);
        corners.push(mat.transformPoint(p, p));
    }
    app.drawLines(_DBG_BOX_EDGES.map((i) => corners[i]), color, true);
}

function drawPhysicsDebug(app, entities) {
    for (const entity of entities) {
        const col = entity.collision;
        if (!col || col.type !== 'box') continue;
        let rbOwner = entity;
        while (rbOwner && !rbOwner.rigidbody) rbOwner = rbOwner.parent;
        const isDynamic = rbOwner?.rigidbody?.type === pc.BODYTYPE_DYNAMIC;
        const color = isDynamic ? _DBG_COLOR_DYNAMIC : _DBG_COLOR_STATIC;
        const mat = new pc.Mat4().setTRS(entity.getPosition(), entity.getRotation(), pc.Vec3.ONE);
        const h = col.halfExtents;
        _drawWireBox(app, new pc.Vec3(-h.x, -h.y, -h.z), new pc.Vec3(h.x, h.y, h.z), color, mat);
    }
}

let showWireframe = true;

// Registered at start-up rather than in init(), so a W press while Ammo is still loading is not lost.
window.addEventListener('keydown', function(event) {
    const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isWKey || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});

loadWasmModuleAsync(
    'Ammo',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.js',
    'https://rawcdn.githack.com/playcanvas/engine/f8e929634cf7b057f7c80ac206a4f3d2d11843dc/examples/src/lib/ammo/ammo.wasm.wasm',
    init
);

async function fetchGltfJsonFromGlb(url) {
    const response = await fetch(url);
    const data = await response.arrayBuffer();
    const header = new Uint32Array(data, 0, 3);

    if (header[0] !== 0x46546c67) {
        throw new Error('Invalid GLB header.');
    }

    let offset = 12;
    const decoder = new TextDecoder();

    while (offset < data.byteLength) {
        const view = new DataView(data, offset, 8);
        const chunkLength = view.getUint32(0, true);
        const chunkType = view.getUint32(4, true);

        if (chunkType === 0x4e4f534a) {
            const chunkData = data.slice(offset + 8, offset + 8 + chunkLength);
            return JSON.parse(decoder.decode(chunkData).replace(/\0+$/, ''));
        }

        offset += 8 + chunkLength;
    }

    throw new Error('GLB JSON chunk is missing.');
}

function enableShadows(entity) {
    if (entity.render) {
        entity.render.castShadows = true;
        entity.render.receiveShadows = true;
    }
    if (entity.model) {
        entity.model.castShadows = true;
        entity.model.receiveShadows = true;
    }

    for (const child of entity.children) {
        enableShadows(child);
    }
}

function collectEntitiesByName(entity, map) {
    if (!map.has(entity.name)) {
        map.set(entity.name, []);
    }
    map.get(entity.name).push(entity);

    for (const child of entity.children) {
        collectEntitiesByName(child, map);
    }
}

function computeWorldBounds(root) {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;

    function visit(node) {
        const render = node.render;
        if (!render) {
            for (const child of node.children) {
                visit(child);
            }
            return;
        }

        for (const meshInstance of render.meshInstances) {
            const aabb = meshInstance.aabb;
            const c = aabb.center;
            const h = aabb.halfExtents;

            minX = Math.min(minX, c.x - h.x);
            minY = Math.min(minY, c.y - h.y);
            minZ = Math.min(minZ, c.z - h.z);
            maxX = Math.max(maxX, c.x + h.x);
            maxY = Math.max(maxY, c.y + h.y);
            maxZ = Math.max(maxZ, c.z + h.z);
        }

        for (const child of node.children) {
            visit(child);
        }
    }

    visit(root);

    if (!Number.isFinite(minX)) {
        return {
            center: new pc.Vec3(0, 0, 0),
            radius: 8
        };
    }

    const center = new pc.Vec3(
        (minX + maxX) * 0.5,
        (minY + maxY) * 0.5,
        (minZ + maxZ) * 0.5
    );

    const dx = maxX - minX;
    const dy = maxY - minY;
    const dz = maxZ - minZ;
    const radius = Math.max(Math.sqrt(dx * dx + dy * dy + dz * dz) * 0.5, 6);

    return { center, radius };
}

function init() {
    const canvas = document.getElementById('c');
    const app = new pc.Application(canvas);
    app.start();

    app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    app.graphicsDevice.maxPixelRatio = window.devicePixelRatio; // the default, 1, is blurry on a phone
    app.setCanvasResolution(pc.RESOLUTION_AUTO);

    window.addEventListener('resize', function() {
        app.resizeCanvas(canvas.width, canvas.height);
    });

    app.scene.ambientLight = new pc.Color(0.68, 0.7, 0.76);

    const light = new pc.Entity('light');
    light.addComponent('light', {
        type: 'directional',
        color: new pc.Color(1, 1, 1),
        castShadows: true,
        shadowResolution: 2048,
        shadowBias: 0.3,
        normalOffsetBias: 0.02
    });
    light.setLocalEulerAngles(45, 45, 45);
    app.root.addChild(light);

    const camera = new pc.Entity('camera');
    camera.addComponent('camera', {
        clearColor: new pc.Color(0.96, 0.97, 0.99),
        nearClip: 0.05,
        farClip: 1000,
        fov: 22.92
    });
    camera.addComponent('script');
    app.root.addChild(camera);
    const cc = camera.script.create(CameraControls);
    cc.enableFly = false;

    const dynamicBodies = [];

    Promise.all([
        fetchGltfJsonFromGlb(MODEL_URL),
        new Promise((resolve, reject) => {
            const fileName = MODEL_URL.split('/').pop();
            app.assets.loadFromUrlAndFilename(MODEL_URL, fileName, 'container', function(err, asset) {
                if (err) {
                    reject(err);
                    return;
                }
                resolve(asset.resource);
            });
        })
    ]).then(([gltfJson, containerResource]) => {
        const root = containerResource.instantiateRenderEntity ?
            containerResource.instantiateRenderEntity() :
            containerResource.instantiateModelEntity();
        app.root.addChild(root);

        enableShadows(root);

        const nodeNameMap = new Map();
        collectEntitiesByName(root, nodeNameMap);

        const shapeDefs = gltfJson.extensions?.KHR_implicit_shapes?.shapes || [];
        const scenePhysics = gltfJson.extensions?.KHR_physics_rigid_bodies || {};
        const materialDefs = scenePhysics.physicsMaterials || [];

        const consumedEntityIds = new Set();

        for (const nodeDef of gltfJson.nodes || []) {
            const physicsExt = nodeDef.extensions?.KHR_physics_rigid_bodies;
            if (!physicsExt || !physicsExt.collider?.geometry) {
                continue;
            }

            const shapeDef = shapeDefs[physicsExt.collider.geometry.shape];
            if (!shapeDef || shapeDef.type !== 'box' || !shapeDef.box) {
                continue;
            }

            const candidates = nodeNameMap.get(nodeDef.name || '') || [];
            let targetEntity = null;
            for (const candidate of candidates) {
                if (!consumedEntityIds.has(candidate.getGuid())) {
                    targetEntity = candidate;
                    break;
                }
            }

            if (!targetEntity) {
                console.warn('No PlayCanvas entity found for glTF physics node:', nodeDef.name);
                continue;
            }

            consumedEntityIds.add(targetEntity.getGuid());

            const size = shapeDef.box.size || [1, 1, 1];
            const worldScale = targetEntity.getWorldTransform().getScale();
            const halfExtents = [
                Math.abs(size[0] * worldScale.x) * 0.5,
                Math.abs(size[1] * worldScale.y) * 0.5,
                Math.abs(size[2] * worldScale.z) * 0.5
            ];

            if (!targetEntity.collision) {
                targetEntity.addComponent('collision', {
                    type: 'box',
                    halfExtents
                });
            }

            const materialDef = physicsExt.collider.physicsMaterial !== undefined ?
                materialDefs[physicsExt.collider.physicsMaterial] :
                null;

            const friction = materialDef?.dynamicFriction !== undefined ? materialDef.dynamicFriction : 0.5;
            const restitution = materialDef?.restitution !== undefined ? materialDef.restitution : 0.0;
            const motion = physicsExt.motion || null;
            const effectiveFriction = !motion && friction === 0 ? 1 : friction;

            if (!targetEntity.rigidbody) {
                const rigidbodyOptions = {
                    type: motion ? 'dynamic' : 'static',
                    friction: effectiveFriction,
                    restitution
                };
                if (motion) {
                    rigidbodyOptions.mass = motion.mass !== undefined ? motion.mass : 1;
                }

                targetEntity.addComponent('rigidbody', rigidbodyOptions);
            }

            if (motion) {
                dynamicBodies.push({
                    entity: targetEntity,
                    initialPosition: targetEntity.getPosition().clone(),
                    initialRotation: targetEntity.getRotation().clone()
                });
            }
        }

        const debugEntities = [];
        const visitForDebug = (e) => {
            if (e.collision && e.collision.type && e.collision.type !== 'compound') debugEntities.push(e);
            for (const c of e.children) visitForDebug(c);
        };
        visitForDebug(root);

        // Reference view: the camera authored in the model (yfov 0.4 rad), fixed.
        cc.reset(new pc.Vec3(0.19, 1.3, -0.57), new pc.Vec3(-13.78, 8.08, 13.24));

        app.on('update', function(dt) {
            if (showWireframe) drawPhysicsDebug(app, debugEntities);

            for (const body of dynamicBodies) {
                if (body.entity.getPosition().y >= RESET_Y_THRESHOLD) {
                    continue;
                }

                body.entity.setPosition(body.initialPosition);
                body.entity.setRotation(body.initialRotation);
                body.entity.rigidbody.linearVelocity = pc.Vec3.ZERO;
                body.entity.rigidbody.angularVelocity = pc.Vec3.ZERO;
                body.entity.rigidbody.syncEntityToBody();
            }
        });
    }).catch((error) => {
        console.error(error);
    });
}
