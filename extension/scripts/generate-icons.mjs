// Zero-dependency PNG icon generator for PerpAudit (16x16, 48x48, 128x128).
// Uses 4x supersampling for crisp anti-aliased edges.
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, '..', 'public');
mkdirSync(PUBLIC_DIR, { recursive: true });

// Precompute CRC32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, cx, cy, bx, by, r) {
  const qx = Math.abs(px - cx) - bx + r;
  const qy = Math.abs(py - cy) - by + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function blend(dst, r, g, b, a) {
  const sa = Math.max(0, Math.min(1, a));
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) {
    dst[0] = dst[1] = dst[2] = dst[3] = 0;
    return;
  }
  dst[0] = (r * sa + dst[0] * da * (1 - sa)) / outA;
  dst[1] = (g * sa + dst[1] * da * (1 - sa)) / outA;
  dst[2] = (b * sa + dst[2] * da * (1 - sa)) / outA;
  dst[3] = outA;
}

// Equity audit line waypoints in normalized [0..1] space
const LINE_POINTS = [
  [0.19, 0.67],
  [0.34, 0.56],
  [0.46, 0.63],
  [0.62, 0.38],
  [0.72, 0.44],
  [0.82, 0.27],
];

function sampleColor(nx, ny, size) {
  const out = [0, 0, 0, 0];

  // Outer rounded square background (slate-950 -> slate-900 gradient)
  const boxDist = sdRoundedBox(nx, ny, 0.5, 0.5, 0.465, 0.465, 0.22);
  const aa = 1 / (size * 4);
  const bgAlpha = Math.max(0, Math.min(1, 0.5 - boxDist / aa));
  if (bgAlpha <= 0) return out;

  const grad = ny * 0.8 + nx * 0.2;
  const bgR = 11 + (18 - 11) * grad;
  const bgG = 19 + (32 - 19) * grad;
  const bgB = 34 + (54 - 34) * grad;
  blend(out, bgR, bgG, bgB, bgAlpha);

  // Subtle emerald radial glow from top-right
  const glowDist = Math.hypot(nx - 0.78, ny - 0.24);
  const glow = Math.max(0, 1 - glowDist / 0.72);
  blend(out, 16, 185, 129, glow * glow * 0.26 * bgAlpha);

  // Inner subtle grid lines (only visible clearly on >= 32px)
  if (size >= 32) {
    const gridRows = [0.32, 0.5, 0.68];
    for (const gy of gridRows) {
      if (nx > 0.16 && nx < 0.84 && Math.abs(ny - gy) < 0.009) {
        blend(out, 148, 163, 184, 0.14 * bgAlpha);
      }
    }
  }

  // Subtle border stroke
  const borderWidth = size <= 16 ? 0.055 : 0.032;
  if (boxDist > -borderWidth && boxDist <= 0.002) {
    const borderAlpha = Math.max(0, Math.min(1, (boxDist + borderWidth) / (aa * 1.5)));
    const bR = 16 + (52 - 16) * (1 - ny);
    const bG = 185 + (211 - 185) * (1 - ny);
    const bB = 129 + (153 - 129) * (1 - ny);
    blend(out, bR, bG, bB, borderAlpha * 0.65 * bgAlpha);
  }

  // Subtle shaded bars representing drawdown/histogram underneath
  const bars = [
    { x: 0.24, w: 0.075, top: 0.73, bot: 0.82 },
    { x: 0.37, w: 0.075, top: 0.69, bot: 0.82 },
    { x: 0.50, w: 0.075, top: 0.64, bot: 0.82 },
    { x: 0.63, w: 0.075, top: 0.55, bot: 0.82 },
    { x: 0.76, w: 0.075, top: 0.46, bot: 0.82 },
  ];
  for (const bar of bars) {
    const dBar = sdRoundedBox(
      nx,
      ny,
      bar.x,
      (bar.top + bar.bot) / 2,
      bar.w / 2,
      (bar.bot - bar.top) / 2,
      0.015,
    );
    const barAlpha = Math.max(0, Math.min(1, 0.5 - dBar / aa));
    if (barAlpha > 0) {
      blend(out, 16, 185, 129, barAlpha * 0.28 * bgAlpha);
    }
  }

  // Main emerald equity curve polyline
  let minLineDist = 10;
  for (let i = 0; i < LINE_POINTS.length - 1; i++) {
    const [x1, y1] = LINE_POINTS[i];
    const [x2, y2] = LINE_POINTS[i + 1];
    minLineDist = Math.min(minLineDist, distToSegment(nx, ny, x1, y1, x2, y2));
  }
  const strokeRadius = size <= 16 ? 0.055 : size <= 48 ? 0.042 : 0.036;
  const lineGlow = Math.max(0, 1 - minLineDist / (strokeRadius * 3.2));
  blend(out, 16, 185, 129, lineGlow * lineGlow * 0.35 * bgAlpha);

  const lineAlpha = Math.max(0, Math.min(1, (strokeRadius - minLineDist) / aa));
  if (lineAlpha > 0) {
    // Shift from emerald-400 to bright mint at peak
    const mix = Math.max(0, Math.min(1, (nx - 0.2) / 0.65));
    blend(
      out,
      16 + (110 - 16) * mix,
      185 + (231 - 185) * mix,
      129 + (183 - 129) * mix,
      lineAlpha * bgAlpha,
    );
  }

  // Peak highlight dot
  const last = LINE_POINTS[LINE_POINTS.length - 1];
  const dotDist = Math.hypot(nx - last[0], ny - last[1]);
  const dotRadius = size <= 16 ? 0.075 : 0.058;
  const dotAlpha = Math.max(0, Math.min(1, (dotRadius - dotDist) / aa));
  if (dotAlpha > 0) {
    blend(out, 236, 253, 245, dotAlpha * bgAlpha);
  }

  return out;
}

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 4;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const nx = (x + (sx + 0.5) / ss) / size;
          const ny = (y + (sy + 0.5) / ss) / size;
          const c = sampleColor(nx, ny, size);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const samples = ss * ss;
      const outA = a / samples;
      const idx = (y * size + x) * 4;
      if (outA > 0) {
        rgba[idx] = Math.min(255, Math.round(r / a));
        rgba[idx + 1] = Math.min(255, Math.round(g / a));
        rgba[idx + 2] = Math.min(255, Math.round(b / a));
        rgba[idx + 3] = Math.min(255, Math.round(outA * 255));
      }
    }
  }
  const png = encodePng(size, size, rgba);
  const filePath = join(PUBLIC_DIR, `icon${size}.png`);
  writeFileSync(filePath, png);
  console.log(`Generated ${filePath} (${png.length} bytes)`);
}

for (const size of [16, 48, 128]) {
  renderIcon(size);
}
