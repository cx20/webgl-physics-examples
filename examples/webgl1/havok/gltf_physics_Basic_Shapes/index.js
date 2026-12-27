import HavokPhysics from '@babylonjs/havok';
const { mat4, vec3, quat } = glMatrix;

const MODEL_URL = 'https://raw.githubusercontent.com/eoineoineoin/glTF_Physics/9dc61cb3474ff9a51f58d3592f79d5c9e572056a/samples/ShapeTypes/ShapeTypes.glb';
const IDENTITY_QUATERNION = [0, 0, 0, 1];
const SHOW_DEBUG_COLLIDERS = true;
const RESET_Y_THRESHOLD = -20;

const PHYSICS_SUBSTEPS = 4;
const PHYSICS_DT = 1 / (60 * PHYSICS_SUBSTEPS);

let canvas;
let gl;
let extUint;

let program;
let attribs;
let uniforms;

let lineProgram;
let showWireframe = true;
let lineAttribs;
let lineUniforms;

let HK;
let worldId;

let viewProj = mat4.create();
let projection = mat4.create();
let view = mat4.create();

let whiteTexture;
let debugBoxMesh;
let debugCylinderMesh;

let modelAsset = null;
const physicsNodes = [];
const dynamicNodes = [];

function isPowerOf2(value) {
    return (value & (value - 1)) === 0;
}

function createShader(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(shader));
    }
    return shader;
}

function createProgram(vsSource, fsSource) {
    const vs = createShader(gl.VERTEX_SHADER, vsSource);
    const fs = createShader(gl.FRAGMENT_SHADER, fsSource);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog));
    }
    return prog;
}

function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    canvas.style.width = window.innerWidth + 'px';
    canvas.style.height = window.innerHeight + 'px';
    gl.viewport(0, 0, canvas.width, canvas.height);
}

function createSolidTexture(r, g, b, a) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([r, g, b, a])
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return tex;
}

function requiresMipmap(minFilter) {
    return minFilter === gl.NEAREST_MIPMAP_NEAREST ||
        minFilter === gl.LINEAR_MIPMAP_NEAREST ||
        minFilter === gl.NEAREST_MIPMAP_LINEAR ||
        minFilter === gl.LINEAR_MIPMAP_LINEAR;
}

function loadTexture(url, options = {}) {
    const flipY = !!options.flipY;
    const sampler = options.sampler || null;

    return new Promise((resolve) => {
        const texture = gl.createTexture();
        const image = new Image();
        image.crossOrigin = 'anonymous';
        image.onload = () => {
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY ? 1 : 0);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);

            const pot = isPowerOf2(image.width) && isPowerOf2(image.height);
            if (sampler) {
                const wrapS = sampler.wrapS !== undefined ? sampler.wrapS : gl.REPEAT;
                const wrapT = sampler.wrapT !== undefined ? sampler.wrapT : gl.REPEAT;
                const minFilter = sampler.minFilter !== undefined ? sampler.minFilter : gl.LINEAR_MIPMAP_LINEAR;
                const magFilter = sampler.magFilter !== undefined ? sampler.magFilter : gl.LINEAR;

                if (pot) {
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapT);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
                    if (requiresMipmap(minFilter)) {
                        gl.generateMipmap(gl.TEXTURE_2D);
                    }
                } else {
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
                }
            } else {
                if (pot) {
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
                    gl.generateMipmap(gl.TEXTURE_2D);
                } else {
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
                    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
                }
                gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            }
            resolve(texture);
        };
        image.src = url;
    });
}

function computeFlatNormals(positions, indices) {
    const normals = new Float32Array(positions.length);

    if (indices) {
        for (let i = 0; i < indices.length; i += 3) {
            const i0 = indices[i] * 3;
            const i1 = indices[i + 1] * 3;
            const i2 = indices[i + 2] * 3;

            const p0 = vec3.fromValues(positions[i0], positions[i0 + 1], positions[i0 + 2]);
            const p1 = vec3.fromValues(positions[i1], positions[i1 + 1], positions[i1 + 2]);
            const p2 = vec3.fromValues(positions[i2], positions[i2 + 1], positions[i2 + 2]);

            const e1 = vec3.sub(vec3.create(), p1, p0);
            const e2 = vec3.sub(vec3.create(), p2, p0);
            const n = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), e1, e2));

            normals[i0] += n[0];
            normals[i0 + 1] += n[1];
            normals[i0 + 2] += n[2];

            normals[i1] += n[0];
            normals[i1 + 1] += n[1];
            normals[i1 + 2] += n[2];

            normals[i2] += n[0];
            normals[i2 + 1] += n[1];
            normals[i2 + 2] += n[2];
        }
    } else {
        for (let i = 0; i < positions.length; i += 9) {
            const p0 = vec3.fromValues(positions[i], positions[i + 1], positions[i + 2]);
            const p1 = vec3.fromValues(positions[i + 3], positions[i + 4], positions[i + 5]);
            const p2 = vec3.fromValues(positions[i + 6], positions[i + 7], positions[i + 8]);

            const e1 = vec3.sub(vec3.create(), p1, p0);
            const e2 = vec3.sub(vec3.create(), p2, p0);
            const n = vec3.normalize(vec3.create(), vec3.cross(vec3.create(), e1, e2));

            for (let j = 0; j < 3; j++) {
                const dst = i + j * 3;
                normals[dst] = n[0];
                normals[dst + 1] = n[1];
                normals[dst + 2] = n[2];
            }
        }
        return normals;
    }

    for (let i = 0; i < normals.length; i += 3) {
        const n = vec3.fromValues(normals[i], normals[i + 1], normals[i + 2]);
        const len = vec3.length(n);
        if (len > 0) {
            vec3.scale(n, n, 1.0 / len);
            normals[i] = n[0];
            normals[i + 1] = n[1];
            normals[i + 2] = n[2];
        } else {
            normals[i] = 0;
            normals[i + 1] = 1;
            normals[i + 2] = 0;
        }
    }

    return normals;
}

function calculateBoundingBox(positions) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];

    for (let i = 0; i < positions.length; i += 3) {
        min[0] = Math.min(min[0], positions[i]);
        min[1] = Math.min(min[1], positions[i + 1]);
        min[2] = Math.min(min[2], positions[i + 2]);

        max[0] = Math.max(max[0], positions[i]);
        max[1] = Math.max(max[1], positions[i + 1]);
        max[2] = Math.max(max[2], positions[i + 2]);
    }

    return { min, max };
}

function mergeBoundingBox(a, b) {
    return {
        min: [
            Math.min(a.min[0], b.min[0]),
            Math.min(a.min[1], b.min[1]),
            Math.min(a.min[2], b.min[2])
        ],
        max: [
            Math.max(a.max[0], b.max[0]),
            Math.max(a.max[1], b.max[1]),
            Math.max(a.max[2], b.max[2])
        ]
    };
}

function getAccessorData(gltf, buffers, accessorIndex) {
    const accessor = gltf.accessors[accessorIndex];
    const bufferView = gltf.bufferViews[accessor.bufferView];
    const buffer = buffers[bufferView.buffer || 0];

    const componentMap = {
        5120: Int8Array,
        5121: Uint8Array,
        5122: Int16Array,
        5123: Uint16Array,
        5125: Uint32Array,
        5126: Float32Array
    };
    const compsMap = {
        SCALAR: 1,
        VEC2: 2,
        VEC3: 3,
        VEC4: 4,
        MAT4: 16
    };

    const TypedArray = componentMap[accessor.componentType];
    const components = compsMap[accessor.type];
    const count = accessor.count;
    const byteOffset = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    const byteStride = bufferView.byteStride || 0;
    const packedStride = TypedArray.BYTES_PER_ELEMENT * components;

    if (byteStride && byteStride !== packedStride) {
        const out = new TypedArray(count * components);
        const dataView = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
        for (let i = 0; i < count; i++) {
            const src = byteOffset + i * byteStride;
            for (let c = 0; c < components; c++) {
                const at = src + c * TypedArray.BYTES_PER_ELEMENT;
                const dst = i * components + c;
                if (accessor.componentType === 5126) out[dst] = dataView.getFloat32(at, true);
                else if (accessor.componentType === 5125) out[dst] = dataView.getUint32(at, true);
                else if (accessor.componentType === 5123) out[dst] = dataView.getUint16(at, true);
                else if (accessor.componentType === 5122) out[dst] = dataView.getInt16(at, true);
                else if (accessor.componentType === 5121) out[dst] = dataView.getUint8(at);
                else out[dst] = dataView.getInt8(at);
            }
        }
        return out;
    }

    return new TypedArray(buffer.buffer, buffer.byteOffset + byteOffset, count * components);
}

async function loadGLTFAsset(url) {
    const response = await fetch(url);
    const baseUrl = url.substring(0, url.lastIndexOf('/') + 1);
    const contentType = response.headers.get('content-type') || '';

    if (url.toLowerCase().endsWith('.glb') || contentType.includes('model/gltf-binary') || contentType.includes('application/octet-stream')) {
        const data = await response.arrayBuffer();
        const header = new Uint32Array(data, 0, 3);
        if (header[0] !== 0x46546C67) {
            throw new Error('Invalid GLB header.');
        }

        let offset = 12;
        let gltf = null;
        let binChunk = null;
        const decoder = new TextDecoder();

        while (offset < data.byteLength) {
            const chunkLength = new DataView(data, offset, 4).getUint32(0, true);
            const chunkType = new DataView(data, offset + 4, 4).getUint32(0, true);
            const chunkData = data.slice(offset + 8, offset + 8 + chunkLength);
            if (chunkType === 0x4E4F534A) {
                gltf = JSON.parse(decoder.decode(chunkData).replace(/\0+$/, ''));
            } else if (chunkType === 0x004E4942) {
                binChunk = chunkData;
            }
            offset += 8 + chunkLength;
        }

        if (!gltf) {
            throw new Error('GLB JSON chunk is missing.');
        }

        const buffers = [];
        for (const buf of gltf.buffers || []) {
            if (buf.uri) {
                const bufferUrl = new URL(buf.uri, baseUrl).href;
                const externalData = await fetch(bufferUrl).then((r) => r.arrayBuffer());
                buffers.push(new Uint8Array(externalData));
            } else {
                if (!binChunk) {
                    throw new Error('GLB BIN chunk is missing.');
                }
                buffers.push(new Uint8Array(binChunk, 0, buf.byteLength || binChunk.byteLength));
            }
        }

        return { gltf, buffers, baseUrl };
    }

    const gltf = await response.json();
    const buffers = [];
    for (const buf of gltf.buffers || []) {
        if (!buf.uri) {
            throw new Error('This sample supports external-buffer glTF or embedded GLB only.');
        }
        const bufferUrl = new URL(buf.uri, baseUrl).href;
        const data = await fetch(bufferUrl).then((r) => r.arrayBuffer());
        buffers.push(new Uint8Array(data));
    }

    return { gltf, buffers, baseUrl };
}

async function loadMaterialTexture(gltf, buffers, baseUrl, textureIndex) {
    const textureDef = gltf.textures[textureIndex];
    const imageDef = gltf.images[textureDef.source];
    const samplerDef = textureDef.sampler !== undefined ? gltf.samplers[textureDef.sampler] : null;

    if (imageDef.uri) {
        return loadTexture(new URL(imageDef.uri, baseUrl).href, { sampler: samplerDef, flipY: false });
    }

    if (imageDef.bufferView !== undefined) {
        const view = gltf.bufferViews[imageDef.bufferView];
        const bin = buffers[view.buffer || 0];
        const offset = view.byteOffset || 0;
        const length = view.byteLength;
        const bytes = new Uint8Array(bin.buffer, bin.byteOffset + offset, length);
        const blob = new Blob([bytes], { type: imageDef.mimeType || 'image/png' });
        const blobUrl = URL.createObjectURL(blob);
        const texture = await loadTexture(blobUrl, { sampler: samplerDef, flipY: false });
        URL.revokeObjectURL(blobUrl);
        return texture;
    }

    return null;
}

function createMeshBuffers(positions, normals, texCoords, indices) {
    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const normalBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normalBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, normals, gl.STATIC_DRAW);

    const uvBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, texCoords, gl.STATIC_DRAW);

    let indexBuffer = null;
    let indexCount = positions.length / 3;
    let indexType = gl.UNSIGNED_SHORT;

    if (indices) {
        indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
        indexCount = indices.length;

        if (indices instanceof Uint32Array) {
            indexType = gl.UNSIGNED_INT;
        } else if (indices instanceof Uint16Array) {
            indexType = gl.UNSIGNED_SHORT;
        } else {
            indexType = gl.UNSIGNED_BYTE;
        }
    }

    return {
        posBuffer,
        normalBuffer,
        uvBuffer,
        indexBuffer,
        indexCount,
        indexType,
        hasIndices: !!indices
    };
}

function bindMesh(mesh) {
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuffer);
    gl.enableVertexAttribArray(attribs.position);
    gl.vertexAttribPointer(attribs.position, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normalBuffer);
    gl.enableVertexAttribArray(attribs.normal);
    gl.vertexAttribPointer(attribs.normal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.uvBuffer);
    gl.enableVertexAttribArray(attribs.uv);
    gl.vertexAttribPointer(attribs.uv, 2, gl.FLOAT, false, 0, 0);

    if (mesh.hasIndices) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    }
}

function createDebugWireframeBoxMesh() {
    const positions = new Float32Array([
        -0.5, -0.5, -0.5,
         0.5, -0.5, -0.5,
         0.5,  0.5, -0.5,
        -0.5,  0.5, -0.5,
        -0.5, -0.5,  0.5,
         0.5, -0.5,  0.5,
         0.5,  0.5,  0.5,
        -0.5,  0.5,  0.5
    ]);
    const indices = new Uint16Array([
        0, 1, 1, 2, 2, 3, 3, 0,
        4, 5, 5, 6, 6, 7, 7, 4,
        0, 4, 1, 5, 2, 6, 3, 7
    ]);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    return {
        positionBuffer,
        indexBuffer,
        count: indices.length
    };
}

// Unit cylinder outline (diameter 1, height 1, along Y): two rings and eight side lines. The
// rings are circumscribed about the circle (vertices at 0.5 / cos(PI / segments)) so that their
// chords touch the real surface instead of dipping below it, where the render mesh hides them.
function createDebugWireframeCylinderMesh() {
    const segments = 32;
    const ringRadius = 0.5 / Math.cos(Math.PI / segments);
    const positions = new Float32Array(segments * 2 * 3);
    const lineIndices = [];
    for (let i = 0; i < segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        const x = Math.cos(angle) * ringRadius;
        const z = Math.sin(angle) * ringRadius;
        positions.set([x, 0.5, z], i * 3);
        positions.set([x, -0.5, z], (segments + i) * 3);
        const next = (i + 1) % segments;
        lineIndices.push(i, next, segments + i, segments + next);
        if (i % (segments / 8) === 0) lineIndices.push(i, segments + i);
    }
    const indices = new Uint16Array(lineIndices);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    return {
        positionBuffer,
        indexBuffer,
        count: indices.length
    };
}

function getNodeLocalMatrix(node) {
    const matrix = mat4.create();
    if (node.matrix) {
        mat4.copy(matrix, node.matrix);
        return matrix;
    }

    const translation = node.translation || [0, 0, 0];
    const rotation = node.rotation || [0, 0, 0, 1];
    const scale = node.scale || [1, 1, 1];
    mat4.fromRotationTranslationScale(matrix, rotation, translation, scale);
    return matrix;
}

async function buildModel(url) {
    const { gltf, buffers, baseUrl } = await loadGLTFAsset(url);
    const sceneIndex = gltf.scene || 0;
    const scene = gltf.scenes[sceneIndex];

    const nodes = (gltf.nodes || []).map((node) => ({
        name: node.name || '',
        mesh: node.mesh,
        children: node.children || [],
        localMatrix: getNodeLocalMatrix(node),
        restWorldMatrix: mat4.create(),
        worldMatrix: mat4.create(),
        worldScale: vec3.fromValues(1, 1, 1),
        bodyId: null,
        debugSize: null,
        debugShapeType: null,
        debugChildOutlines: null,
        initialPosition: null,
        initialRotation: null,
        physicsExt: node.extensions ? node.extensions.KHR_physics_rigid_bodies : null
    }));

    const meshes = [];
    for (let meshIndex = 0; meshIndex < (gltf.meshes || []).length; meshIndex++) {
        const meshDef = gltf.meshes[meshIndex];
        const primitives = [];

        for (const primitive of meshDef.primitives) {
            const attrs = primitive.attributes;
            const positions = getAccessorData(gltf, buffers, attrs.POSITION);

            let indices = null;
            if (primitive.indices !== undefined) {
                indices = getAccessorData(gltf, buffers, primitive.indices);
                if (indices instanceof Uint32Array && !extUint) {
                    throw new Error('Model uses uint32 indices but OES_element_index_uint is unavailable.');
                }
            }

            const normals = attrs.NORMAL !== undefined
                ? getAccessorData(gltf, buffers, attrs.NORMAL)
                : computeFlatNormals(positions, indices);

            const texCoords = attrs.TEXCOORD_0 !== undefined
                ? getAccessorData(gltf, buffers, attrs.TEXCOORD_0)
                : new Float32Array((positions.length / 3) * 2);

            const bbox = calculateBoundingBox(positions);
            const gpu = createMeshBuffers(positions, normals, texCoords, indices);

            let texture = null;
            let baseColor = [1, 1, 1, 1];
            let doubleSided = false;

            if (primitive.material !== undefined) {
                const matDef = gltf.materials[primitive.material];
                if (matDef) {
                    doubleSided = !!matDef.doubleSided;
                    if (matDef.pbrMetallicRoughness) {
                        const pbr = matDef.pbrMetallicRoughness;
                        if (pbr.baseColorFactor) {
                            baseColor = pbr.baseColorFactor;
                        }
                        if (pbr.baseColorTexture) {
                            texture = await loadMaterialTexture(gltf, buffers, baseUrl, pbr.baseColorTexture.index);
                        }
                    }
                }
            }

            primitives.push({ ...gpu, bbox, texture, baseColor, doubleSided });
        }

        let meshBbox = primitives[0].bbox;
        for (let i = 1; i < primitives.length; i++) {
            meshBbox = mergeBoundingBox(meshBbox, primitives[i].bbox);
        }
        meshes.push({ primitives, bbox: meshBbox });
    }

    function computeRestWorld(nodeIndex, parentMatrix) {
        const node = nodes[nodeIndex];
        mat4.multiply(node.restWorldMatrix, parentMatrix, node.localMatrix);
        mat4.copy(node.worldMatrix, node.restWorldMatrix);
        mat4.getScaling(node.worldScale, node.restWorldMatrix);

        for (const child of node.children) {
            computeRestWorld(child, node.restWorldMatrix);
        }
    }

    for (const root of scene.nodes) {
        computeRestWorld(root, mat4.create());
    }

    let modelBbox = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };

    function traverseBBox(nodeIndex) {
        const node = nodes[nodeIndex];
        if (node.mesh !== undefined) {
            const meshBbox = meshes[node.mesh].bbox;
            const corners = [
                [meshBbox.min[0], meshBbox.min[1], meshBbox.min[2]],
                [meshBbox.max[0], meshBbox.min[1], meshBbox.min[2]],
                [meshBbox.min[0], meshBbox.max[1], meshBbox.min[2]],
                [meshBbox.max[0], meshBbox.max[1], meshBbox.min[2]],
                [meshBbox.min[0], meshBbox.min[1], meshBbox.max[2]],
                [meshBbox.max[0], meshBbox.min[1], meshBbox.max[2]],
                [meshBbox.min[0], meshBbox.max[1], meshBbox.max[2]],
                [meshBbox.max[0], meshBbox.max[1], meshBbox.max[2]]
            ];
            for (const corner of corners) {
                const p = vec3.transformMat4(vec3.create(), corner, node.restWorldMatrix);
                modelBbox.min[0] = Math.min(modelBbox.min[0], p[0]);
                modelBbox.min[1] = Math.min(modelBbox.min[1], p[1]);
                modelBbox.min[2] = Math.min(modelBbox.min[2], p[2]);
                modelBbox.max[0] = Math.max(modelBbox.max[0], p[0]);
                modelBbox.max[1] = Math.max(modelBbox.max[1], p[1]);
                modelBbox.max[2] = Math.max(modelBbox.max[2], p[2]);
            }
        }

        for (const child of node.children) {
            traverseBBox(child);
        }
    }

    for (const root of scene.nodes) {
        traverseBBox(root);
    }

    return {
        gltf,
        buffers,
        baseUrl,
        nodes,
        meshes,
        roots: scene.nodes,
        bbox: modelBbox
    };
}

function drawPrimitive(primitive, modelMatrix) {
    bindMesh(primitive);

    gl.uniformMatrix4fv(uniforms.model, false, modelMatrix);
    gl.uniform4fv(uniforms.baseColor, primitive.baseColor);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, primitive.texture || whiteTexture);
    gl.uniform1i(uniforms.texture, 0);
    gl.uniform1i(uniforms.hasTexture, primitive.texture ? 1 : 0);

    if (primitive.doubleSided) {
        gl.disable(gl.CULL_FACE);
    } else {
        gl.enable(gl.CULL_FACE);
    }

    if (primitive.hasIndices) {
        gl.drawElements(gl.TRIANGLES, primitive.indexCount, primitive.indexType, 0);
    } else {
        gl.drawArrays(gl.TRIANGLES, 0, primitive.indexCount);
    }
}

function drawModel() {
    function drawNode(nodeIndex, parentMatrix) {
        const node = modelAsset.nodes[nodeIndex];
        const worldMatrix = node.bodyId
            ? node.worldMatrix
            : mat4.multiply(mat4.create(), parentMatrix, node.localMatrix);

        if (node.mesh !== undefined) {
            const mesh = modelAsset.meshes[node.mesh];
            for (const primitive of mesh.primitives) {
                drawPrimitive(primitive, worldMatrix);
            }
        }

        for (const child of node.children) {
            drawNode(child, worldMatrix);
        }
    }

    for (const root of modelAsset.roots) {
        drawNode(root, mat4.create());
    }
}

function enumToNumber(value) {
    if (typeof value === 'number') {
        return value;
    }
    if (typeof value === 'bigint') {
        return Number(value);
    }
    if (typeof value === 'string') {
        const parsed = Number(value.trim());
        return Number.isNaN(parsed) ? NaN : parsed;
    }
    if (!value || typeof value !== 'object') {
        return NaN;
    }

    if (typeof value.value === 'number' || typeof value.value === 'bigint') {
        return Number(value.value);
    }
    if (typeof value.m_value === 'number' || typeof value.m_value === 'bigint') {
        return Number(value.m_value);
    }
    if (typeof value.value === 'function') {
        const nested = enumToNumber(value.value());
        if (!Number.isNaN(nested)) {
            return nested;
        }
    }
    if (typeof value.valueOf === 'function') {
        const nestedValue = value.valueOf();
        if (nestedValue !== value) {
            const nested = enumToNumber(nestedValue);
            if (!Number.isNaN(nested)) {
                return nested;
            }
        }
    }

    return NaN;
}

function checkResult(result, label) {
    if (result === HK.Result.RESULT_OK) {
        return;
    }

    const resultCode = enumToNumber(result);
    const okCode = enumToNumber(HK.Result.RESULT_OK);

    if (!Number.isNaN(resultCode) && !Number.isNaN(okCode) && resultCode === okCode) {
        return;
    }

    if (typeof result === 'object' && typeof HK.Result.RESULT_OK === 'object') {
        try {
            if (JSON.stringify(result) === JSON.stringify(HK.Result.RESULT_OK)) {
                return;
            }
        } catch (_e) {
        }
    }

    throw new Error(label + ' failed with code: ' + String(result));
}

function setMassPropertyVec3(target, keys, value) {
    for (const key of keys) {
        if (Array.isArray(target[key]) && target[key].length >= 3) {
            target[key][0] = value[0];
            target[key][1] = value[1];
            target[key][2] = value[2];
            return true;
        }
    }
    return false;
}

function setMassPropertyQuat(target, keys, value) {
    for (const key of keys) {
        if (Array.isArray(target[key]) && target[key].length >= 4) {
            target[key][0] = value[0];
            target[key][1] = value[1];
            target[key][2] = value[2];
            target[key][3] = value[3];
            return true;
        }
    }
    return false;
}

// KHR_physics_rigid_bodies spec: mass=0 and inertiaDiagonal component=0 each mean infinity.
// Pass these 0 values directly to HP_Body_SetMassProperties — Havok handles them correctly.
function toHavokInertiaDiagonal(specValue) {
    if (!Array.isArray(specValue)) return specValue;
    return [specValue[0], specValue[1], specValue[2]];
}

function applyMotionMassProperties(bodyId, motionDef) {
    if (!motionDef || typeof HK.HP_Body_GetMassProperties !== 'function' || typeof HK.HP_Body_SetMassProperties !== 'function') {
        return;
    }

    const hasMass = motionDef.mass !== undefined;
    const hasInertiaDiagonal = Array.isArray(motionDef.inertiaDiagonal);
    const hasInertiaOrientation = Array.isArray(motionDef.inertiaOrientation);
    const hasCenterOfMass = Array.isArray(motionDef.centerOfMass);

    if (!hasMass && !hasInertiaDiagonal && !hasInertiaOrientation && !hasCenterOfMass) {
        return;
    }

    const massPropResult = HK.HP_Body_GetMassProperties(bodyId);
    checkResult(massPropResult[0], 'HP_Body_GetMassProperties');
    const massProperties = massPropResult[1];

    let changed = false;

    // Havok mass properties structure: [centerOfMass[3], mass, inertiaDiagonal[3], inertiaOrientation[4]]
    if (Array.isArray(massProperties)) {
        let vec3SlotCount = 0;
        for (let i = 0; i < massProperties.length; i++) {
            const slot = massProperties[i];
            if (!Array.isArray(slot)) {
                // scalar slot = mass
                if (hasMass) {
                    massProperties[i] = motionDef.mass;
                    changed = true;
                }
                continue;
            }

            if (slot.length === 4 && hasInertiaOrientation) {
                slot[0] = motionDef.inertiaOrientation[0];
                slot[1] = motionDef.inertiaOrientation[1];
                slot[2] = motionDef.inertiaOrientation[2];
                slot[3] = motionDef.inertiaOrientation[3];
                changed = true;
                continue;
            }

            if (slot.length === 3) {
                // vec3SlotCount=0 → centerOfMass, vec3SlotCount=1 → inertiaDiagonal
                if (vec3SlotCount === 0 && hasCenterOfMass) {
                    slot[0] = motionDef.centerOfMass[0];
                    slot[1] = motionDef.centerOfMass[1];
                    slot[2] = motionDef.centerOfMass[2];
                    changed = true;
                } else if (vec3SlotCount === 1 && hasInertiaDiagonal) {
                    const hkInertia = toHavokInertiaDiagonal(motionDef.inertiaDiagonal);
                    slot[0] = hkInertia[0];
                    slot[1] = hkInertia[1];
                    slot[2] = hkInertia[2];
                    changed = true;
                }
                vec3SlotCount++;
            }
        }
    } else if (massProperties && typeof massProperties === 'object') {
        if (hasInertiaDiagonal) {
            const hkInertia = toHavokInertiaDiagonal(motionDef.inertiaDiagonal);
            changed = setMassPropertyVec3(massProperties, ['inertiaDiagonal', 'm_inertiaDiagonal', 'inertia', 'm_inertia'], hkInertia) || changed;
        }
        if (hasInertiaOrientation) {
            changed = setMassPropertyQuat(massProperties, ['inertiaOrientation', 'm_inertiaOrientation'], motionDef.inertiaOrientation) || changed;
        }
        if (hasCenterOfMass) {
            changed = setMassPropertyVec3(massProperties, ['centerOfMass', 'm_centerOfMass', 'center', 'm_center'], motionDef.centerOfMass) || changed;
        }
    }

    if (changed) {
        checkResult(HK.HP_Body_SetMassProperties(bodyId, massProperties), 'HP_Body_SetMassProperties');
    }
}

function createBody(shapeId, motionType, position, rotation, setMass, motionDef, gravityFactor) {
    const created = HK.HP_Body_Create();
    checkResult(created[0], 'HP_Body_Create');
    const bodyId = created[1];

    checkResult(HK.HP_Body_SetShape(bodyId, shapeId), 'HP_Body_SetShape');
    checkResult(HK.HP_Body_SetMotionType(bodyId, motionType), 'HP_Body_SetMotionType');

    if (setMass) {
        const massResult = HK.HP_Shape_BuildMassProperties(shapeId);
        checkResult(massResult[0], 'HP_Shape_BuildMassProperties');
        checkResult(HK.HP_Body_SetMassProperties(bodyId, massResult[1]), 'HP_Body_SetMassProperties');
        applyMotionMassProperties(bodyId, motionDef);
    }

    if (gravityFactor !== undefined && typeof HK.HP_Body_SetGravityFactor === 'function') {
        checkResult(HK.HP_Body_SetGravityFactor(bodyId, gravityFactor), 'HP_Body_SetGravityFactor');
    }

    if (motionDef && motionDef.linearVelocity && typeof HK.HP_Body_SetLinearVelocity === 'function') {
        checkResult(HK.HP_Body_SetLinearVelocity(bodyId, motionDef.linearVelocity), 'HP_Body_SetLinearVelocity');
    }
    if (motionDef && motionDef.angularVelocity && typeof HK.HP_Body_SetAngularVelocity === 'function') {
        checkResult(HK.HP_Body_SetAngularVelocity(bodyId, motionDef.angularVelocity), 'HP_Body_SetAngularVelocity');
    }

    checkResult(HK.HP_Body_SetPosition(bodyId, position), 'HP_Body_SetPosition');
    checkResult(HK.HP_Body_SetOrientation(bodyId, rotation), 'HP_Body_SetOrientation');
    checkResult(HK.HP_World_AddBody(worldId, bodyId, false), 'HP_World_AddBody');
    return bodyId;
}

function applyPhysicsMaterial(shapeId, materialDef) {
    if (!materialDef || typeof HK.HP_Shape_SetMaterial !== 'function') {
        return;
    }

    const dynamicFriction = materialDef.dynamicFriction !== undefined ? materialDef.dynamicFriction : 0.5;
    const staticFriction = materialDef.staticFriction !== undefined ? materialDef.staticFriction : 0.5;
    const restitution = materialDef.restitution !== undefined ? materialDef.restitution : 0.0;
    HK.HP_Shape_SetMaterial(
        shapeId,
        [dynamicFriction, staticFriction, restitution, HK.MaterialCombine.MAXIMUM, HK.MaterialCombine.MAXIMUM]
    );
}

function buildCollisionLayerMask(layerNames, layerNameToBit) {
    if (!Array.isArray(layerNames)) {
        return 0;
    }

    let mask = 0;
    for (const name of layerNames) {
        if (layerNameToBit[name] === undefined) {
            layerNameToBit[name] = Object.keys(layerNameToBit).length;
        }
        const bit = layerNameToBit[name];
        if (bit < 32) {
            mask |= (1 << bit) >>> 0;
        }
    }
    return mask >>> 0;
}

function getCollisionFilterInfo(colliderDef, collisionFilterDefs, layerNameToBit) {
    if (!colliderDef || colliderDef.collisionFilter === undefined) {
        return null;
    }

    const filterDef = collisionFilterDefs[colliderDef.collisionFilter];
    if (!filterDef) {
        return null;
    }

    const membershipMask = buildCollisionLayerMask(filterDef.collisionSystems || [], layerNameToBit);

    let collideMask = 0xffffffff;
    if (Array.isArray(filterDef.collideWithSystems)) {
        collideMask = buildCollisionLayerMask(filterDef.collideWithSystems, layerNameToBit);
    } else if (Array.isArray(filterDef.notCollideWithSystems)) {
        collideMask = (~buildCollisionLayerMask(filterDef.notCollideWithSystems, layerNameToBit)) >>> 0;
    }

    return [membershipMask >>> 0, collideMask >>> 0];
}

function createMeshPhysicsShape(node, colliderGeom, motionDef, materialDef) {
    let meshIndex = colliderGeom.mesh;
    if (meshIndex === undefined && colliderGeom.node !== undefined) {
        const colliderNode = modelAsset.nodes[colliderGeom.node];
        if (colliderNode && colliderNode.mesh !== undefined) {
            meshIndex = colliderNode.mesh;
        }
    }
    if (meshIndex === undefined) {
        throw new Error('Unsupported collider geometry. Expected geometry.mesh (new draft) or geometry.node (legacy).');
    }
    const isConvex = !!colliderGeom.convexHull;
    const meshDef = modelAsset.gltf.meshes[meshIndex];
    

    const allPositions = [];
    const allIndices = [];
    let vertexOffset = 0;

    for (const primitive of meshDef.primitives) {
        const positions = getAccessorData(modelAsset.gltf, modelAsset.buffers, primitive.attributes.POSITION);
        for (let i = 0; i < positions.length; i += 3) {
            allPositions.push(
                positions[i]     * node.worldScale[0],
                positions[i + 1] * node.worldScale[1],
                positions[i + 2] * node.worldScale[2]
            );
        }
        if (!isConvex && primitive.indices !== undefined) {
            const indices = getAccessorData(modelAsset.gltf, modelAsset.buffers, primitive.indices);
            for (let i = 0; i < indices.length; i++) {
                allIndices.push(indices[i] + vertexOffset);
            }
        } else if (!isConvex) {
            const vertexCount = positions.length / 3;
            for (let i = 0; i + 2 < vertexCount; i += 3) {
                allIndices.push(vertexOffset + i, vertexOffset + i + 1, vertexOffset + i + 2);
            }
        }
        vertexOffset += positions.length / 3;
    }

    if (!isConvex && !motionDef) {
        const baseIndexCount = allIndices.length;
        for (let i = 0; i + 2 < baseIndexCount; i += 3) {
            const i0 = allIndices[i];
            const i1 = allIndices[i + 1];
            const i2 = allIndices[i + 2];
            allIndices.push(i0, i2, i1);
        }
    }

    const posFloat32 = new Float32Array(allPositions);
    const numVertices = allPositions.length / 3;
    let shapeId;

    // Havok WASM expects native heap memory offsets, not JavaScript TypedArrays.
    // Allocate WASM heap memory, copy data, pass the offset, then free.
    const posBytes = posFloat32.length * 4;
    const posOffset = HK._malloc(posBytes);
    new Float32Array(HK.HEAPU8.buffer, posOffset, posFloat32.length).set(posFloat32);
    try {
        if (isConvex) {
            const created = HK.HP_Shape_CreateConvexHull(posOffset, numVertices);
            checkResult(created[0], 'HP_Shape_CreateConvexHull');
            shapeId = created[1];
        } else {
            const numTriangles = allIndices.length / 3;
            const triBytes = allIndices.length * 4;
            const triOffset = HK._malloc(triBytes);
            const triView = new Int32Array(HK.HEAPU8.buffer, triOffset, allIndices.length);
            for (let i = 0; i < allIndices.length; i++) triView[i] = allIndices[i];
            try {
                const created = HK.HP_Shape_CreateMesh(posOffset, numVertices, triOffset, numTriangles);
                checkResult(created[0], 'HP_Shape_CreateMesh');
                shapeId = created[1];
            } finally {
                HK._free(triOffset);
            }
        }
    } finally {
        HK._free(posOffset);
    }

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < allPositions.length; i += 3) {
        minX = Math.min(minX, allPositions[i]);     maxX = Math.max(maxX, allPositions[i]);
        minY = Math.min(minY, allPositions[i + 1]); maxY = Math.max(maxY, allPositions[i + 1]);
        minZ = Math.min(minZ, allPositions[i + 2]); maxZ = Math.max(maxZ, allPositions[i + 2]);
    }
    let size = [maxX - minX, maxY - minY, maxZ - minZ];
    let volume = Math.max((maxX - minX) * (maxY - minY) * (maxZ - minZ), 0.0001);

    if (shapeId == null) {
        console.warn(`  [WARN] Invalid shapeId=${shapeId}! Mesh shape creation FAILED.`);
        console.warn(`    This Havok WASM version may not support mesh shapes. Creating fallback approximation shape...`);

        const bboxSize = size;
        const bboxVolume = volume;

        // For ConvexHull, use Sphere approximation; for TriMesh, use Box approximation
        if (isConvex) {
            // Use sphere with radius = average of half-extents
            const avgRadius = Math.max((bboxSize[0] + bboxSize[1] + bboxSize[2]) / 6, 0.01);
            console.warn(`  [FALLBACK] Creating Sphere with radius=${avgRadius} instead of ConvexHull`);
            const created = HK.HP_Shape_CreateSphere([0, 0, 0], avgRadius);
            checkResult(created[0], 'HP_Shape_CreateSphere (fallback)');
            shapeId = created[1];
            size = [avgRadius * 2, avgRadius * 2, avgRadius * 2];
            volume = (4.0 / 3.0) * Math.PI * avgRadius * avgRadius * avgRadius;
        } else {
            // Use box with size = bounding box size
            console.warn(`  [FALLBACK] Creating Box with size=${JSON.stringify(bboxSize)} instead of TriMesh`);
            const created = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, bboxSize);
            checkResult(created[0], 'HP_Shape_CreateBox (fallback)');
            shapeId = created[1];
            size = bboxSize;
            volume = bboxVolume;
        }
        console.warn(`  [FALLBACK] Created fallback shape with shapeId=${shapeId}`);
    }

    if (motionDef) {
        // density is only used for HP_Shape_BuildMassProperties; mass=0 is overridden in applyMotionMassProperties
        const specMass = motionDef.mass !== undefined ? motionDef.mass : undefined;
        const density = (specMass !== undefined && specMass > 0) ? specMass / volume : 1;
        checkResult(HK.HP_Shape_SetDensity(shapeId, density), 'HP_Shape_SetDensity');
    }
    applyPhysicsMaterial(shapeId, materialDef);

    return { shapeId, size };
}

// Havok has no tapered capsule or cone primitive. Like the Babylon.js reference loader, a shape
// whose radiusTop and radiusBottom differ is built as a convex hull. The points (Y axis, centred):
// a cone frustum is two rings of 30 points; a tapered capsule is the two end spheres, centred
// at +-height / 2 (16 segments x 8 latitude steps each).
function taperedShapePoints(type, rTop, rBottom, height) {
    const points = [];
    const half = height * 0.5;
    if (type === 'cylinder') {
        const n = 30;
        for (let i = 0; i < n; i++) {
            const c = Math.cos(2 * Math.PI * i / (n - 1));
            const s = Math.sin(2 * Math.PI * i / (n - 1));
            points.push(c * rTop, half, s * rTop, c * rBottom, -half, s * rBottom);
        }
    } else {
        const segments = 16;
        const steps = 8;
        for (const [centerY, r] of [[half, rTop], [-half, rBottom]]) {
            for (let j = 0; j <= steps; j++) {
                const phi = Math.PI * j / steps;
                const y = centerY + r * Math.cos(phi);
                const ringRadius = r * Math.sin(phi);
                const count = (j === 0 || j === steps) ? 1 : segments;
                for (let k = 0; k < count; k++) {
                    const a = 2 * Math.PI * k / segments;
                    points.push(ringRadius * Math.cos(a), y, ringRadius * Math.sin(a));
                }
            }
        }
    }
    return new Float32Array(points);
}

// Collider outline of a tapered shape, as { positions, lineIndices }. Havok's own debug geometry
// of a hull is inset by the convex radius and hidden inside the render mesh, so the outline is
// built from the shape: the two rings where the side meets the ends (for a capsule the circles
// on which the side cone touches the end spheres), eight side lines, and for a capsule two arcs
// over each cap. Rings and arcs are circumscribed, like the unit cylinder outline.
function taperedShapeOutline(type, rTop, rBottom, height) {
    const segments = 32;
    const grow = 1 / Math.cos(Math.PI / segments);
    const half = height * 0.5;
    const positions = [];
    const lineIndices = [];
    // On a capsule the side leaves each sphere at the angle theta above its equator.
    const theta = type === 'capsule' ? Math.asin(Math.max(-1, Math.min(1, (rTop - rBottom) / Math.max(height, 0.0001)))) : 0;
    const ends = [
        { y: half + (type === 'capsule' ? rTop * Math.sin(theta) : 0), r: rTop * Math.cos(theta) },
        { y: -half + (type === 'capsule' ? rBottom * Math.sin(theta) : 0), r: rBottom * Math.cos(theta) }
    ];
    for (let e = 0; e < 2; e++) {
        for (let i = 0; i < segments; i++) {
            const a = (i / segments) * Math.PI * 2;
            positions.push(Math.cos(a) * ends[e].r * grow, ends[e].y, Math.sin(a) * ends[e].r * grow);
            lineIndices.push(e * segments + i, e * segments + (i + 1) % segments);
            if (e === 0 && i % (segments / 8) === 0) lineIndices.push(i, segments + i);
        }
    }
    if (type === 'capsule') {
        const caps = [
            { y: half, r: rTop, from: theta, to: Math.PI - theta },
            { y: -half, r: rBottom, from: Math.PI - theta, to: Math.PI * 2 + theta }
        ];
        for (const cap of caps) {
            for (const [ax, az] of [[1, 0], [0, 1]]) {
                for (let i = 0; i <= segments / 2; i++) {
                    const a = cap.from + (cap.to - cap.from) * i / (segments / 2);
                    const r = cap.r * grow;
                    positions.push(Math.cos(a) * r * ax, cap.y + Math.sin(a) * r, Math.cos(a) * r * az);
                    const index = positions.length / 3 - 1;
                    if (i > 0) lineIndices.push(index - 1, index);
                }
            }
        }
    }
    return { positions: new Float32Array(positions), lineIndices: new Uint32Array(lineIndices) };
}

// Havok WASM takes the points as an offset into its own heap.
function createConvexHullShapeFromPoints(points) {
    const offset = HK._malloc(points.length * 4);
    new Float32Array(HK.HEAPU8.buffer, offset, points.length).set(points);
    try {
        const created = HK.HP_Shape_CreateConvexHull(offset, points.length / 3);
        checkResult(created[0], 'HP_Shape_CreateConvexHull');
        return created[1];
    } finally {
        HK._free(offset);
    }
}

function createPhysicsShape(node, shapeDef, motionDef, materialDef) {
    if (!shapeDef) {
        throw new Error('Invalid KHR_implicit_shapes definition.');
    }

    let shapeId;
    let size;
    let shapeType = shapeDef.type;
    let debugOutline = null; // set for tapered shapes
    let volume = 0.0001;

    if (shapeDef.type === 'box' && shapeDef.box) {
        const boxSize = shapeDef.box.size || [1, 1, 1];
        size = [
            Math.abs(boxSize[0] * node.worldScale[0]),
            Math.abs(boxSize[1] * node.worldScale[1]),
            Math.abs(boxSize[2] * node.worldScale[2])
        ];

        const created = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, size);
        checkResult(created[0], 'HP_Shape_CreateBox');
        shapeId = created[1];
        volume = Math.max(size[0] * size[1] * size[2], 0.0001);
    } else if (shapeDef.type === 'sphere' && shapeDef.sphere) {
        const baseRadius = shapeDef.sphere.radius !== undefined ? shapeDef.sphere.radius : 0.5;
        const maxScale = Math.max(
            Math.abs(node.worldScale[0]),
            Math.abs(node.worldScale[1]),
            Math.abs(node.worldScale[2])
        );
        const radius = Math.max(Math.abs(baseRadius * maxScale), 0.0001);
        const created = HK.HP_Shape_CreateSphere([0, 0, 0], radius);
        checkResult(created[0], 'HP_Shape_CreateSphere');
        shapeId = created[1];
        size = [radius * 2, radius * 2, radius * 2];
        volume = Math.max((4.0 / 3.0) * Math.PI * radius * radius * radius, 0.0001);
    } else if (shapeDef.type === 'capsule' && shapeDef.capsule) {
        const capsuleDef = shapeDef.capsule;
        const radiusTop = capsuleDef.radiusTop !== undefined ? capsuleDef.radiusTop : 0.5;
        const radiusBottom = capsuleDef.radiusBottom !== undefined ? capsuleDef.radiusBottom : 0.5;
        const height = capsuleDef.height !== undefined ? capsuleDef.height : 1.0;
        const scaleXZ = Math.max(Math.abs(node.worldScale[0]), Math.abs(node.worldScale[2]));
        const scaledHalfShaft = Math.max(height * Math.abs(node.worldScale[1]) * 0.5, 0);
        if (radiusTop !== radiusBottom) {
            // Tapered capsule: convex hull of the two end spheres (see taperedShapePoints).
            const rT = Math.max(radiusTop * scaleXZ, 0.0001);
            const rB = Math.max(radiusBottom * scaleXZ, 0.0001);
            const shaft = scaledHalfShaft * 2;
            shapeId = createConvexHullShapeFromPoints(taperedShapePoints('capsule', rT, rB, shaft));
            shapeType = 'convexHull';
            debugOutline = taperedShapeOutline('capsule', rT, rB, shaft);
            const rMax = Math.max(rT, rB);
            size = [rMax * 2, shaft + rT + rB, rMax * 2];
            volume = Math.max(Math.PI * shaft * (rT * rT + rT * rB + rB * rB) / 3 + (2.0 / 3.0) * Math.PI * (rT * rT * rT + rB * rB * rB), 0.0001);
        } else {
            const scaledRadius = Math.max(radiusTop * scaleXZ, 0.0001);
            const created = HK.HP_Shape_CreateCapsule([0, -scaledHalfShaft, 0], [0, scaledHalfShaft, 0], scaledRadius);
            checkResult(created[0], 'HP_Shape_CreateCapsule');
            shapeId = created[1];
            size = [scaledRadius * 2, scaledHalfShaft * 2 + scaledRadius * 2, scaledRadius * 2];
            volume = Math.max(Math.PI * scaledRadius * scaledRadius * (scaledHalfShaft * 2) + (4.0 / 3.0) * Math.PI * scaledRadius * scaledRadius * scaledRadius, 0.0001);
        }
    } else if (shapeDef.type === 'cylinder' && shapeDef.cylinder) {
        const cylDef = shapeDef.cylinder;
        const cRadiusTop = cylDef.radiusTop !== undefined ? cylDef.radiusTop : 0.5;
        const cRadiusBottom = cylDef.radiusBottom !== undefined ? cylDef.radiusBottom : 0.5;
        const cHeight = cylDef.height !== undefined ? cylDef.height : 1.0;
        const maxCylRadius = Math.max(Math.max(cRadiusTop, cRadiusBottom), 0.0001);
        const scaleXZ = Math.max(Math.abs(node.worldScale[0]), Math.abs(node.worldScale[2]));
        const scaledCylRadius = Math.max(maxCylRadius * scaleXZ, 0.0001);
        const scaledCylHalfHeight = Math.max(cHeight * Math.abs(node.worldScale[1]) * 0.5, 0.0001);
        if (cRadiusTop !== cRadiusBottom) {
            // Cone frustum: convex hull of the two end rings (see taperedShapePoints).
            const rT = cRadiusTop * scaleXZ;
            const rB = cRadiusBottom * scaleXZ;
            const h = scaledCylHalfHeight * 2;
            shapeId = createConvexHullShapeFromPoints(taperedShapePoints('cylinder', rT, rB, h));
            shapeType = 'convexHull';
            debugOutline = taperedShapeOutline('cylinder', rT, rB, h);
        } else if (typeof HK.HP_Shape_CreateCylinder === 'function') {
            const created = HK.HP_Shape_CreateCylinder([0, -scaledCylHalfHeight, 0], [0, scaledCylHalfHeight, 0], scaledCylRadius);
            checkResult(created[0], 'HP_Shape_CreateCylinder');
            shapeId = created[1];
        } else {
            const s = [scaledCylRadius * 2, scaledCylHalfHeight * 2, scaledCylRadius * 2];
            const created = HK.HP_Shape_CreateBox([0, 0, 0], IDENTITY_QUATERNION, s);
            checkResult(created[0], 'HP_Shape_CreateBox');
            shapeId = created[1];
            shapeType = 'box';
        }
        size = [scaledCylRadius * 2, scaledCylHalfHeight * 2, scaledCylRadius * 2];
        volume = Math.max(Math.PI * scaledCylRadius * scaledCylRadius * scaledCylHalfHeight * 2, 0.0001);
        if (cRadiusTop !== cRadiusBottom) {
            const rT = cRadiusTop * scaleXZ;
            const rB = cRadiusBottom * scaleXZ;
            volume = Math.max(Math.PI * scaledCylHalfHeight * 2 * (rT * rT + rT * rB + rB * rB) / 3, 0.0001);
        }
    } else {
        throw new Error('Unsupported KHR_implicit_shapes collider type: ' + String(shapeDef.type));
    }

    if (motionDef) {
        // density is only used for HP_Shape_BuildMassProperties; mass=0 is overridden in applyMotionMassProperties
        const specMass = motionDef.mass !== undefined ? motionDef.mass : undefined;
        const density = (specMass !== undefined && specMass > 0) ? specMass / volume : 1;
        checkResult(HK.HP_Shape_SetDensity(shapeId, density), 'HP_Shape_SetDensity');
    }

    applyPhysicsMaterial(shapeId, materialDef);

    return { shapeId, size, shapeType, debugOutline };
}

// Collect descendant nodes that have a collider but no motion (compound children).
// Stops recursion into nodes that are their own dynamic bodies (have motion).
function collectDescendantColliders(nodeIndex, result, excludedSet) {
    const node = modelAsset.nodes[nodeIndex];
    for (const childIdx of node.children) {
        const child = modelAsset.nodes[childIdx];
        if (child.physicsExt && child.physicsExt.motion) {
            continue; // separate dynamic body, not part of this compound
        }
        if (child.physicsExt && child.physicsExt.collider && child.physicsExt.collider.geometry) {
            result.push(childIdx);
            excludedSet.add(childIdx);
        }
        collectDescendantColliders(childIdx, result, excludedSet);
    }
}

function initPhysics() {
    const world = HK.HP_World_Create();
    checkResult(world[0], 'HP_World_Create');
    worldId = world[1];

    checkResult(HK.HP_World_SetGravity(worldId, [0, -9.81, 0]), 'HP_World_SetGravity');
    checkResult(HK.HP_World_SetIdealStepTime(worldId, PHYSICS_DT), 'HP_World_SetIdealStepTime');

    const shapeDefs = (modelAsset.gltf.extensions && modelAsset.gltf.extensions.KHR_implicit_shapes && modelAsset.gltf.extensions.KHR_implicit_shapes.shapes) || [];
    const scenePhysics = (modelAsset.gltf.extensions && modelAsset.gltf.extensions.KHR_physics_rigid_bodies) || {};
    const materialDefs = scenePhysics.physicsMaterials || [];

    // First pass: compound bodies (nodes that have motion but no collider; their children provide the shapes).
    const excludedNodeIndices = new Set();
    for (let i = 0; i < modelAsset.nodes.length; i++) {
        const node = modelAsset.nodes[i];
        if (!node.physicsExt || !node.physicsExt.motion || node.physicsExt.collider) {
            continue; // not a compound parent
        }

        const childColliderIndices = [];
        collectDescendantColliders(i, childColliderIndices, excludedNodeIndices);
        if (childColliderIndices.length === 0) continue;

        if (typeof HK.HP_Shape_CreateContainer !== 'function') {
            console.warn('[WARN] HP_Shape_CreateContainer not available, skipping compound body:', node.name);
            continue;
        }

        const containerResult = HK.HP_Shape_CreateContainer();
        checkResult(containerResult[0], 'HP_Shape_CreateContainer');
        const containerShapeId = containerResult[1];
        const debugChildOutlines = [];

        const parentPos = vec3.create();
        const parentRot = quat.create();
        mat4.getTranslation(parentPos, node.restWorldMatrix);
        mat4.getRotation(parentRot, node.restWorldMatrix);
        const parentRotInv = quat.invert(quat.create(), parentRot);

        for (const childIdx of childColliderIndices) {
            const childNode = modelAsset.nodes[childIdx];
            const childGeom = childNode.physicsExt.collider.geometry;
            const childShapeIndex = childGeom.shape;
            const childMaterialDef = childNode.physicsExt.collider.physicsMaterial !== undefined
                ? materialDefs[childNode.physicsExt.collider.physicsMaterial]
                : null;

            let childShapeResult;
            if (childShapeIndex === undefined) {
                childShapeResult = createMeshPhysicsShape(childNode, childGeom, null, childMaterialDef);
            } else {
                childShapeResult = createPhysicsShape(childNode, shapeDefs[childShapeIndex], null, childMaterialDef);
            }
            if (!childShapeResult) continue;

            const childPos = vec3.create();
            const childRot = quat.create();
            mat4.getTranslation(childPos, childNode.restWorldMatrix);
            mat4.getRotation(childRot, childNode.restWorldMatrix);

            // Compute local transform relative to compound parent (rotation-only inverse, no scale)
            const relPos = vec3.subtract(vec3.create(), childPos, parentPos);
            const localPos = vec3.transformQuat(vec3.create(), relPos, parentRotInv);
            const localRot = quat.normalize(quat.create(), quat.multiply(quat.create(), parentRotInv, childRot));

            HK.HP_Shape_AddChild(
                containerShapeId,
                childShapeResult.shapeId,
                [
                    [localPos[0], localPos[1], localPos[2]],
                    [localRot[0], localRot[1], localRot[2], localRot[3]],
                    [1, 1, 1]
                ]
            );

            // Box and cylinder children are outlined from their size (see buildPhysicsDebugMeshes).
            if (childShapeResult.shapeType === 'box' || childShapeResult.shapeType === 'cylinder') {
                debugChildOutlines.push({
                    shapeType: childShapeResult.shapeType,
                    localMatrix: mat4.fromRotationTranslationScale(mat4.create(), localRot, localPos, childShapeResult.size)
                });
            }
        }

        const position = [parentPos[0], parentPos[1], parentPos[2]];
        const rotation = [parentRot[0], parentRot[1], parentRot[2], parentRot[3]];
        node.initialPosition = position;
        node.initialRotation = rotation;
        node.debugSize = [1, 1, 1];
        node.debugChildOutlines = debugChildOutlines;

        const motionDef = node.physicsExt.motion;
        const motionType = motionDef.isKinematic ? HK.MotionType.KINEMATIC : HK.MotionType.DYNAMIC;
        const gravityFactor = motionDef.gravityFactor !== undefined ? motionDef.gravityFactor : undefined;
        node.bodyId = createBody(containerShapeId, motionType, position, rotation, true, motionDef, gravityFactor);
        physicsNodes.push(node);
        dynamicNodes.push(node);
    }

    // Second pass: regular single-shape bodies (skip compound children consumed above).
    for (let i = 0; i < modelAsset.nodes.length; i++) {
        if (excludedNodeIndices.has(i)) continue;
        const node = modelAsset.nodes[i];

        if (!node.physicsExt || !node.physicsExt.collider || !node.physicsExt.collider.geometry) {
            continue;
        }

        const shapeIndex = node.physicsExt.collider.geometry.shape;
        const motionDef = node.physicsExt.motion || null;
        const materialDef = node.physicsExt.collider.physicsMaterial !== undefined
            ? materialDefs[node.physicsExt.collider.physicsMaterial]
            : null;

        let shapeResult;
        if (shapeIndex === undefined) {
            shapeResult = createMeshPhysicsShape(node, node.physicsExt.collider.geometry, motionDef, materialDef);
        } else {
            const shapeDef = shapeDefs[shapeIndex];
            shapeResult = createPhysicsShape(node, shapeDef, motionDef, materialDef);
        }

        if (!shapeResult) continue;

        const { shapeId, size, shapeType } = shapeResult;

        const position = vec3.create();
        const rotation = quat.create();
        mat4.getTranslation(position, node.restWorldMatrix);
        mat4.getRotation(rotation, node.restWorldMatrix);

        node.initialPosition = [position[0], position[1], position[2]];
        node.initialRotation = [rotation[0], rotation[1], rotation[2], rotation[3]];
        node.debugSize = size;
        node.debugShapeType = shapeType;
        node.debugOutline = shapeResult.debugOutline || null;

        const motionType = !motionDef
            ? HK.MotionType.STATIC
            : (motionDef.isKinematic ? HK.MotionType.KINEMATIC : HK.MotionType.DYNAMIC);
        const gravityFactor = motionDef && motionDef.gravityFactor !== undefined ? motionDef.gravityFactor : undefined;
        node.bodyId = createBody(shapeId, motionType, node.initialPosition, node.initialRotation, !!motionDef, motionDef, gravityFactor);
        physicsNodes.push(node);

        if (motionDef) {
            dynamicNodes.push(node);
        }
    }
}

function buildPhysicsDebugMeshes() {
    if (typeof HK.HP_Shape_CreateDebugDisplayGeometry !== 'function') {
        console.warn('[DEBUG] HP_Shape_CreateDebugDisplayGeometry not available, falling back to box debug');
        return;
    }
    for (const node of physicsNodes) {
        // Havok returns boxes and cylinders inset by their convex radius, so their debug geometry
        // lies just inside the render mesh and is hidden. They are outlined from their size instead.
        if (node.debugShapeType === 'box' || node.debugShapeType === 'cylinder') {
            node.debugTransformMatrix = mat4.create();
            continue;
        }

        let positions;
        let lineIndices;
        if (node.debugOutline) {
            // Tapered shapes are outlined from the shape itself (see taperedShapeOutline).
            positions = node.debugOutline.positions;
            lineIndices = node.debugOutline.lineIndices;
        } else {
            const shapeRes = HK.HP_Body_GetShape(node.bodyId);
            if (!shapeRes) continue;
            const shapeHandle = shapeRes[1];

            const geomRes = HK.HP_Shape_CreateDebugDisplayGeometry(shapeHandle);
            if (!geomRes) continue;
            const geomHandle = geomRes[1];

            let infoRes;
            try {
                infoRes = HK.HP_DebugGeometry_GetInfo(geomHandle);
            } catch (e) {
                HK.HP_DebugGeometry_Release(geomHandle);
                continue;
            }
            if (!infoRes) { HK.HP_DebugGeometry_Release(geomHandle); continue; }

            const info = infoRes[1]; // [posOffset, numVerts, triOffset, numTris]
            const posOffset = info[0];
            const numVerts  = info[1];
            const triOffset = info[2];
            const numTris   = info[3];

            // Copy data out of WASM heap before releasing
            positions = new Float32Array(HK.HEAPU8.buffer, posOffset, numVerts * 3).slice();
            const triIndices = new Uint32Array(HK.HEAPU8.buffer, triOffset, numTris * 3).slice();
            HK.HP_DebugGeometry_Release(geomHandle);

            if (numVerts === 0 || numTris === 0) continue;

            // Convert each triangle (i0,i1,i2) into 3 line pairs for wireframe
            lineIndices = new Uint32Array(numTris * 6);
            for (let t = 0; t < numTris; t++) {
                const i0 = triIndices[t * 3 + 0];
                const i1 = triIndices[t * 3 + 1];
                const i2 = triIndices[t * 3 + 2];
                lineIndices[t * 6 + 0] = i0; lineIndices[t * 6 + 1] = i1;
                lineIndices[t * 6 + 2] = i1; lineIndices[t * 6 + 3] = i2;
                lineIndices[t * 6 + 4] = i2; lineIndices[t * 6 + 5] = i0;
            }
        }

        const positionBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

        const indexBuffer = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        const useUint32 = !!extUint;
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,
            useUint32 ? lineIndices : new Uint16Array(lineIndices),
            gl.STATIC_DRAW);

        node.debugTransformMatrix = mat4.create();
        node.debugGLMesh = {
            positionBuffer,
            indexBuffer,
            count: lineIndices.length,
            indexType: useUint32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
        };
    }
}

function updatePhysicsTransforms() {
    for (const node of physicsNodes) {
        const pResult = HK.HP_Body_GetPosition(node.bodyId);
        checkResult(pResult[0], 'HP_Body_GetPosition');
        const qResult = HK.HP_Body_GetOrientation(node.bodyId);
        checkResult(qResult[0], 'HP_Body_GetOrientation');

        const position = pResult[1];
        const rotation = qResult[1];
        const rot = quat.fromValues(rotation[0], rotation[1], rotation[2], rotation[3]);
        const pos = vec3.fromValues(position[0], position[1], position[2]);
        mat4.fromRotationTranslationScale(node.worldMatrix, rot, pos, node.worldScale);

        // Debug transform: rotation + translation only (scale is already baked into shape geometry)
        if (node.debugTransformMatrix) {
            mat4.fromRotationTranslation(node.debugTransformMatrix, rot, pos);
        }
    }
}

function resetDynamicBodiesIfNeeded() {
    for (const node of dynamicNodes) {
        const pResult = HK.HP_Body_GetPosition(node.bodyId);
        checkResult(pResult[0], 'HP_Body_GetPosition reset');
        if (pResult[1][1] >= RESET_Y_THRESHOLD) {
            continue;
        }

        checkResult(HK.HP_Body_SetPosition(node.bodyId, node.initialPosition), 'HP_Body_SetPosition reset');
        checkResult(HK.HP_Body_SetOrientation(node.bodyId, node.initialRotation), 'HP_Body_SetOrientation reset');
        checkResult(HK.HP_Body_SetLinearVelocity(node.bodyId, [0, 0, 0]), 'HP_Body_SetLinearVelocity reset');
        checkResult(HK.HP_Body_SetAngularVelocity(node.bodyId, [0, 0, 0]), 'HP_Body_SetAngularVelocity reset');
    }
}

function drawPhysicsDebug() {
    if (!SHOW_DEBUG_COLLIDERS) {
        return;
    }

    gl.useProgram(lineProgram);
    gl.uniformMatrix4fv(lineUniforms.viewProj, false, viewProj);
    gl.disable(gl.CULL_FACE);

    // Size-based outline: the unit box or unit cylinder, scaled by the model matrix.
    const drawOutline = (shapeType, model, color) => {
        const mesh = shapeType === 'cylinder' ? debugCylinderMesh : debugBoxMesh;
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.positionBuffer);
        gl.enableVertexAttribArray(lineAttribs.position);
        gl.vertexAttribPointer(lineAttribs.position, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
        gl.uniformMatrix4fv(lineUniforms.model, false, model);
        gl.uniform4fv(lineUniforms.color, color);
        if (showWireframe) gl.drawElements(gl.LINES, mesh.count, gl.UNSIGNED_SHORT, 0);
    };

    for (const node of physicsNodes) {
        const isDynamic = !!node.physicsExt.motion;
        const color = isDynamic ? [1.0, 0.35, 0.2, 1.0] : [0.2, 0.9, 0.35, 1.0];

        if (node.debugGLMesh && node.debugTransformMatrix) {
            // Actual Havok shape wireframe
            gl.bindBuffer(gl.ARRAY_BUFFER, node.debugGLMesh.positionBuffer);
            gl.enableVertexAttribArray(lineAttribs.position);
            gl.vertexAttribPointer(lineAttribs.position, 3, gl.FLOAT, false, 0, 0);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, node.debugGLMesh.indexBuffer);
            gl.uniformMatrix4fv(lineUniforms.model, false, node.debugTransformMatrix);
            gl.uniform4fv(lineUniforms.color, color);
            if (showWireframe) gl.drawElements(gl.LINES, node.debugGLMesh.count, node.debugGLMesh.indexType, 0);
        } else {
            // Box / cylinder outline (or the bounding box when no debug geometry is available)
            const model = node.debugTransformMatrix ? mat4.clone(node.debugTransformMatrix) : mat4.clone(node.worldMatrix);
            mat4.scale(model, model, node.debugSize);
            drawOutline(node.debugShapeType, model, color);
        }

        // Box and cylinder children of a compound body
        if (node.debugChildOutlines && node.debugTransformMatrix) {
            for (const child of node.debugChildOutlines) {
                const model = mat4.multiply(mat4.create(), node.debugTransformMatrix, child.localMatrix);
                drawOutline(child.shapeType, model, color);
            }
        }
    }

    gl.enable(gl.CULL_FACE);
}

function renderFrame(timeSec) {
    for (let i = 0; i < PHYSICS_SUBSTEPS; i++) {
        checkResult(HK.HP_World_Step(worldId, PHYSICS_DT), 'HP_World_Step');
    }
    resetDynamicBodiesIfNeeded();
    updatePhysicsTransforms();

    gl.clearColor(0.97, 0.97, 0.98, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    const aspect = canvas.width / canvas.height;
    mat4.perspective(projection, 0.4, aspect, 0.1, 2000);

    // Reference view: the camera authored in the model (yfov 0.4 rad), fixed.
    const eye = vec3.fromValues(-0.03, 5.09, -14.08);
    mat4.lookAt(view, eye, [0.09, 1.55, 0.29], [0, 1, 0]);
    mat4.multiply(viewProj, projection, view);

    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.viewProj, false, viewProj);
    gl.uniform3fv(uniforms.lightDir, [0.45, 1.0, 0.35]);

    drawModel();
    drawPhysicsDebug();

    requestAnimationFrame((ts) => renderFrame(ts * 0.001));
}

async function main() {
    canvas = document.getElementById('c');
    gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) {
        throw new Error('WebGL 1.0 is not supported in this browser.');
    }

    extUint = gl.getExtension('OES_element_index_uint');

    const vsSource = document.getElementById('vs').textContent;
    const fsSource = document.getElementById('fs').textContent;
    const lineVsSource = document.getElementById('vs-line').textContent;
    const lineFsSource = document.getElementById('fs-line').textContent;

    program = createProgram(vsSource, fsSource);
    lineProgram = createProgram(lineVsSource, lineFsSource);

    attribs = {
        position: gl.getAttribLocation(program, 'aPosition'),
        normal: gl.getAttribLocation(program, 'aNormal'),
        uv: gl.getAttribLocation(program, 'aTexCoord')
    };

    uniforms = {
        viewProj: gl.getUniformLocation(program, 'uViewProj'),
        model: gl.getUniformLocation(program, 'uModel'),
        texture: gl.getUniformLocation(program, 'uTexture'),
        hasTexture: gl.getUniformLocation(program, 'uHasTexture'),
        baseColor: gl.getUniformLocation(program, 'uBaseColor'),
        lightDir: gl.getUniformLocation(program, 'uLightDir')
    };

    lineAttribs = {
        position: gl.getAttribLocation(lineProgram, 'aPosition')
    };

    lineUniforms = {
        viewProj: gl.getUniformLocation(lineProgram, 'uViewProj'),
        model: gl.getUniformLocation(lineProgram, 'uModel'),
        color: gl.getUniformLocation(lineProgram, 'uColor')
    };

    resize();
    window.addEventListener('resize', resize);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    HK = await HavokPhysics();

window.addEventListener('keydown', event => {
    const isWKey = event.code === 'KeyW' || event.key === 'w' || event.key === 'W';
    if (!isWKey || event.repeat) return;
    showWireframe = !showWireframe;
    const hint = document.getElementById('hint');
    if (hint) hint.textContent = 'W: wireframe ' + (showWireframe ? 'ON' : 'OFF');
});


    whiteTexture = createSolidTexture(255, 255, 255, 255);
    debugBoxMesh = createDebugWireframeBoxMesh();
    debugCylinderMesh = createDebugWireframeCylinderMesh();

    modelAsset = await buildModel(MODEL_URL);

    const bbox = modelAsset.bbox;
    const centerX = (bbox.min[0] + bbox.max[0]) * 0.5;
    const centerY = (bbox.min[1] + bbox.max[1]) * 0.5;
    const centerZ = (bbox.min[2] + bbox.max[2]) * 0.5;
    const sizeX = bbox.max[0] - bbox.min[0];
    const sizeY = bbox.max[1] - bbox.min[1];
    const sizeZ = bbox.max[2] - bbox.min[2];
    const diagonal = Math.sqrt(sizeX * sizeX + sizeY * sizeY + sizeZ * sizeZ);


    initPhysics();
    buildPhysicsDebugMeshes();
    updatePhysicsTransforms();

    requestAnimationFrame((ts) => renderFrame(ts * 0.001));
}

main().catch((err) => {
    console.error(err);
});
