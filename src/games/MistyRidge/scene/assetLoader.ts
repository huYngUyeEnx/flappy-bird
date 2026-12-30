import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import {
  ASSET_TARGET_HEIGHTS,
  ENABLE_EXTERNAL_ASSETS,
  FENCE_TARGET_WIDTH,
} from "../constants";
import type { AssetLoadStatus } from "../types";

export interface ExternalAssetSpec {
  key:
    | "pineTree"
    | "rock"
    | "berryBush"
    | "campfire"
    | "fence"
    | "survivor"
    | "stalker"
    | "hdriDusk";
  path: string;
  kind: "glb" | "hdr";
  targetHeight?: number;
  /** Optional local-X width normalization target (e.g. ~3.1m palisade fence segment) */
  targetWidth?: number;
}

/**
 * Single manifest of optional Stage 2B external `.glb` & `.hdr` assets under
 * `public/assets/misty-ridge/`. Missing files fall back silently to procedural meshes.
 */
export const EXTERNAL_ASSET_SPECS: readonly ExternalAssetSpec[] = [
  {
    key: "pineTree",
    path: "/assets/misty-ridge/pine_tree.glb",
    kind: "glb",
    targetHeight: ASSET_TARGET_HEIGHTS.pineTree,
  },
  {
    key: "rock",
    path: "/assets/misty-ridge/rock_cluster.glb",
    kind: "glb",
    targetHeight: ASSET_TARGET_HEIGHTS.rock,
  },
  {
    key: "berryBush",
    path: "/assets/misty-ridge/berry_bush.glb",
    kind: "glb",
    targetHeight: ASSET_TARGET_HEIGHTS.berryBush,
  },
  {
    key: "campfire",
    path: "/assets/misty-ridge/campfire.glb",
    kind: "glb",
    targetHeight: ASSET_TARGET_HEIGHTS.campfire,
  },
  {
    key: "fence",
    path: "/assets/misty-ridge/wood_fence.glb",
    kind: "glb",
    targetHeight: ASSET_TARGET_HEIGHTS.fence,
    targetWidth: FENCE_TARGET_WIDTH,
  },
  {
    key: "survivor",
    path: "/assets/misty-ridge/survivor_rig.glb",
    kind: "glb",
    targetHeight: ASSET_TARGET_HEIGHTS.survivor,
  },
  {
    key: "stalker",
    path: "/assets/misty-ridge/forest_stalker.glb",
    kind: "glb",
    targetHeight: ASSET_TARGET_HEIGHTS.stalker,
  },
  {
    key: "hdriDusk",
    path: "/assets/misty-ridge/dusk_sky.hdr",
    kind: "hdr",
  },
];

export interface PineInstancedLayers {
  trunkGeo: THREE.BufferGeometry;
  trunkMat: THREE.Material;
  foliageGeo: THREE.BufferGeometry;
  foliageMat: THREE.Material;
}

export interface LoadedAssetPack {
  pineLayers: PineInstancedLayers | null;
  rockTemplate: THREE.Group | null;
  berryBushTemplate: THREE.Group | null;
  campfireTemplate: THREE.Group | null;
  fenceTemplate: THREE.Group | null;
  survivorTemplate: THREE.Group | null;
  stalkerTemplate: THREE.Group | null;
  envMap: THREE.Texture | null;
  usedExternalCount: number;
  dispose: () => void;
}

const FETCH_TIMEOUT_MS = 8000;

/**
 * Fetches binary asset bytes safely with an 8s timeout (4G-safe for Stage 2B) and SPA HTML-fallback guard.
 * Returns null cleanly on 404, timeout, abort, or HTML rewrite response (never throws).
 */
async function fetchBinaryIfPresent(
  url: string,
  expectedKind: "glb" | "hdr",
  parentSignal?: AbortSignal
): Promise<ArrayBuffer | null> {
  if (typeof window === "undefined" || typeof fetch !== "function") return null;
  if (parentSignal?.aborted) return null;

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  const onParentAbort = () => controller.abort();
  parentSignal?.addEventListener("abort", onParentAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: "GET",
      signal: controller.signal,
      cache: "force-cache",
    });
    if (!res.ok) return null;

    const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
    // Guard against Vite/Vercel SPA rewrites returning index.html with HTTP 200
    if (contentType.includes("text/html") || contentType.includes("application/xhtml")) {
      return null;
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 16) return null;

    const bytes = new Uint8Array(buffer, 0, Math.min(16, buffer.byteLength));
    if (expectedKind === "glb") {
      // Binary glTF 2.0 magic header: "glTF" (0x67, 0x6C, 0x54, 0x46)
      const isGlb =
        bytes[0] === 0x67 &&
        bytes[1] === 0x6c &&
        bytes[2] === 0x54 &&
        bytes[3] === 0x46;
      if (!isGlb) return null;
    } else {
      // Radiance HDR header starts with "#?" (0x23, 0x3F)
      const isHdr = bytes[0] === 0x23 && bytes[1] === 0x3f;
      if (!isHdr) return null;
    }

    return buffer;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timeoutId);
    parentSignal?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Normalizes an imported `.glb` scene graph via Box3:
 * - Uniformly scales to `targetHeight` (1 unit = 1m)
 * - When `targetWidth` is specified (e.g. `wood_fence.glb` at ~3.1m), scales local X to match
 *   collision width while clamping X/Y aspect ratio to `[0.65..1.65]` to avoid severe distortion
 * - Centers X & Z around 0 and grounds bottom strictly at y = 0
 * - Preserves glTF 2.0 forward (+Z) and enables shadow casting/receiving
 */
export function normalizeGlbModel(
  sceneRoot: THREE.Object3D,
  targetHeight: number,
  targetWidth?: number
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.add(sceneRoot);

  sceneRoot.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(sceneRoot);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const safeHeight = rawSize.y > 0.001 ? rawSize.y : 1;
  const uniformScale = targetHeight / safeHeight;

  if (targetWidth && rawSize.x > 0.001) {
    const rawScaleX = targetWidth / rawSize.x;
    const clampedScaleX = Math.max(
      uniformScale * 0.65,
      Math.min(uniformScale * 1.65, rawScaleX)
    );
    sceneRoot.scale.set(
      sceneRoot.scale.x * clampedScaleX,
      sceneRoot.scale.y * uniformScale,
      sceneRoot.scale.z * uniformScale
    );
  } else {
    sceneRoot.scale.multiplyScalar(uniformScale);
  }

  sceneRoot.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(sceneRoot);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);

  sceneRoot.position.x -= scaledCenter.x;
  sceneRoot.position.z -= scaledCenter.z;
  sceneRoot.position.y -= scaledBox.min.y;

  sceneRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function mergeBakedGeometries(
  parts: Array<{ geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }>
): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];

  for (const part of parts) {
    const cloned = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    cloned.applyMatrix4(part.matrix);
    if (!cloned.getAttribute("normal")) {
      cloned.computeVertexNormals();
    }

    const posAttr = cloned.getAttribute("position");
    const normAttr = cloned.getAttribute("normal");
    const uvAttr = cloned.getAttribute("uv");

    for (let i = 0; i < posAttr.count; i++) {
      positions.push(posAttr.getX(i), posAttr.getY(i), posAttr.getZ(i));
      if (normAttr) {
        normals.push(normAttr.getX(i), normAttr.getY(i), normAttr.getZ(i));
      } else {
        normals.push(0, 1, 0);
      }
      if (uvAttr) {
        uvs.push(uvAttr.getX(i), uvAttr.getY(i));
      } else {
        uvs.push(0, 0);
      }
    }
    cloned.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  return merged;
}

/**
 * Splits a normalized `pine_tree.glb` into 2 InstancedMesh layers (trunk + foliage)
 * when multiple child meshes or materials exist so forest instancing & falling trees keep working.
 */
function extractPineLayers(normalizedRoot: THREE.Group): PineInstancedLayers | null {
  normalizedRoot.updateMatrixWorld(true);
  const trunkParts: Array<{ geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = [];
  const foliageParts: Array<{ geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = [];
  let trunkMat: THREE.Material | null = null;
  let foliageMat: THREE.Material | null = null;

  normalizedRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const nameHint = `${obj.name} ${mat?.name ?? ""}`.toLowerCase();

    const looksLikeTrunk =
      /trunk|bark|wood|stem|log/.test(nameHint) ||
      (!/leaf|leaves|foliage|needle|crown|canopy|pine_top/.test(nameHint) &&
        mat instanceof THREE.MeshStandardMaterial &&
        mat.color.r > mat.color.g * 1.05 &&
        mat.color.r > mat.color.b * 1.15);

    if (looksLikeTrunk) {
      trunkParts.push({ geo: obj.geometry, matrix: obj.matrixWorld.clone() });
      if (!trunkMat && mat) trunkMat = mat.clone();
    } else {
      foliageParts.push({ geo: obj.geometry, matrix: obj.matrixWorld.clone() });
      if (!foliageMat && mat) foliageMat = mat.clone();
    }
  });

  // Fallback split if model only contained a single unified mesh
  if (trunkParts.length === 0 && foliageParts.length > 0) {
    const stubGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.01, 4);
    trunkParts.push({ geo: stubGeo, matrix: new THREE.Matrix4() });
    trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3626, roughness: 0.92 });
  }
  if (foliageParts.length === 0 && trunkParts.length > 0) {
    foliageParts.push(...trunkParts);
    foliageMat = trunkMat;
  }

  const trunkGeo = mergeBakedGeometries(trunkParts);
  const foliageGeo = mergeBakedGeometries(foliageParts);
  if (!trunkGeo || !foliageGeo || !trunkMat || !foliageMat) {
    trunkGeo?.dispose();
    foliageGeo?.dispose();
    return null;
  }

  return {
    trunkGeo,
    trunkMat,
    foliageGeo,
    foliageMat,
  };
}

function disposeObjectTree(root: THREE.Object3D | null): void {
  if (!root) return;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        m.dispose();
      }
    }
  });
}

function parseGlbBuffer(
  loader: GLTFLoader,
  buffer: ArrayBuffer
): Promise<THREE.Group | null> {
  return new Promise((resolve) => {
    try {
      loader.parse(
        buffer,
        "",
        (gltf) => resolve(gltf.scene),
        () => resolve(null)
      );
    } catch {
      resolve(null);
    }
  });
}

/**
 * Loads all available `.glb` models & optional `.hdr` environment map asynchronously.
 * Never throws or blocks rendering — missing or invalid assets silently fall back to procedural geometry.
 * When `ENABLE_EXTERNAL_ASSETS` is `false`, resolves immediately with zero network requests.
 */
export async function loadMistyRidgeAssets(
  renderer: THREE.WebGLRenderer,
  onProgress?: (status: AssetLoadStatus) => void,
  signal?: AbortSignal
): Promise<LoadedAssetPack> {
  const total = EXTERNAL_ASSET_SPECS.length;
  let loaded = 0;
  let usedExternalCount = 0;
  let hasHdri = false;

  const pack: LoadedAssetPack = {
    pineLayers: null,
    rockTemplate: null,
    berryBushTemplate: null,
    campfireTemplate: null,
    fenceTemplate: null,
    survivorTemplate: null,
    stalkerTemplate: null,
    envMap: null,
    usedExternalCount: 0,
    dispose: () => {
      if (pack.pineLayers) {
        pack.pineLayers.trunkGeo.dispose();
        pack.pineLayers.trunkMat.dispose();
        pack.pineLayers.foliageGeo.dispose();
        pack.pineLayers.foliageMat.dispose();
        pack.pineLayers = null;
      }
      disposeObjectTree(pack.rockTemplate);
      disposeObjectTree(pack.berryBushTemplate);
      disposeObjectTree(pack.campfireTemplate);
      disposeObjectTree(pack.fenceTemplate);
      disposeObjectTree(pack.survivorTemplate);
      disposeObjectTree(pack.stalkerTemplate);
      pack.envMap?.dispose();
      pack.envMap = null;
    },
  };

  const report = (ready: boolean) => {
    if (signal?.aborted) return;
    onProgress?.({
      loaded,
      total,
      ready,
      usedExternalCount,
      hasHdri,
    });
  };

  if (!ENABLE_EXTERNAL_ASSETS) {
    loaded = total;
    report(true);
    return pack;
  }

  const gltfLoader = new GLTFLoader();
  const hdrLoader = new HDRLoader();

  report(false);

  await Promise.all(
    EXTERNAL_ASSET_SPECS.map(async (spec) => {
      try {
        const buffer = await fetchBinaryIfPresent(spec.path, spec.kind, signal);
        if (!buffer || signal?.aborted) return;

        if (spec.kind === "glb") {
          const parsed = await parseGlbBuffer(gltfLoader, buffer);
          if (!parsed || signal?.aborted) {
            disposeObjectTree(parsed);
            return;
          }
          const normalized = normalizeGlbModel(
            parsed,
            spec.targetHeight ?? 1.5,
            spec.targetWidth
          );
          if (spec.key === "pineTree") {
            const layers = extractPineLayers(normalized);
            disposeObjectTree(normalized);
            if (layers) {
              pack.pineLayers = layers;
              usedExternalCount += 1;
            }
          } else if (spec.key === "rock") {
            pack.rockTemplate = normalized;
            usedExternalCount += 1;
          } else if (spec.key === "berryBush") {
            pack.berryBushTemplate = normalized;
            usedExternalCount += 1;
          } else if (spec.key === "campfire") {
            pack.campfireTemplate = normalized;
            usedExternalCount += 1;
          } else if (spec.key === "fence") {
            pack.fenceTemplate = normalized;
            usedExternalCount += 1;
          } else if (spec.key === "survivor") {
            pack.survivorTemplate = normalized;
            usedExternalCount += 1;
          } else if (spec.key === "stalker") {
            pack.stalkerTemplate = normalized;
            usedExternalCount += 1;
          }
        } else if (spec.kind === "hdr") {
          const texData = hdrLoader.parse(buffer);
          if (!texData || signal?.aborted) return;
          const rawTex = new THREE.DataTexture(
            texData.data,
            texData.width,
            texData.height,
            THREE.RGBAFormat,
            texData.type
          );
          rawTex.mapping = THREE.EquirectangularReflectionMapping;
          rawTex.minFilter = THREE.LinearFilter;
          rawTex.magFilter = THREE.LinearFilter;
          rawTex.needsUpdate = true;

          const pmrem = new THREE.PMREMGenerator(renderer);
          pmrem.compileEquirectangularShader();
          const envRT = pmrem.fromEquirectangular(rawTex);
          rawTex.dispose();
          pmrem.dispose();

          if (signal?.aborted) {
            envRT.dispose();
            return;
          }

          pack.envMap = envRT.texture;
          hasHdri = true;
          usedExternalCount += 1;
        }
      } catch {
        // Silent fallback to procedural visuals
      } finally {
        loaded += 1;
        report(loaded >= total);
      }
    })
  );

  pack.usedExternalCount = usedExternalCount;
  if (signal?.aborted) {
    pack.dispose();
    return pack;
  }

  report(true);
  return pack;
}
