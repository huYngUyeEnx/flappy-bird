import * as THREE from "three";
import { PLAYABLE_BEASTS } from "../constants";
import type { PlayableBeastId } from "../types";
import {
  type LoadedBeastPack,
  computeSkinnedObjectBox3,
  instantiateBeastController,
} from "./beastLoader";

// ============================================================================
// Automatic Offscreen 3D Portrait Thumbnail Generator (Zero Extra WebGL Contexts!)
//  - Renders every playable beast in `PLAYABLE_BEASTS` (`.glb` or procedural fallback)
//    into a shared 256×256 WebGLRenderTarget with transparent background -> PNG DataURL.
//  - Scales seamlessly when adding 5, 10, or 30+ future `.glb` animals (no manual screenshots!).
//  - Immediately disposes temporary render target, lights, and cloned rigs (0 GPU leak!).
// ============================================================================

const THUMB_SIZE = 256;

// Precomputed linear -> sRGB 8-bit LUT so offscreen WebGLRenderTarget portraits look bright & vivid
const LINEAR_TO_SRGB_LUT = new Uint8Array(256);
for (let i = 0; i < 256; i++) {
  const lin = i / 255;
  const srgb =
    lin <= 0.0031308
      ? lin * 12.92
      : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
  LINEAR_TO_SRGB_LUT[i] = Math.max(0, Math.min(255, Math.round(srgb * 255)));
}

export function renderBeastThumbnails(
  renderer: THREE.WebGLRenderer,
  pack: LoadedBeastPack | null,
  sunDir: THREE.Vector3,
  onlySlots?: readonly PlayableBeastId[]
): Partial<Record<PlayableBeastId, string>> {
  const out: Partial<Record<PlayableBeastId, string>> = {};
  const specsToRender = PLAYABLE_BEASTS.filter((spec) => {
    if (onlySlots && !onlySlots.includes(spec.id)) return false;
    // Never render fake fallback wolf/procedural portraits for lazy FBX slots that aren't loaded yet!
    if (pack && !pack.hasSlot(spec.modelSlot)) return false;
    return true;
  });
  if (specsToRender.length === 0) return out;

  const canvas = document.createElement("canvas");
  canvas.width = THUMB_SIZE;
  canvas.height = THUMB_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return out;

  const rt = new THREE.WebGLRenderTarget(THUMB_SIZE, THUMB_SIZE, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
  });

  const miniScene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xbbe6ff, 0x3b4d63, 1.35);
  const keyLight = new THREE.DirectionalLight(0xfff6e5, 2.25);
  keyLight.position.set(3.5, 5.2, 4.8);
  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.15);
  rimLight.position.set(-4.2, 2.8, -3.5);
  miniScene.add(hemi, keyLight, rimLight);

  const miniCam = new THREE.PerspectiveCamera(34, 1, 0.08, 60);
  const pixels = new Uint8Array(THUMB_SIZE * THUMB_SIZE * 4);
  const imgData = ctx.createImageData(THUMB_SIZE, THUMB_SIZE);

  // Preserve main renderer state strictly
  const prevTarget = renderer.getRenderTarget();
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);
  const prevClearAlpha = renderer.getClearAlpha();
  const prevAutoClear = renderer.autoClear;
  const prevShadowEnabled = renderer.shadowMap.enabled;

  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();

  try {
    renderer.shadowMap.enabled = false;
    renderer.autoClear = true;
    renderer.setRenderTarget(rt);

    for (let i = 0; i < specsToRender.length; i++) {
      const spec = specsToRender[i];
      const ctrl = instantiateBeastController(
        pack,
        spec.modelSlot,
        true,
        spec.colorHex,
        spec.accentHex,
        spec.rimHex,
        sunDir
      );

      // Pose model cleanly (e.g. Phoenix wings open mid-beat, Wolf alert stance)
      ctrl.update(0.28, 0.28, "IDLE", 0.7, 0, 1, false, false, false, 0);
      miniScene.add(ctrl.root);
      ctrl.root.updateMatrixWorld(true);

      // Frame tightly around the TRUE animated skinned beast body (never stale bind-pose Box3!)
      const { box: skinnedBox } = computeSkinnedObjectBox3(ctrl.bodyGroup, 6);
      box.copy(skinnedBox);
      if (box.isEmpty()) {
        box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1.4, 1));
      }
      box.getCenter(center);
      box.getSize(size);

      const maxDim = Math.max(size.x, size.y, size.z, 1.2);
      const dist = maxDim * (spec.locomotion === "AIR" ? 1.52 : 1.38);
      // Classic heroic front-right 3/4 portrait framing (beast nose faces +Z)
      const azim = spec.locomotion === "AIR" ? 0.62 : 0.56;
      const elev = spec.locomotion === "AIR" ? 0.3 : 0.22;

      miniCam.position.set(
        center.x + Math.sin(azim) * Math.cos(elev) * dist,
        center.y + Math.sin(elev) * dist + size.y * 0.05,
        center.z + Math.cos(azim) * Math.cos(elev) * dist
      );
      miniCam.lookAt(center.x, center.y + size.y * 0.04, center.z);
      miniCam.updateProjectionMatrix();

      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      renderer.render(miniScene, miniCam);
      renderer.readRenderTargetPixels(
        rt,
        0,
        0,
        THUMB_SIZE,
        THUMB_SIZE,
        pixels
      );

      // Flip vertically & convert linear RGB -> sRGB preserving clean transparent alpha cutout
      const dst = imgData.data;
      for (let y = 0; y < THUMB_SIZE; y++) {
        const srcRow = (THUMB_SIZE - 1 - y) * THUMB_SIZE * 4;
        const dstRow = y * THUMB_SIZE * 4;
        for (let x = 0; x < THUMB_SIZE * 4; x += 4) {
          dst[dstRow + x] = LINEAR_TO_SRGB_LUT[pixels[srcRow + x]];
          dst[dstRow + x + 1] = LINEAR_TO_SRGB_LUT[pixels[srcRow + x + 1]];
          dst[dstRow + x + 2] = LINEAR_TO_SRGB_LUT[pixels[srcRow + x + 2]];
          dst[dstRow + x + 3] = pixels[srcRow + x + 3];
        }
      }
      ctx.putImageData(imgData, 0, 0);
      out[spec.id] = canvas.toDataURL("image/png");

      miniScene.remove(ctrl.root);
      ctrl.dispose();
    }
  } finally {
    // Restore exact main renderer state & release temporary GPU resources immediately
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.autoClear = prevAutoClear;
    renderer.shadowMap.enabled = prevShadowEnabled;
    rt.dispose();
  }

  return out;
}
