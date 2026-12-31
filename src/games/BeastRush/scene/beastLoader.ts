import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { BEAST_ASSET_CONFIG, RACER_ROSTER } from "../constants";
import type {
  BeastAnimState,
  BeastClipAliases,
  BeastModelSlot,
  BeastPbrTextureSet,
  BeastSlotAssetConfig,
} from "../types";
import {
  type BeastVisualController,
  createBeastAuraOverlay,
  createProceduralBeastRig,
} from "./beastFactory";

// ============================================================================
// Plug-and-Play External Rigged `.glb` Loader for Quadruped & Biped Beasts
// Features:
//  - Zero network requests when ENABLE_EXTERNAL_BEAST_ASSETS === false or URL is empty
//  - Anti-SPA HTML rewrite check (content-type + binary `glTF` magic bytes)
//  - In-memory `KHR_materials_pbrSpecularGlossiness` -> `pbrMetallicRoughness` shim
//    (preserves all Sketchfab/Blender 2012 fur & coat textures in three@0.188 without touching disk `.glb`!)
//  - Automatic removal of unskinned Sketchfab stage floor planes (e.g. `Plane_unnamed_0`)
//  - Blender fur material fix (`alphaTest: 0.42`, `transparent: false`, `depthWrite: true`, `DoubleSide`)
//  - Automatic Box3 normalization (feet grounded to y = 0, yawOffsetRad applied)
//  - Case-insensitive clipAliases matcher (strips Armature| / numeric prefixes cleanly)
//  - Mandatory `SkeletonUtils.clone()` for all SkinnedMesh instances (player + 5 AI rivals!)
//  - Dev-only `console.info` dump of clips, raw/normalized Box3, and 1× / 6× triangle counts
// ============================================================================

interface GroundingDiagnostics {
  bindMinY: number;
  animSampleMinY: number;
  animSampleMaxY: number;
  toeBoneMinY: number | null;
  appliedScale: number;
  wrapperPosY: number;
  roadSurfaceY: number;
  finalFootWorldY: number;
}

interface LoadedBeastTemplate {
  slot: BeastModelSlot;
  config: BeastSlotAssetConfig;
  scene: THREE.Object3D;
  clips: THREE.AnimationClip[];
  clipMap: Partial<Record<keyof BeastClipAliases, THREE.AnimationClip>>;
  ownedTextures: THREE.Texture[];
  rawSize: THREE.Vector3;
  normalizedSize: THREE.Vector3;
  triangleCount: number;
  grounding: GroundingDiagnostics;
}

export interface LoadedBeastPack {
  hasAnyExternal: boolean;
  templates: Partial<Record<BeastModelSlot, LoadedBeastTemplate>>;
  /** Lazy-loads a single beast slot on demand (deduplicated & cached in RAM). */
  ensureSlotLoaded: (
    slot: BeastModelSlot
  ) => Promise<LoadedBeastTemplate | null>;
  /** Returns true when `slot` is already cached in RAM. */
  hasSlot: (slot: BeastModelSlot) => boolean;
  dispose: () => void;
}

/**
 * Safely percent-encodes asset URLs with spaces or special characters (e.g. `Zombie Running.fbx`)
 * without double-encoding already-encoded paths like `Zombie%20Running.fbx`.
 */
function encodeAssetUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  try {
    return encodeURI(decodeURI(trimmed));
  } catch {
    return encodeURI(trimmed);
  }
}

function normalizeClipName(name: string): string {
  // Strip common Blender/Mixamo rig prefixes ("Armature|", "mixamorig:", "01_") cleanly
  const withoutRigPrefix = name.replace(/^[a-z0-9_.\-\s]+[|:]/i, "");
  return withoutRigPrefix.replace(/^\d+[_\-\s]+/, "").trim().toLowerCase();
}

function matchClipAliases(
  clips: THREE.AnimationClip[],
  aliases: BeastClipAliases
): Partial<Record<keyof BeastClipAliases, THREE.AnimationClip>> {
  const result: Partial<Record<keyof BeastClipAliases, THREE.AnimationClip>> = {};
  const keys: Array<keyof BeastClipAliases> = [
    "run",
    "walk",
    "idle",
    "creep",
    "jump",
    "skill",
  ];

  for (let k = 0; k < keys.length; k++) {
    const key = keys[k];
    const patterns = aliases[key];
    let matched: THREE.AnimationClip | undefined;

    for (let p = 0; p < patterns.length && !matched; p++) {
      const pat = patterns[p].toLowerCase();
      for (let c = 0; c < clips.length; c++) {
        const clean = normalizeClipName(clips[c].name);
        if (clean === pat || clean.includes(pat)) {
          matched = clips[c];
          break;
        }
      }
    }
    if (matched) {
      result[key] = matched;
    }
  }

  // Fallback: if run wasn't matched by alias, fall back to walk or the first clip
  if (!result.run) {
    result.run = result.walk ?? clips[0];
  }
  return result;
}

/**
 * In-memory GLB JSON chunk upgrade for legacy Sketchfab/Blender models using
 * `KHR_materials_pbrSpecularGlossiness` (removed in Three.js r150+).
 * Never modifies the file on disk (100% ShareAlike compliant) and keeps every
 * embedded PNG/JPEG texture, skeleton, and animation bufferView byte-identical!
 */
interface GltfSpecGlossExtension {
  diffuseFactor?: number[];
  diffuseTexture?: { index: number; texCoord?: number };
  glossinessFactor?: number;
}

interface GltfJsonMaterial {
  name?: string;
  alphaMode?: string;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    baseColorTexture?: { index: number; texCoord?: number };
    metallicFactor?: number;
    roughnessFactor?: number;
  };
  extensions?: Record<string, unknown>;
}

interface GltfJsonDocument {
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  materials?: GltfJsonMaterial[];
}

function upgradeLegacySpecGlossGlbInMemory(buffer: ArrayBuffer): ArrayBuffer {
  if (buffer.byteLength < 28) return buffer;
  const view = new DataView(buffer);
  const chunk0Length = view.getUint32(12, true);
  const chunk0Type = view.getUint32(16, true);
  // 0x4E4F534A === "JSON"
  if (chunk0Type !== 0x4e4f534a || 20 + chunk0Length > buffer.byteLength) {
    return buffer;
  }

  const decoder = new TextDecoder("utf-8");
  const jsonText = decoder.decode(new Uint8Array(buffer, 20, chunk0Length));
  if (!jsonText.includes("KHR_materials_pbrSpecularGlossiness")) {
    return buffer;
  }

  let doc: GltfJsonDocument;
  try {
    doc = JSON.parse(jsonText) as GltfJsonDocument;
  } catch {
    return buffer;
  }

  let mutated = false;
  if (Array.isArray(doc.materials)) {
    for (let i = 0; i < doc.materials.length; i++) {
      const mat = doc.materials[i];
      const ext = mat.extensions?.KHR_materials_pbrSpecularGlossiness as
        | GltfSpecGlossExtension
        | undefined;
      if (!ext) continue;

      const pbr = mat.pbrMetallicRoughness ?? {};
      if (ext.diffuseTexture && !pbr.baseColorTexture) {
        pbr.baseColorTexture = ext.diffuseTexture;
      }
      if (Array.isArray(ext.diffuseFactor) && !pbr.baseColorFactor) {
        // Legacy SpecGloss diffuseFactor often sits dark (~0.38) in linear PBR; lift textured coat gently
        const hasTex = Boolean(ext.diffuseTexture);
        const lift = (v: number): number =>
          hasTex && v > 0.05 ? Math.min(1, Math.pow(v, 0.52)) : v;
        pbr.baseColorFactor = [
          lift(ext.diffuseFactor[0] ?? 1),
          lift(ext.diffuseFactor[1] ?? 1),
          lift(ext.diffuseFactor[2] ?? 1),
          ext.diffuseFactor[3] ?? 1,
        ];
      }
      pbr.metallicFactor = 0.0;
      const gloss = typeof ext.glossinessFactor === "number" ? ext.glossinessFactor : 0.2;
      // Natural matte fur/coat roughness (avoid shiny plastic look under bright sky!)
      pbr.roughnessFactor = Math.max(0.58, Math.min(0.95, 1.0 - gloss * 0.65));

      mat.pbrMetallicRoughness = pbr;
      if (mat.extensions) {
        delete mat.extensions.KHR_materials_pbrSpecularGlossiness;
        if (Object.keys(mat.extensions).length === 0) {
          delete mat.extensions;
        }
      }
      mutated = true;
    }
  }

  if (!mutated) return buffer;

  if (Array.isArray(doc.extensionsUsed)) {
    doc.extensionsUsed = doc.extensionsUsed.filter(
      (e) => e !== "KHR_materials_pbrSpecularGlossiness"
    );
  }
  if (Array.isArray(doc.extensionsRequired)) {
    doc.extensionsRequired = doc.extensionsRequired.filter(
      (e) => e !== "KHR_materials_pbrSpecularGlossiness"
    );
  }

  const encoder = new TextEncoder();
  const rawJsonBytes = encoder.encode(JSON.stringify(doc));
  // GLB JSON chunk length must be padded to a 4-byte boundary using ASCII spaces (0x20)
  const paddedJsonLen = (rawJsonBytes.byteLength + 3) & ~3;
  const binChunkOffset = 20 + chunk0Length;
  const binRemainderLen = buffer.byteLength - binChunkOffset;
  const newTotalLen = 20 + paddedJsonLen + binRemainderLen;

  const out = new ArrayBuffer(newTotalLen);
  const outBytes = new Uint8Array(out);
  const outView = new DataView(out);

  // Copy 12-byte GLB header and update total byte length
  outBytes.set(new Uint8Array(buffer, 0, 12), 0);
  outView.setUint32(8, newTotalLen, true);

  // Write updated JSON chunk header + payload + space padding
  outView.setUint32(12, paddedJsonLen, true);
  outView.setUint32(16, 0x4e4f534a, true);
  outBytes.set(rawJsonBytes, 20);
  for (let i = rawJsonBytes.byteLength; i < paddedJsonLen; i++) {
    outBytes[20 + i] = 0x20;
  }

  // Copy original BIN chunk untouched
  if (binRemainderLen > 0) {
    outBytes.set(new Uint8Array(buffer, binChunkOffset), 20 + paddedJsonLen);
  }
  return out;
}

/**
 * Removes static Sketchfab presentation floor planes (e.g., `Plane_unnamed_0`)
 * that are NOT skinned to the creature skeleton so they don't float under the beast
 * or corrupt automatic Box3 size normalization!
 */
function stripStageFloorPlanes(root: THREE.Object3D): void {
  const toRemove: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && !(obj instanceof THREE.SkinnedMesh)) {
      const n = obj.name.toLowerCase();
      const matName =
        !Array.isArray(obj.material) && obj.material
          ? obj.material.name.toLowerCase()
          : "";
      if (
        n.includes("plane") ||
        n.includes("floor") ||
        n.includes("ground") ||
        matName === "unnamed"
      ) {
        toRemove.push(obj);
      }
    }
  });
  for (let i = 0; i < toRemove.length; i++) {
    const mesh = toRemove[i];
    mesh.parent?.remove(mesh);
    if (mesh instanceof THREE.Mesh) {
      mesh.geometry?.dispose();
    }
  }
}

/**
 * Fixes legacy Blender 2012 alpha-blended fur shells (`fur__fella3_jpg_001` etc.)
 * to crisp WebGL alpha-cutout (`alphaTest: 0.42`, `transparent: false`, `depthWrite: true`, `DoubleSide`)
 * so fur cards never render black halos or depth-sort inside-out!
 */
function sanitizeWolfMaterials(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      const lower = m.name.toLowerCase();
      const hasAlphaFur =
        m.transparent ||
        m.alphaMap !== null ||
        lower.includes("fur") ||
        lower.includes("hair") ||
        lower.includes("feather");

      if (hasAlphaFur) {
        m.alphaTest = lower.includes("fenghuang") ? 0.34 : 0.42;
        m.transparent = false;
        m.depthWrite = true;
        m.side = THREE.DoubleSide;
        m.roughness = Math.max(0.75, m.roughness);
      } else {
        m.roughness = Math.max(0.62, m.roughness);
      }
      // Keep direct sunlight crisp without harsh white PMREM sky glare on fur
      m.envMapIntensity = 0.18;
      m.needsUpdate = true;
    }
  });
}

function countSceneTriangles(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.geometry) {
      const geo = obj.geometry;
      if (geo.index) {
        tris += Math.floor(geo.index.count / 3);
      } else {
        const pos = geo.getAttribute("position");
        if (pos) tris += Math.floor(pos.count / 3);
      }
    }
  });
  return tris;
}

/**
 * Prevents Mixamo root-motion clips exported without "In Place" (e.g. Run.fbx with dZ = 5.38m)
 * from sliding forward/sideways out of their shadow disc and snapping back on loop,
 * while preserving natural vertical stride bounce (Y)!
 */
function stripHorizontalRootMotion(clips: THREE.AnimationClip[]): void {
  for (let c = 0; c < clips.length; c++) {
    const tracks = clips[c].tracks;
    for (let t = 0; t < tracks.length; t++) {
      const tr = tracks[t];
      if (!/hips\.position$/i.test(tr.name)) continue;
      const vals = tr.values;
      if (vals.length < 6) continue;
      let minX = vals[0];
      let maxX = vals[0];
      let minZ = vals[2];
      let maxZ = vals[2];
      for (let i = 0; i < vals.length; i += 3) {
        if (vals[i] < minX) minX = vals[i];
        if (vals[i] > maxX) maxX = vals[i];
        if (vals[i + 2] < minZ) minZ = vals[i + 2];
        if (vals[i + 2] > maxZ) maxZ = vals[i + 2];
      }
      if (maxZ - minZ > 0.25 || maxX - minX > 0.25) {
        for (let i = 0; i < vals.length; i += 3) {
          vals[i] = 0;
          vals[i + 2] = 0;
        }
      }
    }
  }
}

async function loadPbrTexturesForMesh(
  texSet: BeastPbrTextureSet
): Promise<{
  material: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
} | null> {
  const loader = new THREE.TextureLoader();
  const safeLoad = async (
    url: string | undefined,
    isColor: boolean
  ): Promise<THREE.Texture | null> => {
    if (!url) return null;
    try {
      const tex = await loader.loadAsync(encodeAssetUrl(url));
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.flipY = true; // Matches FBX / standard UV bottom-left origin!
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return tex;
    } catch {
      return null;
    }
  };

  const [map, normalMap, roughnessMap, metalnessMap] = await Promise.all([
    safeLoad(texSet.map, true),
    safeLoad(texSet.normalMap, false),
    safeLoad(texSet.roughnessMap, false),
    safeLoad(texSet.metalnessMap, false),
  ]);

  const textures = [map, normalMap, roughnessMap, metalnessMap].filter(
    (t): t is THREE.Texture => t !== null
  );
  if (!map) {
    for (let i = 0; i < textures.length; i++) textures[i].dispose();
    return null;
  }

  const material = new THREE.MeshStandardMaterial({
    name: "pbr_attached_character",
    map,
    normalMap: normalMap ?? undefined,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: roughnessMap ?? undefined,
    roughness: roughnessMap ? 1.0 : 0.78,
    metalnessMap: metalnessMap ?? undefined,
    metalness: metalnessMap ? 0.85 : 0.0,
    envMapIntensity: 0.2,
  });

  return { material, textures };
}

function applyAttachedPbrMaterial(
  root: THREE.Object3D,
  pbrMat: THREE.MeshStandardMaterial
): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const oldMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < oldMats.length; i++) {
      oldMats[i]?.dispose();
    }
    obj.material = pbrMat;
  });
}

/**
 * Evaluates a true world-space Box3 for an Object3D containing animated `SkinnedMesh`es.
 * Unlike `THREE.Box3.setFromObject()` (which caches `SkinnedMesh.boundingBox` from bind pose
 * and ignores subsequent animation frames!), this updates every skeleton and samples real
 * skinned vertices via `SkinnedMesh.getVertexPosition()` with outlier filtering!
 */
export function computeSkinnedObjectBox3(
  root: THREE.Object3D,
  vertexStep = 4
): { box: THREE.Box3; robustMinY: number } {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const sampledYs: number[] = [];

  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh) {
      obj.skeleton.update();
      const posAttr = obj.geometry.getAttribute("position");
      if (!posAttr) return;
      const step = Math.max(1, vertexStep, Math.floor(posAttr.count / 15000));
      for (let i = 0; i < posAttr.count; i += step) {
        obj.getVertexPosition(i, v).applyMatrix4(obj.matrixWorld);
        box.expandByPoint(v);
        sampledYs.push(v.y);
      }
    } else if (obj instanceof THREE.Mesh) {
      const posAttr = obj.geometry.getAttribute("position");
      if (!posAttr) return;
      const step = Math.max(1, vertexStep, Math.floor(posAttr.count / 15000));
      for (let i = 0; i < posAttr.count; i += step) {
        v.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
        box.expandByPoint(v);
        sampledYs.push(v.y);
      }
    }
  });

  if (sampledYs.length === 0) {
    return { box, robustMinY: 0 };
  }
  // Filter rare outlier scan vertices (0.2% bottom percentile when mesh has >= 500 sampled verts)
  if (sampledYs.length >= 500) {
    sampledYs.sort((a, b) => a - b);
    const pctIdx = Math.min(
      sampledYs.length - 1,
      Math.floor(sampledYs.length * 0.002)
    );
    return { box, robustMinY: sampledYs[pctIdx] };
  }
  return { box, robustMinY: box.min.y };
}

function measureFootBoneMinY(root: THREE.Object3D): number | null {
  let minY = Infinity;
  const wp = new THREE.Vector3();
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Bone &&
      /(left|right)?(foot|toe)/i.test(obj.name)
    ) {
      obj.getWorldPosition(wp);
      if (wp.y < minY) minY = wp.y;
    }
  });
  return Number.isFinite(minY) ? minY : null;
}

function normalizeBeastTemplate(
  rawScene: THREE.Object3D,
  clips: THREE.AnimationClip[],
  cfg: BeastSlotAssetConfig
): {
  wrapper: THREE.Group;
  rawSize: THREE.Vector3;
  size: THREE.Vector3;
  triangles: number;
  grounding: GroundingDiagnostics;
} {
  stripStageFloorPlanes(rawScene);
  sanitizeWolfMaterials(rawScene);

  const wrapper = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.add(rawScene);
  pivot.rotation.y = cfg.yawOffsetRad;
  wrapper.add(pivot);

  // 1. Measure Bind-Pose Box3 for scale baseline & diagnostics (never used for Mixamo foot grounding!)
  wrapper.updateMatrixWorld(true);
  const bindBox = new THREE.Box3().setFromObject(wrapper);
  const bindMinY = bindBox.min.y;
  const rawSize = new THREE.Vector3();
  bindBox.getSize(rawSize);

  // Uniform scale fitting both targetLength (Z) and targetHeight (Y) cleanly
  const scaleZ = rawSize.z > 0.001 ? cfg.targetLength / rawSize.z : 1;
  const scaleY = rawSize.y > 0.001 ? cfg.targetHeight / rawSize.y : 1;
  const appliedScale =
    Number.isFinite(Math.min(scaleZ, scaleY)) && Math.min(scaleZ, scaleY) > 0
      ? Math.min(scaleZ, scaleY)
      : 1;
  pivot.scale.setScalar(appliedScale);
  wrapper.updateMatrixWorld(true);

  // 2. Sample 24 evenly spaced frames across 0..clip.duration AFTER applying scale & skeleton.update()
  //    Uses TRUE skinned vertex evaluation + foot/toe bone cross-check (immune to stale Box3 cache!)
  const SAMPLE_FRAMES = 24;
  let animSampleMinY = Infinity;
  let animSampleMaxY = -Infinity;
  let toeBoneMinY: number | null = null;
  const unionBox = new THREE.Box3();

  const primaryClip = clips[0] ?? null;
  let poseMixer: THREE.AnimationMixer | null = null;

  if (primaryClip && primaryClip.duration > 0.001) {
    poseMixer = new THREE.AnimationMixer(rawScene);
    const poseAction = poseMixer.clipAction(primaryClip);
    poseAction.play();

    for (let f = 0; f < SAMPLE_FRAMES; f++) {
      const t = (f / SAMPLE_FRAMES) * primaryClip.duration;
      poseMixer.setTime(t);
      const { box: frameBox, robustMinY } = computeSkinnedObjectBox3(wrapper, 6);
      unionBox.union(frameBox);

      if (robustMinY < animSampleMinY) animSampleMinY = robustMinY;
      if (robustMinY > animSampleMaxY) animSampleMaxY = robustMinY;

      const fBoneY = measureFootBoneMinY(wrapper);
      if (fBoneY !== null) {
        toeBoneMinY = toeBoneMinY === null ? fBoneY : Math.min(toeBoneMinY, fBoneY);
      }
    }
  } else {
    const { box: staticBox, robustMinY } = computeSkinnedObjectBox3(wrapper, 4);
    unionBox.copy(staticBox);
    animSampleMinY = robustMinY;
    animSampleMaxY = robustMinY;
    toeBoneMinY = measureFootBoneMinY(wrapper);
  }

  // Guard against extreme scan garbage vertices far below foot/toe bones on GROUND runners.
  // Skip this clamp for flying beasts (`hoverHeight > 0.05`) so downward wingbeat tips stay above the road!
  let contactMinY = Number.isFinite(animSampleMinY) ? animSampleMinY : 0;
  if (
    cfg.hoverHeight <= 0.05 &&
    toeBoneMinY !== null &&
    contactMinY < toeBoneMinY - 0.25
  ) {
    contactMinY = toeBoneMinY - 0.05;
  }

  const normCenter = new THREE.Vector3();
  const normSize = new THREE.Vector3();
  unionBox.getCenter(normCenter);
  unionBox.getSize(normSize);

  // Center horizontally & align lowest animated contact point strictly to target elevation!
  // For ground runners: hoverHeight = 0 -> lowest shoe/paw touches y = 0.000m (exact road top!)
  // For flying beasts (Phoenix): keep grand silhouette anchored cleanly above road!
  const targetGroundY = cfg.hoverHeight + (cfg.groundOffsetY ?? 0);
  pivot.position.x -= normCenter.x;
  pivot.position.z -= normCenter.z;
  pivot.position.y += targetGroundY - contactMinY;
  wrapper.updateMatrixWorld(true);

  // 3. Re-measure finalFootWorldY after grounding to confirm exact contact!
  let finalFootWorldY = targetGroundY;
  if (poseMixer && primaryClip) {
    let verifyMinY = Infinity;
    for (let f = 0; f < 8; f++) {
      poseMixer.setTime((f / 8) * primaryClip.duration);
      const { robustMinY } = computeSkinnedObjectBox3(wrapper, 8);
      if (robustMinY < verifyMinY) verifyMinY = robustMinY;
    }
    if (Number.isFinite(verifyMinY)) {
      finalFootWorldY = verifyMinY;
    }
    poseMixer.stopAllAction();
  }

  const triangles = countSceneTriangles(wrapper);
  // Skip real-time shadow-map vertex skinning on ultra-high-poly (>20k tris) Meshy/Mixamo FBX meshes
  // so WebGL never double-skins ~288k vertices/frame and stays locked at smooth FPS (contact disc handles ground shadow!).
  const enableRealtimeShadow = triangles <= 20000;

  wrapper.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = enableRealtimeShadow;
      obj.receiveShadow = false;
      if (obj instanceof THREE.SkinnedMesh) {
        obj.frustumCulled = false;
        // Clear any stale bind-pose cached boundingBox so future queries stay honest
        obj.boundingBox = null;
      }
    }
  });

  return {
    wrapper,
    rawSize,
    size: normSize,
    triangles,
    grounding: {
      bindMinY,
      animSampleMinY: Number.isFinite(animSampleMinY) ? animSampleMinY : 0,
      animSampleMaxY: Number.isFinite(animSampleMaxY) ? animSampleMaxY : 0,
      toeBoneMinY,
      appliedScale,
      wrapperPosY: pivot.position.y,
      roadSurfaceY: 0,
      finalFootWorldY,
    },
  };
}

async function fetchValidModelBuffer(
  url: string,
  timeoutMs: number
): Promise<{ format: "GLB" | "FBX"; buffer: ArrayBuffer } | null> {
  const safeUrl = encodeAssetUrl(url);
  if (!safeUrl) return null;
  const isFbx = safeUrl.toLowerCase().endsWith(".fbx");
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(safeUrl, {
      signal: controller.signal,
      cache: import.meta.env.DEV ? "no-cache" : "default",
    });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") ?? "").toLowerCase();
    // Guard against Vite/Vercel SPA fallback serving index.html with HTTP 200!
    if (ct.includes("text/html") || ct.includes("text/plain")) {
      return null;
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 24) return null;

    if (isFbx) {
      const hdr = new TextDecoder("ascii").decode(new Uint8Array(buf, 0, 18));
      if (!hdr.startsWith("Kaydara FBX Binary")) {
        return null;
      }
      return { format: "FBX", buffer: buf };
    }

    const magic = new Uint8Array(buf, 0, 4);
    // Strict binary glTF magic header: "glTF" (0x67, 0x6C, 0x54, 0x46)
    if (
      magic[0] !== 0x67 ||
      magic[1] !== 0x6c ||
      magic[2] !== 0x54 ||
      magic[3] !== 0x46
    ) {
      return null;
    }
    return { format: "GLB", buffer: upgradeLegacySpecGlossGlbInMemory(buf) };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function loadSingleBeastSlot(
  gltfLoader: GLTFLoader,
  fbxLoader: FBXLoader,
  slot: BeastModelSlot,
  cfg: BeastSlotAssetConfig,
  timeoutMs: number
): Promise<LoadedBeastTemplate | null> {
  const fetched = await fetchValidModelBuffer(cfg.url, timeoutMs);
  if (!fetched) return null;

  let rawScene: THREE.Object3D;
  let clips: THREE.AnimationClip[];

  if (fetched.format === "FBX") {
    try {
      const resourcePath = cfg.url.slice(0, cfg.url.lastIndexOf("/") + 1);
      const parsedFbx = fbxLoader.parse(fetched.buffer, resourcePath);
      rawScene = parsedFbx;
      clips = parsedFbx.animations ?? [];
      stripHorizontalRootMotion(clips);
    } catch {
      return null;
    }
  } else {
    const parsedGlb = await new Promise<{
      scene: THREE.Object3D;
      animations: THREE.AnimationClip[];
    } | null>((resolve) => {
      gltfLoader.parse(
        fetched.buffer,
        "",
        (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations }),
        () => resolve(null)
      );
    });
    if (!parsedGlb) return null;
    rawScene = parsedGlb.scene;
    clips = parsedGlb.animations;
  }

  // Attach explicit 4-map PBR textures (Albedo + Normal + Roughness + Metallic) when configured!
  const ownedTextures: THREE.Texture[] = [];
  if (cfg.pbrTextures) {
    const attached = await loadPbrTexturesForMesh(cfg.pbrTextures);
    if (attached) {
      applyAttachedPbrMaterial(rawScene, attached.material);
      ownedTextures.push(...attached.textures);
    }
  }

  const { wrapper, rawSize, size, triangles, grounding } =
    normalizeBeastTemplate(rawScene, clips, cfg);
  const clipMap = matchClipAliases(clips, cfg.clipAliases);

  if (import.meta.env.DEV) {
    const racerCount = RACER_ROSTER.length;
    console.info(
      `[BeastRush] Loaded ${fetched.format} "${slot}" (${cfg.url})\n` +
        `  • Clips (${clips.length}): [${clips
          .map((c) => `${c.name} (${c.duration.toFixed(2)}s)`)
          .join(", ")}]\n` +
        `  • Matched: { run: ${clipMap.run?.name ?? "-"}, walk: ${
          clipMap.walk?.name ?? "-"
        }, idle: ${clipMap.idle?.name ?? "-"}, creep: ${
          clipMap.creep?.name ?? "-"
        }, jump: ${clipMap.jump?.name ?? "(fallback run)"}, skill: ${
          clipMap.skill?.name ?? "(fallback run)"
        } }\n` +
        `  • PBR Textures Attached: ${ownedTextures.length}\n` +
        `  • Grounding (24f skinned): bindMinY=${grounding.bindMinY.toFixed(
          3
        )} | animSampleMinY=[${grounding.animSampleMinY.toFixed(
          3
        )}..${grounding.animSampleMaxY.toFixed(3)}] | toeBoneMinY=${
          grounding.toeBoneMinY !== null
            ? grounding.toeBoneMinY.toFixed(3)
            : "n/a"
        } | appliedScale=${grounding.appliedScale.toFixed(
          4
        )} | wrapperPosY=${grounding.wrapperPosY.toFixed(
          3
        )} | roadSurfaceY=${grounding.roadSurfaceY.toFixed(
          3
        )} | finalFootWorldY=${grounding.finalFootWorldY.toFixed(3)}\n` +
        `  • Raw Box3: ${rawSize.x.toFixed(2)}×${rawSize.y.toFixed(
          2
        )}×${rawSize.z.toFixed(2)}m -> Normalized: ${size.x.toFixed(
          2
        )}×${size.y.toFixed(2)}×${size.z.toFixed(2)}m (yawOffset=${cfg.yawOffsetRad.toFixed(
          3
        )} rad)\n` +
        `  • Triangles: ${triangles.toLocaleString()} / beast | est. ×${racerCount} = ${(
          triangles * racerCount
        ).toLocaleString()} tris`
    );
  }

  return {
    slot,
    config: cfg,
    scene: wrapper,
    clips,
    clipMap,
    ownedTextures,
    rawSize,
    normalizedSize: size,
    triangleCount: triangles,
    grounding,
  };
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        mats[i]?.dispose();
      }
    }
  });
}

function disposeLoadedTemplate(tpl: LoadedBeastTemplate): void {
  disposeObjectTree(tpl.scene);
  for (let i = 0; i < tpl.ownedTextures.length; i++) {
    tpl.ownedTextures[i].dispose();
  }
}

export async function loadExternalBeastPack(
  initialSlots: readonly BeastModelSlot[] = ["wolf", "phoenix"]
): Promise<LoadedBeastPack> {
  if (!BEAST_ASSET_CONFIG.enabled) {
    return {
      hasAnyExternal: false,
      templates: {},
      ensureSlotLoaded: async () => null,
      hasSlot: () => false,
      dispose: () => {},
    };
  }

  const gltfLoader = new GLTFLoader();
  const fbxLoader = new FBXLoader();
  const templates: Partial<Record<BeastModelSlot, LoadedBeastTemplate>> = {};
  const inFlight: Partial<
    Record<BeastModelSlot, Promise<LoadedBeastTemplate | null>>
  > = {};
  let disposed = false;

  const pack: LoadedBeastPack = {
    hasAnyExternal: false,
    templates,
    hasSlot: (slot) => Boolean(templates[slot]),
    ensureSlotLoaded: (slot) => {
      if (disposed) return Promise.resolve(null);
      const cached = templates[slot];
      if (cached) return Promise.resolve(cached);
      const existing = inFlight[slot];
      if (existing) return existing;

      const cfg = BEAST_ASSET_CONFIG.slots[slot];
      if (!cfg) return Promise.resolve(null);

      const promise = loadSingleBeastSlot(
        gltfLoader,
        fbxLoader,
        slot,
        cfg,
        BEAST_ASSET_CONFIG.loadTimeoutMs
      ).then((tpl) => {
        delete inFlight[slot];
        if (!tpl) return null;
        if (disposed) {
          disposeLoadedTemplate(tpl);
          return null;
        }
        templates[slot] = tpl;
        pack.hasAnyExternal = true;
        return tpl;
      });

      inFlight[slot] = promise;
      return promise;
    },
    dispose: () => {
      disposed = true;
      for (const tpl of Object.values(templates)) {
        if (tpl) {
          disposeLoadedTemplate(tpl);
        }
      }
      for (const k of Object.keys(templates) as BeastModelSlot[]) {
        delete templates[k];
      }
    },
  };

  // Preload ONLY lightweight core slots (wolf + phoenix) + active saved selection!
  // Additional FBX characters lazy-load on demand when clicked to keep initial payload ~5.7 MB.
  const uniqueInitial = Array.from(new Set(initialSlots));
  await Promise.all(uniqueInitial.map((slot) => pack.ensureSlotLoaded(slot)));

  return pack;
}

/**
 * Instantiates a beast visual controller:
 * - Uses `SkeletonUtils.clone()` when a rigged `.glb` template exists for `slot` (falling back to `primary`)
 * - Applies per-racer coat tint without losing skinning or fur alpha-cutout
 * - Differentiates Stage 1 (normal) / Stage 2 (1.26× + aura + ribbons) / Ultimate (HDR rim + speed trail)
 * - Falls back seamlessly to our sleek procedural muscular quadruped when no external `.glb` is active
 */
export function instantiateBeastController(
  pack: LoadedBeastPack | null,
  slot: BeastModelSlot,
  isPlayer: boolean,
  colorHex: number,
  accentHex: number,
  rimHex: number,
  sunDir: THREE.Vector3
): BeastVisualController {
  const tpl = pack?.templates[slot] ?? null;
  if (!tpl) {
    return createProceduralBeastRig(colorHex, accentHex, rimHex, sunDir);
  }

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  // Mandatory SkeletonUtils.clone() so SkinnedMesh skeletons stay 100% independent across all 6 racers!
  const clonedRig = cloneSkinned(tpl.scene);
  bodyGroup.add(clonedRig);

  // Clone materials per racer: preserve built-in emissive flame maps (Phoenix!) & clean natural coat (Wolf!)
  // Track EVERY cloned material (including eyes & non-standard mats) in `clonedMats` for 100% leak-free dispose!
  const clonedMats: THREE.Material[] = [];
  const bodyMats: Array<{
    mat: THREE.MeshStandardMaterial;
    hasEmissiveMap: boolean;
  }> = [];
  const tintColor = new THREE.Color(colorHex);
  const emissiveTint = new THREE.Color(rimHex);

  clonedRig.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const origList = Array.isArray(obj.material)
        ? obj.material
        : [obj.material];
      const nextList = origList.map((m) => {
        const c = m.clone();
        clonedMats.push(c);
        if (c instanceof THREE.MeshStandardMaterial) {
          const lower = c.name.toLowerCase();
          const isEye = lower.includes("eye");
          const hasEmissiveMap = c.emissiveMap !== null;

          if (!isPlayer && !isEye) {
            // Distinct fur/feather hue per rival while preserving original texture detail
            c.color.lerp(tintColor, hasEmissiveMap ? 0.24 : 0.36);
          }
          if (hasEmissiveMap) {
            // Preserve fiery emissive texture (Phoenix FengHuang feathers!) at crisp non-blown-out intensity
            c.emissive.setHex(0xffffff);
            c.emissiveIntensity = 0.55;
            bodyMats.push({ mat: c, hasEmissiveMap: true });
          } else if (!isEye) {
            c.emissive.copy(emissiveTint);
            c.emissiveIntensity = 0.0; // Clean natural wolf coat at Stage 1
            bodyMats.push({ mat: c, hasEmissiveMap: false });
          } else {
            c.emissiveIntensity = Math.min(0.45, c.emissiveIntensity);
          }
        }
        return c;
      });
      obj.material = Array.isArray(obj.material) ? nextList : nextList[0];
    }
  });

  // Soft elliptical contact shadow disc on ground
  const shadowGeo = new THREE.CircleGeometry(1.05, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: tpl.triangleCount > 20000 ? 0.38 : 0.28,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.scale.set(0.72, 1.0, 1.38);
  shadow.position.y = 0.03;
  root.add(shadow);

  // AnimationMixer bound to the independent cloned SkinnedMesh hierarchy
  const mixer = new THREE.AnimationMixer(clonedRig);
  const actions: Partial<Record<keyof BeastClipAliases, THREE.AnimationAction>> =
    {};
  const clipKeys: Array<keyof BeastClipAliases> = [
    "run",
    "walk",
    "idle",
    "creep",
    "jump",
    "skill",
  ];
  for (let i = 0; i < clipKeys.length; i++) {
    const k = clipKeys[i];
    const clip = tpl.clipMap[k];
    if (clip) {
      actions[k] = mixer.clipAction(clip);
    }
  }

  let activeAction: THREE.AnimationAction | null = null;
  let activeKey: string | null = null;

  const playClipForState = (state: BeastAnimState, speedMs: number) => {
    // Use walk clip cleanly at very slow coasting speeds, run cycle at racing speeds
    const resolvedKey =
      state === "IDLE"
        ? "IDLE"
        : state === "RUN" && speedMs < 11 && actions.walk
          ? "WALK"
          : state;
    if (resolvedKey === activeKey) return;
    activeKey = resolvedKey;

    const nextAction =
      resolvedKey === "IDLE"
        ? actions.idle ?? actions.walk ?? actions.run ?? null
        : resolvedKey === "WALK"
          ? actions.walk ?? actions.run ?? null
          : resolvedKey === "JUMP"
            ? actions.jump ?? actions.run ?? null
            : resolvedKey === "SKILL" || resolvedKey === "ULTIMATE"
              ? actions.skill ?? actions.run ?? null
              : actions.run ?? actions.walk ?? actions.idle ?? null;

    if (nextAction && nextAction !== activeAction) {
      nextAction.reset();
      nextAction.fadeIn(0.14);
      nextAction.play();
      if (activeAction) {
        activeAction.fadeOut(0.14);
      }
      activeAction = nextAction;
    }
  };

  const aura = createBeastAuraOverlay(accentHex);
  bodyGroup.add(aura.group);

  const hasSkeletalClips = tpl.clips.length > 0;

  return {
    root,
    bodyGroup,
    update: (
      dt,
      elapsed,
      animState,
      stridePhase,
      speedMs,
      evolutionStage,
      skillActive,
      ultActive,
      ultWindup,
      evolutionFlash
    ) => {
      if (hasSkeletalClips) {
        playClipForState(animState, speedMs);

        // Smoothly modulate animation playback speed directly from actual km/h!
        // Never slow-motion Mixamo run-only models down to 0.45x on Title or <1.0x in Stage 1!
        const hasDedicatedIdle = Boolean(actions.idle);
        const speedKmh = speedMs * 3.6;
        const speedScale = Math.max(1.1, Math.min(2.8, speedKmh / 74));
        const timeScale =
          animState === "IDLE"
            ? hasDedicatedIdle
              ? 0.95
              : 0.85 * tpl.config.runClipSpeedScale
            : (ultActive
                ? 2.55
                : skillActive
                  ? 1.95
                  : animState === "JUMP" && !actions.jump
                    ? 1.55
                    : speedScale) * tpl.config.runClipSpeedScale;

        if (activeAction) {
          activeAction.setEffectiveTimeScale(timeScale);
        }
        mixer.update(dt);

        // Fallback stretch/pitch motion when dedicated jump/skill clips are absent
        const fallbackPitch =
          animState === "JUMP" && !actions.jump
            ? -0.22
            : (animState === "SKILL" || animState === "ULTIMATE") &&
                !actions.skill
              ? 0.1
              : 0;
        const fallbackStretchZ =
          animState === "JUMP" && !actions.jump
            ? 1.07
            : ultActive
              ? 1.08
              : skillActive
                ? 1.04
                : 1.0;

        clonedRig.rotation.x +=
          (fallbackPitch - clonedRig.rotation.x) * Math.min(1, dt * 10);
        clonedRig.scale.z +=
          (fallbackStretchZ - clonedRig.scale.z) * Math.min(1, dt * 9);

        // Gentle wing-hover bob for flying beasts (e.g. Phoenix hoverHeight > 0)
        if (tpl.config.hoverHeight > 0.05) {
          const bobFreq = animState === "IDLE" ? 2.6 : ultActive ? 9.5 : 5.4;
          const bobAmp = animState === "IDLE" ? 0.14 : 0.1;
          clonedRig.position.y = Math.sin(elapsed * bobFreq) * bobAmp;
        }
      } else {
        // Lively procedural sprint/hop/dash motion for static unrigged models without skeletal clips!
        const targetPitch =
          animState === "IDLE"
            ? 0
            : animState === "JUMP"
              ? -0.24
              : ultActive
                ? 0.38
                : skillActive
                  ? 0.28
                  : 0.18;
        const targetHopY =
          animState === "IDLE"
            ? Math.sin(elapsed * 2.8) * 0.035
            : animState === "JUMP"
              ? 0.08
              : Math.abs(Math.sin(stridePhase)) * (ultActive ? 0.2 : 0.15);
        const targetRoll =
          animState === "RUN" || animState === "SKILL" || animState === "ULTIMATE"
            ? Math.sin(stridePhase) * (ultActive ? 0.06 : 0.095)
            : Math.sin(elapsed * 1.9) * 0.025;
        const targetTwistY =
          animState === "RUN" ? Math.cos(stridePhase) * 0.07 : 0;

        clonedRig.rotation.x +=
          (targetPitch - clonedRig.rotation.x) * Math.min(1, dt * 10);
        clonedRig.rotation.z +=
          (targetRoll - clonedRig.rotation.z) * Math.min(1, dt * 12);
        clonedRig.rotation.y +=
          (targetTwistY - clonedRig.rotation.y) * Math.min(1, dt * 12);
        clonedRig.position.y +=
          (targetHopY - clonedRig.position.y) * Math.min(1, dt * 16);
      }

      // Clean 3-tier visual distinction WITHOUT glowing pastel-white on normal Stage 1!
      // Preserves fiery emissive textures on Phoenix (0.55 -> 0.78 -> 1.15) while keeping Wolf matte at Stage 1 (0 -> 0.08 -> 0.36)!
      const plainEm = ultActive
        ? 0.36
        : ultWindup
          ? 0.44
          : evolutionFlash > 0
            ? Math.min(0.55, evolutionFlash * 0.35)
            : skillActive
              ? 0.18
              : evolutionStage === 2
                ? 0.08
                : 0.0;
      const mappedEm = ultActive
        ? 1.15
        : ultWindup
          ? 1.25
          : evolutionFlash > 0
            ? 1.1
            : skillActive
              ? 0.88
              : evolutionStage === 2
                ? 0.78
                : 0.55;

      for (let i = 0; i < bodyMats.length; i++) {
        const entry = bodyMats[i];
        entry.mat.emissiveIntensity = entry.hasEmissiveMap ? mappedEm : plainEm;
      }

      aura.update(
        elapsed,
        evolutionStage,
        skillActive,
        ultActive,
        ultWindup,
        evolutionFlash
      );
    },
    dispose: () => {
      mixer.stopAllAction();
      aura.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      for (let i = 0; i < clonedMats.length; i++) {
        clonedMats[i].dispose();
      }
    },
  };
}
