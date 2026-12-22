import type { EngineTerrain, EngineWind } from "../types/api";

export const GRID_N = 64;
export const CELL_PX = 10;
export const CANVAS_PX = GRID_N * CELL_PX;

// Land cover RGB palette tuned to the light editorial aesthetic (forest, olive grass, shrub, rock)
const COVER_RGB: ReadonlyArray<readonly [number, number, number]> = [
  [54, 96, 68],   // forest
  [142, 146, 88], // grass
  [128, 110, 74], // shrub
  [142, 145, 142], // rock
];

export function decodeBase64Bytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface DecodedTerrain {
  cover: Uint8Array;
  elev: Uint8Array;
  fuel: Uint8Array;
  moist: Uint8Array;
  burnable: Uint8Array;
}

export function decodeTerrain(t: EngineTerrain): DecodedTerrain {
  return {
    cover: decodeBase64Bytes(t.cover_b64),
    elev: decodeBase64Bytes(t.elev_b64),
    fuel: decodeBase64Bytes(t.fuel_b64),
    moist: decodeBase64Bytes(t.moist_b64),
    burnable: decodeBase64Bytes(t.burnable_b64),
  };
}

export const COVER_NAMES = ["Forest", "Grass", "Shrub", "Rock"] as const;

export function fillCell(
  ctx: CanvasRenderingContext2D,
  cellIndex: number,
  color: string,
): void {
  const row = Math.floor(cellIndex / GRID_N);
  const col = cellIndex % GRID_N;
  ctx.fillStyle = color;
  // row increases northwards -> row 63 draws at top of canvas
  ctx.fillRect(col * CELL_PX, (GRID_N - 1 - row) * CELL_PX, CELL_PX, CELL_PX);
}

export function drawTerrainBase(
  ctx: CanvasRenderingContext2D,
  terrain: DecodedTerrain,
): void {
  ctx.clearRect(0, 0, CANVAS_PX, CANVAS_PX);
  for (let i = 0; i < GRID_N * GRID_N; i++) {
    const shade = 0.62 + 0.56 * (terrain.elev[i] / 255);
    const rgb = COVER_RGB[terrain.cover[i]] ?? COVER_RGB[3];
    const r = Math.min(255, Math.round(rgb[0] * shade));
    const g = Math.min(255, Math.round(rgb[1] * shade));
    const b = Math.min(255, Math.round(rgb[2] * shade));
    fillCell(ctx, i, `rgb(${r},${g},${b})`);
  }
}

export function drawProbHeatmap(
  ctx: CanvasRenderingContext2D,
  probs: Uint8Array,
): void {
  for (let i = 0; i < probs.length; i++) {
    const v = probs[i] / 255;
    if (v <= 0.03) continue;
    // Warm editorial amber -> terracotta -> deep ember
    const r = Math.round(235 - 55 * v);
    const g = Math.round(198 - 148 * v);
    const b = Math.round(78 - 50 * v);
    const a = 0.24 + 0.72 * v;
    fillCell(ctx, i, `rgba(${r},${g},${b},${a.toFixed(3)})`);
  }
}

export function drawWindCompass(
  ctx: CanvasRenderingContext2D,
  wind: EngineWind,
): void {
  const angle = Math.atan2(-wind.v_ms, wind.u_ms);
  const cx = 588;
  const cy = 48;

  ctx.save();
  ctx.fillStyle = "rgba(27, 46, 38, 0.84)";
  ctx.strokeStyle = "rgba(244, 241, 234, 0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(538, 10, 94, 88, 6);
  ctx.fill();
  ctx.stroke();

  ctx.translate(cx, cy - 4);
  ctx.rotate(angle);
  ctx.strokeStyle = "#faf8f3";
  ctx.fillStyle = "#d1a752";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-24, 0);
  ctx.lineTo(15, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.lineTo(11, -7);
  ctx.lineTo(11, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "#faf8f3";
  ctx.font = "600 11px 'Cascadia Mono', Consolas, monospace";
  ctx.textAlign = "center";
  ctx.fillText(`${wind.speed_ms.toFixed(1)} m/s wind`, 585, 86);
  ctx.restore();
}

export function drawTruthOutline(
  ctx: CanvasRenderingContext2D,
  truthBytes: Uint8Array,
  burningOnly: boolean,
): void {
  ctx.save();
  ctx.strokeStyle = "#faf8f3";
  ctx.lineWidth = 1.4;
  for (let i = 0; i < truthBytes.length; i++) {
    const code = truthBytes[i];
    const match = burningOnly ? code === 2 : code > 0;
    if (!match) continue;
    const row = Math.floor(i / GRID_N);
    const col = i % GRID_N;
    ctx.strokeRect(col * CELL_PX + 1.5, (GRID_N - 1 - row) * CELL_PX + 1.5, CELL_PX - 3, CELL_PX - 3);
  }
  ctx.restore();
}

export function canvasPointToCell(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): { row: number; col: number; index: number } | null {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = ((clientX - rect.left) / rect.width) * CANVAS_PX;
  const y = ((clientY - rect.top) / rect.height) * CANVAS_PX;
  const col = Math.floor(x / CELL_PX);
  const canvasRow = Math.floor(y / CELL_PX);
  const row = GRID_N - 1 - canvasRow;
  if (row < 0 || row >= GRID_N || col < 0 || col >= GRID_N) return null;
  return { row, col, index: row * GRID_N + col };
}
