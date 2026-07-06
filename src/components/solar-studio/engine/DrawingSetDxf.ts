// =============================================================================
// Multi-View Drawing Set (DXF)
//
// Composes a small engineering drawing set into one DXF model-space sheet:
//   • PLAN         — the site general arrangement (reused from LayoutDxfExport)
//   • ELEVATION    — a cross-section through a representative mounting bent
//                    (ground line, piles/posts, tilted panel, clearances,
//                    tilt angle)
//   • SECTION      — a mounting detail (rail, module, clamp, purlin, post cap)
//
// Each view sits in its own framed viewport with a title, tiled below the plan.
// =============================================================================

import { DxfWriter } from './DxfWriter';
import { registerPlanLayers, drawPlanInto, type LayoutDxfOptions } from './LayoutDxfExport';

const EXTRA_LAYERS = [
  { name: 'ELEVATION', color: 7 },
  { name: 'GROUND_LINE', color: 8 },
  { name: 'SECTION_DETAIL', color: 4 },
  { name: 'VIEW_FRAME', color: 8 },
  { name: 'VIEW_TITLE', color: 7 },
];

interface Pt { x: number; y: number; }

export interface DrawingSetInput extends LayoutDxfOptions {
  /** Representative mounting geometry for the elevation/section views. */
  tiltDeg: number;
  groundClearanceM: number;
  moduleLengthM: number;
  /** Front-to-back table depth along the slope (m). */
  tableDepthM: number;
  structureType: string;
  /** Optional pile embedment (m) to draw below the ground line. */
  embedmentM?: number;
}

/** Compose the full drawing set and return the DXF text. */
export function exportDrawingSetDxf(store: any, opts: DrawingSetInput): string {
  const dxf = new DxfWriter();
  registerPlanLayers(dxf);
  for (const l of EXTRA_LAYERS) dxf.addLayer(l.name, l.color);

  // Plan at the origin.
  drawPlanInto(dxf, store, opts, 0, 0);

  // Tile the elevation and section below the plan. Estimate the plan height so
  // the views don't overlap it.
  const planHeightM = estimatePlanHeightM(store, opts.pxPerMeter || 25);
  const elevTop = -(planHeightM + 14);
  drawElevationView(dxf, opts, 0, elevTop);
  drawSectionDetail(dxf, opts, 16, elevTop);

  return dxf.toDxf();
}

function estimatePlanHeightM(store: any, px: number): number {
  const all = (store.roofs || []).flatMap((r: any) => r.vertices || []);
  if (all.length === 0) return 20;
  const ys = all.map((p: Pt) => p.y);
  return (Math.max(...ys) - Math.min(...ys)) / px + 12; // +title block band
}

/**
 * Side elevation of a representative bent: ground line, front & back posts,
 * the tilted module plane, dimensioned clearance and tilt angle.
 */
function drawElevationView(dxf: DxfWriter, opts: DrawingSetInput, ox: number, oy: number) {
  const tilt = opts.tiltDeg * Math.PI / 180;
  const run = opts.tableDepthM * Math.cos(tilt);
  const rise = opts.tableDepthM * Math.sin(tilt);
  const clear = opts.groundClearanceM;
  const embed = opts.embedmentM ?? 1.2;
  const isRoof = opts.structureType === 'flush_roof' || opts.structureType === 'elevated_roof' || opts.structureType === 'ballasted_roof';

  // Ground line.
  dxf.line('GROUND_LINE', { x: ox - 1, y: oy }, { x: ox + run + 2, y: oy });
  for (let i = 0; i <= Math.ceil(run + 2); i++) {
    dxf.line('GROUND_LINE', { x: ox - 1 + i, y: oy }, { x: ox - 1.3 + i, y: oy - 0.3 }); // hatching ticks
  }

  const frontBaseY = oy + clear;
  const backBaseY = oy + clear + rise;
  const front = { x: ox, y: frontBaseY };
  const back = { x: ox + run, y: backBaseY };

  // Posts (piles) — front and back, with embedment below ground for ground mounts.
  dxf.line('ELEVATION', { x: ox, y: isRoof ? oy : oy - embed }, front);
  dxf.line('ELEVATION', { x: ox + run, y: isRoof ? oy : oy - embed }, back);

  // Tilted module plane.
  dxf.line('ELEVATION', front, back);
  // Rafter/panel thickness ghost line.
  dxf.line('ELEVATION', { x: front.x, y: front.y + 0.12 }, { x: back.x, y: back.y + 0.12 });

  // Tilt angle marker + label.
  dxf.line('ELEVATION', front, { x: front.x + 1.2, y: front.y }); // horizontal ref
  dxf.text('VIEW_TITLE', { x: front.x + 1.3, y: front.y + 0.15 }, 0.3, `TILT ${opts.tiltDeg.toFixed(0)}°`, 'left');

  // Clearance dimension (ground to front of panel).
  dxf.dimension('SECTION_DETAIL', { x: ox - 0.8, y: oy }, { x: ox - 0.8, y: frontBaseY }, 0, 0.3);

  // Frame + title.
  frameView(dxf, ox - 2, oy - embed - 1, run + 5, (backBaseY - oy) + embed + 2.5, 'ELEVATION A-A  (bent cross-section)');
}

/**
 * Mounting section detail: purlin/rail, module edge, clamp, post cap — a
 * zoomed connection detail (~1:5 relative scale, drawn larger than the
 * elevation for legibility).
 */
function drawSectionDetail(dxf: DxfWriter, opts: DrawingSetInput, ox: number, oy: number) {
  const S = 3; // detail zoom factor
  const railW = 0.08 * S, railH = 0.05 * S;
  const modT = 0.04 * S;
  const baseY = oy + 2;

  // Post top / rafter (vertical member) up to the rail.
  dxf.line('SECTION_DETAIL', { x: ox + 0.5, y: oy }, { x: ox + 0.5, y: baseY });
  dxf.line('SECTION_DETAIL', { x: ox + 0.5 + railW, y: oy }, { x: ox + 0.5 + railW, y: baseY });

  // Rail (hat/channel) box.
  const rx = ox + 0.5 - railW * 0.3;
  dxf.polyline('SECTION_DETAIL', [
    { x: rx, y: baseY }, { x: rx + railW * 1.6, y: baseY },
    { x: rx + railW * 1.6, y: baseY + railH }, { x: rx, y: baseY + railH },
  ], true);

  // Module laminate sitting on the rail.
  const my = baseY + railH;
  dxf.polyline('SECTION_DETAIL', [
    { x: ox - 0.5, y: my }, { x: ox + 2.2, y: my },
    { x: ox + 2.2, y: my + modT }, { x: ox - 0.5, y: my + modT },
  ], true);

  // Mid clamp (small block clamping the module to the rail).
  const cx = ox + 0.5 + railW * 0.3;
  dxf.polyline('SECTION_DETAIL', [
    { x: cx, y: my }, { x: cx + 0.15 * S, y: my },
    { x: cx + 0.15 * S, y: my + modT + 0.06 * S }, { x: cx, y: my + modT + 0.06 * S },
  ], true);

  // Callout labels.
  dxf.text('VIEW_TITLE', { x: ox + 2.35, y: my + modT }, 0.28, 'PV MODULE', 'left');
  dxf.text('VIEW_TITLE', { x: rx + railW * 1.7, y: baseY }, 0.28, 'RAIL', 'left');
  dxf.text('VIEW_TITLE', { x: cx + 0.16 * S, y: my + modT + 0.06 * S }, 0.28, 'MID CLAMP', 'left');
  dxf.text('VIEW_TITLE', { x: ox + 0.5, y: oy - 0.3 }, 0.28, 'POST / RAFTER', 'left');

  frameView(dxf, ox - 1, oy - 1, 5.5, (my + modT + 0.06 * S) - oy + 2, 'SECTION DETAIL  (module fixing)');
}

function frameView(dxf: DxfWriter, x: number, y: number, w: number, h: number, title: string) {
  dxf.polyline('VIEW_FRAME', [
    { x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h },
  ], true);
  // Title strip.
  dxf.line('VIEW_FRAME', { x, y: y + h - 0.7 }, { x: x + w, y: y + h - 0.7 });
  dxf.text('VIEW_TITLE', { x: x + 0.2, y: y + h - 0.55 }, 0.32, title, 'left');
}
