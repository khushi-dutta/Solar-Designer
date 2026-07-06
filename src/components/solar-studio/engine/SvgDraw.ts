// =============================================================================
// SvgDraw — tiny framework-free SVG drawing kit for fabrication sheets
//
// Works in millimetre user-units with a fixed viewBox so every dimension on the
// page is geometrically exact. It is the drawing-set analogue of `DxfWriter`
// (which emits DXF entities); here we emit SVG markup that prints crisply and
// exports to PDF through the browser print dialog.
//
// All strokes use `vector-effect:non-scaling-stroke` so line weight stays a
// clean ~1px no matter how the viewBox is scaled to fit the sheet. Text sizes
// are expressed in mm (they scale with the view) and default to a legible
// fraction of the view extent.
// =============================================================================

import type { ProfileConfig, StructuralProfileType, StructuralMaterial } from '../store/types';

export interface SectionOutline {
  /** Poly-lines (each an array of [x,y] mm points) forming the section. */
  paths: Array<{ points: Array<[number, number]>; closed: boolean }>;
  /** Circles (concentric tubes) as [cx, cy, r] mm. */
  circles: Array<[number, number, number]>;
  widthMm: number;
  heightMm: number;
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
}

export class SvgDraw {
  private els: string[] = [];
  private x: number;
  private y: number;
  private w: number;
  private h: number;
  private font: number;

  /** @param x/y/w/h  the mm window (viewBox), y grows downward like SVG. */
  constructor(x: number, y: number, w: number, h: number, fontMm?: number) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.font = fontMm ?? Math.max(w, h) / 45;
  }

  private stroke(cls: string): string {
    // Line weights are handled by class + non-scaling-stroke in the CSS.
    return `class="${cls}" vector-effect="non-scaling-stroke"`;
  }

  line(x1: number, y1: number, x2: number, y2: number, cls = 'thin'): this {
    this.els.push(`<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}" ${this.stroke(cls)}/>`);
    return this;
  }

  rect(x: number, y: number, w: number, h: number, cls = 'thin'): this {
    this.els.push(`<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" fill="none" ${this.stroke(cls)}/>`);
    return this;
  }

  poly(points: Array<[number, number]>, closed: boolean, cls = 'bold'): this {
    if (points.length === 0) return this;
    const d = points.map(p => `${r(p[0])},${r(p[1])}`).join(' ');
    const tag = closed ? 'polygon' : 'polyline';
    this.els.push(`<${tag} points="${d}" fill="none" ${this.stroke(cls)}/>`);
    return this;
  }

  circle(cx: number, cy: number, rad: number, cls = 'bold'): this {
    this.els.push(`<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(rad)}" fill="none" ${this.stroke(cls)}/>`);
    return this;
  }

  /** Filled hole marker (small dot + ring), used for bolt holes/slots. */
  hole(cx: number, cy: number, diaMm: number, slotLenMm = 0): this {
    const rad = Math.max(diaMm / 2, this.w / 400);
    if (slotLenMm > diaMm) {
      // Draw an obround slot centred at (cx,cy), long axis horizontal.
      const half = slotLenMm / 2 - rad;
      this.els.push(`<line x1="${r(cx - half)}" y1="${r(cy - rad)}" x2="${r(cx + half)}" y2="${r(cy - rad)}" ${this.stroke('thin')}/>`);
      this.els.push(`<line x1="${r(cx - half)}" y1="${r(cy + rad)}" x2="${r(cx + half)}" y2="${r(cy + rad)}" ${this.stroke('thin')}/>`);
      this.els.push(`<path d="M ${r(cx - half)} ${r(cy - rad)} A ${r(rad)} ${r(rad)} 0 0 0 ${r(cx - half)} ${r(cy + rad)}" fill="none" ${this.stroke('thin')}/>`);
      this.els.push(`<path d="M ${r(cx + half)} ${r(cy - rad)} A ${r(rad)} ${r(rad)} 0 0 1 ${r(cx + half)} ${r(cy + rad)}" fill="none" ${this.stroke('thin')}/>`);
    } else {
      this.els.push(`<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(rad)}" fill="none" ${this.stroke('thin')}/>`);
      this.els.push(`<line x1="${r(cx - rad * 1.6)}" y1="${r(cy)}" x2="${r(cx + rad * 1.6)}" y2="${r(cy)}" ${this.stroke('center')}/>`);
      this.els.push(`<line x1="${r(cx)}" y1="${r(cy - rad * 1.6)}" x2="${r(cx)}" y2="${r(cy + rad * 1.6)}" ${this.stroke('center')}/>`);
    }
    return this;
  }

  text(x: number, y: number, str: string, anchor: 'start' | 'middle' | 'end' = 'middle', sizeMm?: number, cls = 'lbl'): this {
    const fs = sizeMm ?? this.font;
    this.els.push(`<text x="${r(x)}" y="${r(y)}" font-size="${r(fs)}" text-anchor="${anchor}" class="${cls}">${esc(str)}</text>`);
    return this;
  }

  /** Horizontal dimension between x1..x2 drawn at height `y` with witness ticks. */
  dimH(x1: number, x2: number, y: number, label: string): this {
    const t = this.font * 0.5;
    this.line(x1, y, x2, y, 'dim');
    this.tick(x1, y); this.tick(x2, y);
    this.text((x1 + x2) / 2, y - t, label, 'middle', this.font * 0.9, 'dimtxt');
    return this;
  }

  /** Vertical dimension between y1..y2 drawn at abscissa `x` with witness ticks. */
  dimV(y1: number, y2: number, x: number, label: string): this {
    this.line(x, y1, x, y2, 'dim');
    this.tick(x, y1, true); this.tick(x, y2, true);
    this.els.push(`<text x="${r(x - this.font * 0.5)}" y="${r((y1 + y2) / 2)}" font-size="${r(this.font * 0.9)}" text-anchor="middle" class="dimtxt" transform="rotate(-90 ${r(x - this.font * 0.5)} ${r((y1 + y2) / 2)})">${esc(label)}</text>`);
    return this;
  }

  private tick(x: number, y: number, vertical = false): void {
    const s = this.font * 0.45;
    if (vertical) this.line(x - s, y, x + s, y, 'dim');
    else this.line(x, y - s, x, y + s, 'dim');
  }

  toSvg(preserveAspect = true): string {
    return `<svg viewBox="${r(this.x)} ${r(this.y)} ${r(this.w)} ${r(this.h)}" `
      + `preserveAspectRatio="${preserveAspect ? 'xMidYMid meet' : 'none'}" class="fab-svg">${this.els.join('')}</svg>`;
  }
}

function r(n: number): number {
  return Math.round(n * 100) / 100;
}

// ── Cross-section outlines (single-line fabrication representation) ───────────

/** Build a mm-accurate cross-section outline for a steel profile. */
export function sectionOutline(p: ProfileConfig): SectionOutline {
  const t = p.thicknessMm;
  const d = p.dimensionsMm;
  if (p.profile === 'c_channel') {
    const w = d.width || 41, h = d.height || 41;
    // C opening to the right.
    return outline([[
      [0, 0], [w, 0], [w, t], [t, t], [t, h - t], [w, h - t], [w, h], [0, h],
    ]], [], w, h, true);
  }
  if (p.profile === 'hat_channel') {
    const tw = d.topWidth || 40, h = d.height || 30, bl = d.bottomLip || 20;
    const full = tw + 2 * bl;
    // Top-hat / omega: flat top at y=0, lips out at y=h.
    return outline([[
      [0, h], [bl, h], [bl, 0], [bl + tw, 0], [bl + tw, h], [full, h],
    ]], [], full, h, false);
  }
  if (p.profile === 'shs') {
    const w = d.width || 100, h = d.height || 100;
    return outline([
      rectPts(0, 0, w, h),
      rectPts(t, t, w - 2 * t, h - 2 * t),
    ], [], w, h, true);
  }
  if (p.profile === 'chs') {
    const dia = d.diameter || 100;
    return { paths: [], circles: [[dia / 2, dia / 2, dia / 2], [dia / 2, dia / 2, dia / 2 - t]], widthMm: dia, heightMm: dia };
  }
  // l_angle
  const l1 = d.leg1 || 50, l2 = d.leg2 || 50;
  return outline([[
    [0, 0], [l1, 0], [l1, t], [t, t], [t, l2], [0, l2],
  ]], [], l1, l2, true);
}

/** Reconstruct a drawable ProfileConfig from an as-built structural member. */
export function profileFromMember(m: {
  profile?: StructuralProfileType; sectionW: number; sectionH: number; thicknessMm?: number; material: StructuralMaterial;
}): ProfileConfig {
  const wMm = Math.round(m.sectionW * 1000);
  const hMm = Math.round(m.sectionH * 1000);
  const t = m.thicknessMm ?? 2;
  const base = { thicknessMm: t, material: m.material, source: 'preset' as const };
  switch (m.profile) {
    case 'hat_channel': {
      const bl = 20;
      return { ...base, profile: 'hat_channel', dimensionsMm: { topWidth: Math.max(20, wMm - 2 * bl), height: hMm, bottomLip: bl } };
    }
    case 'c_channel': return { ...base, profile: 'c_channel', dimensionsMm: { width: wMm, height: hMm } };
    case 'chs': return { ...base, profile: 'chs', dimensionsMm: { diameter: wMm } };
    case 'l_angle': return { ...base, profile: 'l_angle', dimensionsMm: { leg1: wMm, leg2: hMm } };
    case 'shs':
    default: return { ...base, profile: 'shs', dimensionsMm: { width: wMm, height: hMm } };
  }
}

function outline(paths: Array<Array<[number, number]>>, circles: Array<[number, number, number]>, w: number, h: number, closed: boolean): SectionOutline {
  return { paths: paths.map(points => ({ points, closed })), circles, widthMm: w, heightMm: h };
}

function rectPts(x: number, y: number, w: number, h: number): Array<[number, number]> {
  return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
}
