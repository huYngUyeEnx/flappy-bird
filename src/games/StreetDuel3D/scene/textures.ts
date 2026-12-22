import * as THREE from "three";

function createCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire 2D canvas context for texture generation.");
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a 1024x1024 warm-asphalt crossroads texture with crosswalk zebra stripes,
 * subtle weathered pavement grain, and a crisp arena chalk guide circle.
 */
export function createIntersectionRoadTexture(): THREE.CanvasTexture {
  const size = 1024;
  const { canvas, ctx } = createCanvas(size, size);
  const half = size / 2;

  // Base warm charcoal asphalt
  ctx.fillStyle = "#2e3036";
  ctx.fillRect(0, 0, size, size);

  // Subtle sun-warmed radial glow at intersection center
  const grad = ctx.createRadialGradient(half, half, 40, half, half, half);
  grad.addColorStop(0, "rgba(255, 212, 152, 0.08)");
  grad.addColorStop(0.55, "rgba(0, 0, 0, 0)");
  grad.addColorStop(1, "rgba(12, 13, 18, 0.28)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Deterministic asphalt aggregate grain
  let seed = 4242;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = rand() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.08)";
    ctx.fillStyle = shade;
    ctx.fillRect(x, y, 2, 2);
  }

  // Zebra crosswalk stripes on all 4 approaches (for 24m x 24m intersection plane)
  ctx.fillStyle = "rgba(241, 234, 218, 0.78)";
  const stripeCount = 7;
  const stripeLen = 78;
  const stripeThick = 24;
  const span = 340;
  const startOffset = half - span / 2;
  const step = span / (stripeCount - 1);

  for (let i = 0; i < stripeCount; i++) {
    const pos = startOffset + i * step - stripeThick / 2;
    // North & South crosswalks
    ctx.fillRect(pos, 72, stripeThick, stripeLen);
    ctx.fillRect(pos, size - 72 - stripeLen, stripeThick, stripeLen);
    // West & East crosswalks
    ctx.fillRect(72, pos, stripeLen, stripeThick);
    ctx.fillRect(size - 72 - stripeLen, pos, stripeLen, stripeThick);
  }

  // Stop lines framing the inner crossroads
  ctx.fillStyle = "rgba(241, 234, 218, 0.5)";
  ctx.fillRect(startOffset - 24, 168, span + 48, 8);
  ctx.fillRect(startOffset - 24, size - 176, span + 48, 8);
  ctx.fillRect(168, startOffset - 24, 8, span + 48);
  ctx.fillRect(size - 176, startOffset - 24, 8, span + 48);

  // Subtle street fight boundary circle matching ARENA_RADIUS = 5.5m on a 22m plane
  const arenaPx = (5.5 / 22) * size;
  ctx.save();
  ctx.strokeStyle = "rgba(244, 198, 118, 0.34)";
  ctx.lineWidth = 5;
  ctx.setLineDash([22, 14]);
  ctx.beginPath();
  ctx.arc(half, half, arenaPx, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Subtle inner center mark
  ctx.strokeStyle = "rgba(244, 236, 220, 0.16)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(half, half, 42, 0, Math.PI * 2);
  ctx.stroke();

  return finalizeTexture(canvas);
}

/** Avenue extension asphalt with dashed amber center divider */
export function createAvenueRoadTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.fillStyle = "#2d2f35";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle wheel tracks
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(120, 0, 52, 512);
  ctx.fillRect(340, 0, 52, 512);

  // Double dashed golden road line
  ctx.fillStyle = "rgba(230, 178, 72, 0.72)";
  for (let y = 18; y < 512; y += 76) {
    ctx.fillRect(248, y, 6, 42);
    ctx.fillRect(258, y, 6, 42);
  }

  return finalizeTexture(canvas, 1, 3);
}

/** Classic warm Vietnamese sandstone/terracotta sidewalk paving tiles */
export function createSidewalkTileTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.fillStyle = "#a69784";
  ctx.fillRect(0, 0, 512, 512);

  const cells = 8;
  const cellSize = 512 / cells;
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const alt = (r + c) % 2 === 0;
      ctx.fillStyle = alt ? "#b5a692" : "#ab9c88";
      ctx.fillRect(
        c * cellSize + 3,
        r * cellSize + 3,
        cellSize - 6,
        cellSize - 6
      );
      // Subtle diagonal inner tile score
      ctx.strokeStyle = "rgba(70, 58, 46, 0.14)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        c * cellSize + 10,
        r * cellSize + 10,
        cellSize - 20,
        cellSize - 20
      );
    }
  }

  return finalizeTexture(canvas, 3, 3);
}

/** Retro Vietnamese shophouse signboard texture */
export function createShopSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  textHex: string
): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 192);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 192);

  // Outer painted frame & retro inner double line
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 464, 144);

  // Main Vietnamese shop title
  ctx.fillStyle = textHex;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 44px 'Segoe UI', system-ui, sans-serif";
  ctx.fillText(title, 256, 82);

  // Subtitle
  ctx.fillStyle = borderHex;
  ctx.font = "700 22px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(subtitle, 256, 134);

  return finalizeTexture(canvas);
}

/** Striped cloth street awning texture */
export function createAwningStripeTexture(
  stripeA: string,
  stripeB: string
): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(256, 256);
  const stripeCount = 8;
  const w = 256 / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    ctx.fillStyle = i % 2 === 0 ? stripeA : stripeB;
    ctx.fillRect(i * w, 0, w, 256);
  }
  // Soft shading along bottom edge
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "rgba(255,255,255,0.12)");
  grad.addColorStop(1, "rgba(0,0,0,0.22)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  return finalizeTexture(canvas, 2, 1);
}

/** Plastered Vietnamese shophouse upper wall with louvered shutters & warm lit windows */
export function createFacadeTexture(
  wallHex: string,
  shutterHex: string
): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle horizontal floor molding
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(0, 248, 512, 12);
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fillRect(0, 244, 512, 4);

  // 2 floors x 3 windows
  const rows = [68, 306];
  const cols = [58, 206, 354];

  for (const wy of rows) {
    for (const wx of cols) {
      // Window frame shadow
      ctx.fillStyle = "rgba(28, 22, 18, 0.25)";
      ctx.fillRect(wx - 4, wy - 4, 108, 138);

      // Warm golden evening interior glow
      const glow = ctx.createLinearGradient(wx, wy, wx, wy + 130);
      glow.addColorStop(0, "#ffe4a8");
      glow.addColorStop(1, "#e89d4c");
      ctx.fillStyle = glow;
      ctx.fillRect(wx + 12, wy + 10, 76, 110);

      // Louvered wooden side shutters
      ctx.fillStyle = shutterHex;
      ctx.fillRect(wx, wy, 20, 130);
      ctx.fillRect(wx + 80, wy, 20, 130);

      // Window muntin crossbars
      ctx.fillStyle = "#3c3026";
      ctx.fillRect(wx + 48, wy + 8, 4, 114);
      ctx.fillRect(wx + 18, wy + 62, 64, 4);

      // Bottom sill
      ctx.fillStyle = "#e6dcc8";
      ctx.fillRect(wx - 8, wy + 126, 116, 10);
    }
  }

  return finalizeTexture(canvas);
}

/** Golden Hour sunset sky dome gradient texture */
export function createSkyDomeTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = createCanvas(64, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, "#1d2744");
  grad.addColorStop(0.26, "#46486e");
  grad.addColorStop(0.46, "#a6625c");
  grad.addColorStop(0.58, "#e69a5c");
  grad.addColorStop(0.68, "#f5c586");
  grad.addColorStop(1.0, "#5c4a3e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 512);
  return finalizeTexture(canvas);
}
