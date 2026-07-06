// =============================================================================
// FabricationDrawingSet — printable multi-sheet MMS fabrication drawing set
//
// Composes a manufacturer-style A3 drawing set (HTML + inline SVG, print → PDF)
// from a real `StructuralAssembly`, matching the structure of a Tata-Power-type
// MMS drawing package:
//   Sheet 1  General Arrangement  (plan + elevation, key dims, notes)
//   Sheet 2  Connection Details   (clamp / purlin-rafter / rafter-column / base)
//   Sheet 3  Module & Purlin Arrangement
//   Sheet 4  Bill of Material
//   Sheet 5… Part Fabrication     (one dimensioned sheet per fabricated member)
//
// Every sheet carries a full title block (DRG no, rev, sheet x of N, IS 2102
// tolerance note, IS 4759 galvanizing note, 3rd-angle projection, NTS). The
// generator is a pure function returning a self-contained HTML string so it is
// unit-testable and framework-free; render it through
// `openPrintableReport` (StructuralCalcReport.ts).
// =============================================================================

import type {
  StructuralAssembly,
  MountingConfig,
  ModuleSpec,
  DesignSubArray,
  MountingStructureType,
} from '../store/types';
import { SvgDraw, sectionOutline } from './SvgDraw';
import { deriveFabricationParts, type FabricationPart } from './fabricationParts';

export interface FabDrawingMeta {
  projectName?: string;
  location?: string;
  systemKwp?: number;
  engineer?: string;
  date?: string;
  revision?: string;
}

export const STRUCT_ABBR: Record<MountingStructureType, string> = {
  flush_roof: 'FR', elevated_roof: 'ER', ballasted_roof: 'BR',
  fixed_tilt_single: 'GM1', fixed_tilt_double: 'GM2', east_west: 'EW', sat_single_axis: 'SAT',
};

export const STRUCT_NAME: Record<MountingStructureType, string> = {
  flush_roof: 'FLUSH ROOF-MOUNT MMS',
  elevated_roof: 'ELEVATED (TILTED) ROOF-MOUNT MMS',
  ballasted_roof: 'BALLASTED FLAT-ROOF MMS',
  fixed_tilt_single: 'GROUND MOUNT — SINGLE ROW FIXED TILT MMS',
  fixed_tilt_double: 'GROUND MOUNT — DOUBLE ROW FIXED TILT MMS',
  east_west: 'EAST-WEST (BUTTERFLY) GROUND MMS',
  sat_single_axis: 'SINGLE-AXIS TRACKER MMS',
};

export const ROOF_TYPES: MountingStructureType[] = ['flush_roof', 'elevated_roof', 'ballasted_roof'];

/** One mounting sub-array's fully-resolved inputs for a drawing set. */
export interface FabDrawingSubject {
  assembly: StructuralAssembly;
  config: MountingConfig;
  moduleSpec: ModuleSpec;
  subArray: DesignSubArray;
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
}

/** Render just the <section class="sheet"> markup (+ sheet count) for one array. */
function renderSheets(subject: FabDrawingSubject, meta: FabDrawingMeta): { html: string; count: number } {
  const { assembly, config, moduleSpec, subArray } = subject;
  const date = meta.date || new Date().toISOString().slice(0, 10);
  const rev = meta.revision || '0';
  const systemKwp = meta.systemKwp ?? round((subArray.modules.length * moduleSpec.wattage) / 1000, 1);
  const drgNo = `SS-MMS-${STRUCT_ABBR[config.structureType]}-${Math.round(systemKwp)}KWP`;
  const parts = deriveFabricationParts(assembly, config, moduleSpec, subArray);

  const ctx: SheetCtx = { assembly, config, moduleSpec, subArray, meta, date, rev, systemKwp, drgNo };

  // Fixed sheets + one per fabrication part. Compute N up front for "x of N".
  const builders: Array<(sheetNo: number, count: number) => string> = [
    (n, c) => sheetGeneralArrangement(ctx, n, c),
    (n, c) => sheetConnectionDetails(ctx, n, c),
    (n, c) => sheetArrangement(ctx, n, c),
    (n, c) => sheetBOM(ctx, n, c),
    ...parts.map(p => (n: number, c: number) => sheetPart(ctx, p, n, c)),
  ];
  const count = builders.length;
  return { html: builders.map((b, i) => b(i + 1, count)).join('\n'), count };
}

function wrapDocument(title: string, headline: string, body: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"/>
<title>${esc(title)}</title>
<style>${CSS}</style></head><body>
<div class="noprint bar">
  <strong>${esc(headline)}</strong> ·
  <button onclick="window.print()">Print / Save PDF</button>
</div>
${body}
</body></html>`;
}

/** Build the complete fabrication drawing-set HTML for one mounting sub-array. */
export function buildFabricationDrawingSetHtml(
  assembly: StructuralAssembly,
  config: MountingConfig,
  moduleSpec: ModuleSpec,
  subArray: DesignSubArray,
  meta: FabDrawingMeta = {},
): string {
  const { html, count } = renderSheets({ assembly, config, moduleSpec, subArray }, meta);
  return wrapDocument(
    `${STRUCT_NAME[config.structureType]} — Fabrication Drawing Set`,
    `${STRUCT_NAME[config.structureType]} · ${count} sheets`,
    html,
  );
}

/** Build one combined document covering every mounting sub-array in a project. */
export function buildFabricationDrawingSetHtmlForAll(subjects: FabDrawingSubject[], meta: FabDrawingMeta = {}): string {
  if (subjects.length === 0) return wrapDocument('Fabrication Drawing Set', 'No mounting sub-arrays', '<section class="sheet"><div class="callout">No mounting sub-arrays to draw.</div></section>');
  let total = 0;
  const blocks = subjects.map((s, i) => {
    const { html, count } = renderSheets(s, meta);
    total += count;
    const banner = `<section class="sheet divider"><div class="cover">
      <div class="cover-idx">ARRAY ${i + 1} / ${subjects.length}</div>
      <div class="cover-title">${esc(STRUCT_NAME[s.config.structureType])}</div>
      <div class="cover-sub">${count} sheets · tilt ${s.config.tilt}° · ${s.subArray.modules.length} modules</div>
    </div></section>`;
    return banner + html;
  });
  return wrapDocument(
    'Project Fabrication Drawing Set — All Arrays',
    `${subjects.length} arrays · ${total} sheets total`,
    blocks.join('\n'),
  );
}

interface SheetCtx {
  assembly: StructuralAssembly;
  config: MountingConfig;
  moduleSpec: ModuleSpec;
  subArray: DesignSubArray;
  meta: FabDrawingMeta;
  date: string;
  rev: string;
  systemKwp: number;
  drgNo: string;
}

// ── Title block (shared, Tata-style but studio-branded) ──────────────────────

function titleBlock(ctx: SheetCtx, sheetNo: number, count: number, sheetTitle: string): string {
  const notes = [
    '1. All dimensions in mm unless otherwise specified.',
    '2. Fabrication tolerance IS 2102 (Medium Class).',
    '3. No welding / cutting / drilling permitted post galvanization.',
    '4. Galvanize per IS 4759; remove burrs; round sharp edges.',
  ];
  return `<div class="tblock">
    <div class="tb-notes"><b>NOTES</b>${notes.map(n => `<div>${esc(n)}</div>`).join('')}</div>
    <div class="tb-tol">
      <div class="tb-tol-h">FABRICATION TOLERANCE · IS 2102 (MEDIUM)</div>
      <table><tr><td>OVER</td><td>0.5</td><td>6</td><td>30</td><td>120</td><td>315</td><td>1000</td></tr>
      <tr><td>UP TO</td><td>6</td><td>30</td><td>120</td><td>315</td><td>1000</td><td>2000</td></tr>
      <tr><td>±</td><td>0.1</td><td>0.2</td><td>0.3</td><td>0.5</td><td>0.8</td><td>1.2</td></tr></table>
      <div class="tb-proj">3rd ANGLE PROJECTION &nbsp;⊕◄ · ALL DIMS IN mm · SCALE: NTS</div>
    </div>
    <div class="tb-main">
      <div class="tb-title">${esc(STRUCT_NAME[ctx.config.structureType])}<span>${esc(sheetTitle)}</span></div>
      <div class="tb-grid">
        <div><label>PROJECT</label>${esc(ctx.meta.projectName || 'Solar Studio Project')}</div>
        <div><label>LOCATION</label>${esc(ctx.meta.location || '—')}</div>
        <div><label>SYSTEM</label>${esc(ctx.systemKwp)} kWp</div>
        <div><label>MODULE</label>${esc(ctx.moduleSpec.brand ? `${ctx.moduleSpec.brand} ${ctx.moduleSpec.model}` : ctx.moduleSpec.wattage + 'Wp')}</div>
        <div><label>DRG No.</label>${esc(ctx.drgNo)}</div>
        <div><label>REV.</label>${esc(ctx.rev)}</div>
        <div><label>DATE</label>${esc(ctx.date)}</div>
        <div><label>SHEET</label>${sheetNo} of ${count}</div>
      </div>
      <div class="tb-sign">DRAWN: ENGINE · CHK: ${esc(ctx.meta.engineer || '—')} · A3 · © Solar Studio (generated)</div>
    </div>
  </div>`;
}

function sheet(ctx: SheetCtx, sheetNo: number, count: number, title: string, body: string): string {
  return `<section class="sheet"><div class="sheet-body">${body}</div>${titleBlock(ctx, sheetNo, count, title)}</section>`;
}

function viewport(title: string, svg: string, extraClass = ''): string {
  return `<div class="vp ${extraClass}"><div class="vp-t">${esc(title)}</div>${svg}</div>`;
}

// ── Sheet 1: General Arrangement ─────────────────────────────────────────────

function sheetGeneralArrangement(ctx: SheetCtx, sheetNo: number, count: number): string {
  const plan = drawPlan(ctx);
  const elev = drawElevation(ctx);
  const rows = maxIndex(ctx.subArray.modules.map(m => m.row)) + 1;
  const cols = maxIndex(ctx.subArray.modules.map(m => m.col)) + 1;
  const body = `<div class="grid2">
    ${viewport('PLAN VIEW', plan)}
    ${viewport('ELEVATION A-A', elev)}
  </div>
  <div class="callout">
    <b>GENERAL ARRANGEMENT</b> — ${esc(STRUCT_NAME[ctx.config.structureType])}.
    Table ${cols} module(s) wide × ${rows} high · tilt ${ctx.config.tilt}° ·
    azimuth ${ctx.config.azimuth}° · ground clearance ${ctx.config.groundClearanceM} m ·
    leg spacing ${ctx.config.legSpacingM} m · foundation ${esc(labelize(ctx.config.foundationType))} ·
    material ${esc(labelize(ctx.config.material))}. Wind zone ${ctx.config.windZone}
    (Vb ${ctx.config.basicWindSpeedMs ?? '—'} m/s).
  </div>`;
  return sheet(ctx, sheetNo, count, 'GENERAL ARRANGEMENT', body);
}

function drawPlan(ctx: SheetCtx): string {
  const portrait = ctx.subArray.orientation !== 'landscape';
  const mw = portrait ? ctx.moduleSpec.widthMm : ctx.moduleSpec.lengthMm;
  const mh = portrait ? ctx.moduleSpec.lengthMm : ctx.moduleSpec.widthMm;
  const gap = 20;
  const cols = maxIndex(ctx.subArray.modules.map(m => m.col)) + 1;
  const rows = maxIndex(ctx.subArray.modules.map(m => m.row)) + 1;
  const totalW = cols * mw + (cols - 1) * gap;
  const totalH = rows * mh + (rows - 1) * gap;
  const pad = Math.max(totalW, totalH) * 0.16 + 200;
  const d = new SvgDraw(-pad, -pad * 0.7, totalW + pad * 2, totalH + pad * 1.6);
  const present = new Set(ctx.subArray.modules.map(m => `${m.row}:${m.col}`));
  const inactive = new Set(ctx.subArray.modules.filter(m => m.active === false).map(m => `${m.row}:${m.col}`));
  for (let rIdx = 0; rIdx < rows; rIdx++) {
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      if (!present.has(`${rIdx}:${cIdx}`)) continue;
      const x = cIdx * (mw + gap);
      const y = rIdx * (mh + gap);
      d.rect(x, y, mw, mh, 'bold');
      d.line(x, y, x + mw, y + mh, 'center');
      if (inactive.has(`${rIdx}:${cIdx}`)) d.line(x + mw, y, x, y + mh, 'center');
    }
  }
  d.dimH(0, totalW, totalH + pad * 0.5, `${totalW} (${cols}×${mw})`);
  d.dimV(0, totalH, -pad * 0.5, `${totalH}`);
  d.text(totalW / 2, -pad * 0.35, 'N ↑ (azimuth ' + ctx.config.azimuth + '°)', 'middle', pad * 0.11, 'note');
  return d.toSvg();
}

function drawElevation(ctx: SheetCtx): string {
  const tilt = ctx.config.tilt * Math.PI / 180;
  const depthM = ctx.config.tableHeightM || tableDepthM(ctx);
  const runMm = depthM * Math.cos(tilt) * 1000;
  const clearMm = ctx.config.groundClearanceM * 1000;
  const riseMm = depthM * Math.sin(tilt) * 1000;
  const isRoof = ROOF_TYPES.includes(ctx.config.structureType);
  const embedMm = isRoof ? 0 : Math.max(0.6, ctx.config.foundationDepthM || 1.2) * 1000;
  // Drawing y grows downward; ground line sits below the tilted table.
  const groundY = clearMm + riseMm + Math.max(clearMm, 400);
  const pad = Math.max(runMm, groundY) * 0.18 + 300;
  const d = new SvgDraw(-pad, -pad * 0.4, runMm + pad * 2.2, groundY + embedMm + pad * 0.9);

  // Ground line + hatch ticks.
  d.line(-pad * 0.6, groundY, runMm + pad * 0.9, groundY, 'bold');
  const ticks = 14;
  for (let i = 0; i <= ticks; i++) {
    const gx = -pad * 0.6 + ((runMm + pad * 1.5) * i) / ticks;
    d.line(gx, groundY, gx - pad * 0.12, groundY + pad * 0.12, 'thin');
  }

  const frontTopY = groundY - clearMm;
  const backTopY = groundY - clearMm - riseMm;
  // Posts / piles.
  d.line(0, frontTopY, 0, isRoof ? groundY : groundY + embedMm, 'bold');
  d.line(runMm, backTopY, runMm, isRoof ? groundY : groundY + embedMm, 'bold');
  // Tilted module plane (twin line = laminate thickness).
  d.line(0, frontTopY, runMm, backTopY, 'bold');
  d.line(0, frontTopY - 45, runMm, backTopY - 45, 'thin');
  // Tilt marker.
  d.line(0, frontTopY, Math.min(runMm, 900), frontTopY, 'center');
  d.text(Math.min(runMm, 900) + 60, frontTopY - 40, `TILT ${ctx.config.tilt}°`, 'start', pad * 0.11, 'note');
  // Clearance + span dims.
  d.dimV(frontTopY, groundY, -pad * 0.55, `GC ${Math.round(clearMm)}`);
  d.dimH(0, runMm, groundY + (isRoof ? pad * 0.35 : embedMm + pad * 0.35), `${Math.round(runMm)} (run)`);
  if (!isRoof) d.dimV(groundY, groundY + embedMm, runMm + pad * 0.5, `EMBED ${Math.round(embedMm)}`);
  return d.toSvg();
}

// ── Sheet 2: Connection Details ──────────────────────────────────────────────

function sheetConnectionDetails(ctx: SheetCtx, sheetNo: number, count: number): string {
  const groups = ctx.assembly.structuralReport?.connections?.boltGroups || [];
  const bp = ctx.assembly.structuralReport?.connections?.basePlate;
  const g = (c: string) => groups.find(x => x.connection === c);
  const rc = g('rafter_to_column');
  const pr = g('purlin_to_rafter');
  const base = g('base_plate');

  const details: string[] = [
    viewport('DETAIL A · MODULE TO RAIL CLAMP', drawClampDetail(), 'small'),
    viewport('DETAIL B · PURLIN TO RAFTER', drawBoltDetail(
      'Purlin', 'Rafter', pr ? `${pr.boltsPerConnection}× M${pr.diameterMm} Gr.${pr.grade}` : '2× M12 Gr.8.8'), 'small'),
    viewport('DETAIL C · RAFTER TO COLUMN', drawBoltDetail(
      'Rafter', 'Column', rc ? `${rc.boltsPerConnection}× M${rc.diameterMm} Gr.${rc.grade}` : '2× M12 Gr.8.8'), 'small'),
    viewport('DETAIL D · BASE PLATE / ANCHOR', drawBasePlateDetail(
      bp ? `${bp.widthMm}×${bp.lengthMm}×${bp.thicknessMm}` : '—',
      base ? `${base.boltsPerConnection}× M${base.diameterMm}` : (bp ? `${bp.anchorBolts}× M${bp.anchorDiameterMm}` : '4× M16')), 'small'),
  ];

  const schedule = groups.length ? `<table class="tbl"><thead><tr><th>Connection</th><th>Fasteners</th><th>Interaction</th><th>Status</th></tr></thead><tbody>${
    groups.map(b => `<tr><td>${esc(labelize(b.connection))}</td><td>${b.boltsPerConnection}× M${b.diameterMm} Gr.${esc(b.grade)}</td><td>${Math.round(b.interaction * 100)}%</td><td>${esc(b.status)}</td></tr>`).join('')
  }</tbody></table>` : '<div class="callout">Connection schedule not available for this design.</div>';

  const body = `<div class="grid2">${details.join('')}</div>
    <div class="callout"><b>CONNECTION SCHEDULE (IS 800)</b></div>${schedule}`;
  return sheet(ctx, sheetNo, count, 'CONNECTION DETAILS', body);
}

function drawClampDetail(): string {
  const d = new SvgDraw(-20, -20, 260, 200);
  // Rail (hat) box.
  d.rect(40, 120, 120, 35, 'bold');
  d.text(100, 175, 'RAIL', 'middle', 12, 'note');
  // Module laminate.
  d.rect(0, 95, 200, 20, 'bold');
  d.text(200, 90, 'PV MODULE', 'end', 12, 'note');
  // Mid clamp.
  d.rect(85, 80, 30, 40, 'thin');
  d.text(150, 70, 'MID CLAMP + M8 BOLT', 'start', 11, 'note');
  return d.toSvg();
}

function drawBoltDetail(top: string, bottom: string, spec: string): string {
  const d = new SvgDraw(-20, -20, 260, 200);
  d.rect(30, 30, 180, 30, 'bold');
  d.text(120, 24, top, 'middle', 12, 'note');
  d.rect(30, 90, 180, 40, 'bold');
  d.text(120, 152, bottom, 'middle', 12, 'note');
  d.hole(90, 75, 14, 0); d.hole(150, 75, 14, 0);
  d.text(120, 175, spec, 'middle', 12, 'note');
  return d.toSvg();
}

function drawBasePlateDetail(plate: string, anchors: string): string {
  const d = new SvgDraw(-20, -20, 260, 200);
  d.rect(50, 40, 140, 20, 'bold');           // plate
  d.rect(100, 60, 40, 90, 'bold');           // column stub
  d.text(120, 30, `PLATE ${plate}`, 'middle', 11, 'note');
  d.hole(70, 50, 18, 0); d.hole(170, 50, 18, 0);
  d.line(30, 150, 210, 150, 'bold');         // concrete top
  for (let i = 0; i <= 12; i++) d.line(30 + i * 15, 150, 24 + i * 15, 162, 'thin');
  d.text(120, 185, `ANCHORS ${anchors}`, 'middle', 12, 'note');
  return d.toSvg();
}

// ── Sheet 3: Module & Purlin Arrangement ─────────────────────────────────────

function sheetArrangement(ctx: SheetCtx, sheetNo: number, count: number): string {
  const portrait = ctx.subArray.orientation !== 'landscape';
  const mw = portrait ? ctx.moduleSpec.widthMm : ctx.moduleSpec.lengthMm;
  const mh = portrait ? ctx.moduleSpec.lengthMm : ctx.moduleSpec.widthMm;
  const cols = Math.min(6, maxIndex(ctx.subArray.modules.map(m => m.col)) + 1);
  const gap = 20;
  const totalW = cols * mw + (cols - 1) * gap;
  const nPurlins = ctx.config.structureType === 'flush_roof' ? 2 : 3;
  const pad = totalW * 0.14 + 200;
  const d = new SvgDraw(-pad, -pad * 0.7, totalW + pad * 2, mh + pad * 1.6);
  for (let c = 0; c < cols; c++) {
    const x = c * (mw + gap);
    d.rect(x, 0, mw, mh, 'bold');
    if (c > 0) d.dimH((c - 1) * (mw + gap), c * (mw + gap), -pad * 0.4, `${mw + gap}`);
  }
  // Purlin lines across the modules.
  for (let i = 0; i < nPurlins; i++) {
    const y = (mh * (i + 1)) / (nPurlins + 1);
    d.line(-pad * 0.3, y, totalW + pad * 0.3, y, 'center');
    d.text(totalW + pad * 0.35, y, `PURLIN ${i + 1}`, 'start', pad * 0.09, 'note');
  }
  d.dimV(0, mh, -pad * 0.55, `MODULE ${mh}`);
  d.text(totalW / 2, mh + pad * 0.7, `MODULE PITCH ${mw + gap} mm · 188.75 mm PURLIN OVERLAP AT SPLICES`, 'middle', pad * 0.1, 'note');

  const body = `${viewport('MODULE & PURLIN ARRANGEMENT', d.toSvg())}
    <div class="callout">Read this arrangement together with the part sheets. Maintain start/end gaps and
    purlin overlaps for correct module spacing. ${nPurlins} purlin line(s) per table.</div>`;
  return sheet(ctx, sheetNo, count, 'MODULE & PURLIN ARRANGEMENT', body);
}

// ── Sheet 4: Bill of Material ────────────────────────────────────────────────

function sheetBOM(ctx: SheetCtx, sheetNo: number, count: number): string {
  const bom = ctx.assembly.bom || [];
  const totalKg = round(bom.reduce((s, b) => s + (b.totalWeightKg || 0), 0), 1);
  const rows = bom.map((b, i) => `<tr>
      <td class="num">${i + 1}</td>
      <td>${esc(labelize(b.category))}</td>
      <td>${esc(b.description)}</td>
      <td class="num">${round(b.quantity, 2)}</td>
      <td>${esc(b.unit)}</td>
      <td class="num">${b.totalWeightKg != null ? round(b.totalWeightKg, 1) : '—'}</td>
      <td>${esc(b.notes || '')}</td>
    </tr>`).join('');
  const body = `<div class="callout"><b>BILL OF MATERIAL</b> — ${esc(STRUCT_NAME[ctx.config.structureType])} · ${bom.length} line items · total ≈ ${totalKg} kg</div>
    <table class="tbl bom"><thead><tr><th>#</th><th>Category</th><th>Description</th><th>Qty</th><th>Unit</th><th>Weight (kg)</th><th>Notes</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7">No BOM items.</td></tr>'}</tbody></table>`;
  return sheet(ctx, sheetNo, count, 'BILL OF MATERIAL', body);
}

// ── Sheet 5…: Part Fabrication ───────────────────────────────────────────────

function sheetPart(ctx: SheetCtx, part: FabricationPart, sheetNo: number, count: number): string {
  const body = `<div class="part-grid">
      ${viewport(`SECTION · ${esc(part.profileLabel)}`, drawSection(part), 'section')}
      ${viewport('ELEVATION / DEVELOPED LENGTH', drawPartElevation(part), 'partelev')}
    </div>
    <div class="part-meta">
      <div><label>PART No.</label>${part.partNo}. ${esc(part.name)}</div>
      <div><label>PROFILE</label>${esc(part.profileLabel)}</div>
      <div><label>LENGTH</label>${part.lengthMm} mm</div>
      <div><label>QTY / ARRAY</label>${part.qty}</div>
      <div><label>MATERIAL</label>${esc(part.material)}</div>
      <div><label>HOLES / SLOTS</label>${part.holes.length}</div>
    </div>
    <div class="callout small-notes">${part.notes.map(n => `<div>${esc(n)}</div>`).join('')}</div>`;
  return sheet(ctx, sheetNo, count, `PART ${part.partNo} · ${part.name.toUpperCase()}`, body);
}

function drawSection(part: FabricationPart): string {
  const o = sectionOutline(part.profile);
  const pad = Math.max(o.widthMm, o.heightMm) * 0.5 + 12;
  const d = new SvgDraw(-pad, -pad, o.widthMm + pad * 2, o.heightMm + pad * 2.4);
  for (const p of o.paths) d.poly(p.points, p.closed, 'bold');
  for (const c of o.circles) d.circle(c[0], c[1], c[2], 'bold');
  d.dimH(0, o.widthMm, o.heightMm + pad * 0.8, `${o.widthMm}`);
  d.dimV(0, o.heightMm, -pad * 0.6, `${o.heightMm}`);
  d.text(o.widthMm / 2, -pad * 0.4, `t = ${part.profile.thicknessMm} mm`, 'middle', pad * 0.28, 'note');
  return d.toSvg();
}

function drawPartElevation(part: FabricationPart): string {
  const L = part.lengthMm;
  const barH = Math.max(L / 22, 60);           // exaggerate section height for legibility
  const dimBand = Math.max(barH * 1.4, L / 14);
  const pad = L * 0.05 + 120;
  const d = new SvgDraw(-pad, -dimBand - 40, L + pad * 2, barH + dimBand * 2 + 80);
  const top = 0, bot = barH, mid = barH / 2;
  d.rect(0, top, L, barH, 'bold');
  d.line(0, mid, L, mid, 'center');            // centreline

  // Holes / slots along the centreline.
  for (const h of part.holes) {
    d.hole(h.atMm, mid, h.diaMm, h.kind === 'slot' ? h.slotLenMm : 0);
  }

  // Dimension chain above the bar (cumulative station positions).
  const stations = [0, ...part.holes.map(h => h.atMm), L].filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => a - b);
  const chainY = -dimBand * 0.55;
  for (let i = 1; i < stations.length; i++) {
    d.dimH(stations[i - 1], stations[i], chainY, `${Math.round(stations[i] - stations[i - 1])}`);
  }
  // Overall length below the bar.
  d.dimH(0, L, bot + dimBand * 0.7, `${L}`);

  // Hole legend.
  const dias = Array.from(new Set(part.holes.map(h => `${h.kind === 'slot' ? 'SLOT ⌀' : 'HOLE ⌀'}${h.diaMm}${h.kind === 'slot' ? '×' + h.slotLenMm : ''}`)));
  if (dias.length) d.text(0, bot + dimBand * 1.35, dias.join('   ·   '), 'start', dimBand * 0.28, 'note');
  return d.toSvg();
}

// ── helpers ──────────────────────────────────────────────────────────────────

function tableDepthM(ctx: SheetCtx): number {
  const rows = maxIndex(ctx.subArray.modules.map(m => m.row)) + 1;
  const portrait = ctx.subArray.orientation !== 'landscape';
  const modLenM = (portrait ? ctx.moduleSpec.lengthMm : ctx.moduleSpec.widthMm) / 1000;
  return Math.max(modLenM, rows * (modLenM + 0.02));
}

function maxIndex(arr: number[]): number {
  return arr.length ? Math.max(...arr) : 0;
}

function labelize(s: string | undefined): string {
  return String(s ?? '').replace(/_/g, ' ');
}

function round(n: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

const CSS = `
  * { box-sizing: border-box; }
  @page { size: A3 landscape; margin: 8mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #111; margin: 0; background: #fff; }
  .bar { position: sticky; top: 0; background: #0e7490; color: #fff; padding: 8px 14px; font-size: 13px; }
  .bar button { margin-left: 10px; padding: 4px 12px; cursor: pointer; }
  .sheet { width: 420mm; min-height: 290mm; padding: 6mm; margin: 6px auto; border: 1.5px solid #111;
           display: flex; flex-direction: column; background: #fff; page-break-after: always; }
  .sheet-body { flex: 1; display: flex; flex-direction: column; gap: 4mm; padding-bottom: 4mm; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 4mm; }
  .part-grid { display: grid; grid-template-columns: 1fr 2.4fr; gap: 4mm; }
  .vp { border: 1px solid #444; display: flex; flex-direction: column; min-height: 70mm; }
  .vp.small { min-height: 48mm; }
  .vp.section { min-height: 60mm; }
  .vp.partelev { min-height: 90mm; }
  .vp-t { background: #f1f5f9; border-bottom: 1px solid #444; font-size: 10px; font-weight: 700;
          padding: 2px 6px; letter-spacing: .3px; }
  .fab-svg { width: 100%; flex: 1; min-height: 0; padding: 4px; }
  .fab-svg .thin  { stroke: #111; stroke-width: 1; fill: none; }
  .fab-svg .bold  { stroke: #111; stroke-width: 1.6; fill: none; }
  .fab-svg .dim   { stroke: #b91c1c; stroke-width: 1; fill: none; }
  .fab-svg .center{ stroke: #2563eb; stroke-width: .8; stroke-dasharray: 6 3 1 3; fill: none; }
  .fab-svg text.lbl   { fill: #111; font-family: Consolas, monospace; }
  .fab-svg text.note  { fill: #111; font-weight: 600; }
  .fab-svg text.dimtxt{ fill: #b91c1c; font-family: Consolas, monospace; }
  .callout { font-size: 10.5px; line-height: 1.5; border: 1px solid #94a3b8; background: #f8fafc; padding: 4px 8px; }
  .callout.small-notes { columns: 2; font-size: 9.5px; }
  .tbl { width: 100%; border-collapse: collapse; font-size: 10px; }
  .tbl th, .tbl td { border: 1px solid #64748b; padding: 2px 6px; text-align: left; }
  .tbl th { background: #e2e8f0; }
  .tbl .num, td.num { text-align: right; font-family: Consolas, monospace; }
  .part-meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px 10px; font-size: 11px;
               border: 1px solid #94a3b8; padding: 5px 8px; }
  .part-meta label, .tb-grid label { display: inline-block; min-width: 70px; color: #475569; font-weight: 700; font-size: 9px; }
  /* Title block */
  .tblock { display: grid; grid-template-columns: 1.3fr 1.4fr 2.3fr; border: 1.5px solid #111; font-size: 9px; }
  .tblock > div { border-left: 1px solid #111; padding: 3px 6px; }
  .tblock > div:first-child { border-left: none; }
  .tb-notes b { display: block; margin-bottom: 2px; }
  .tb-tol table { border-collapse: collapse; width: 100%; margin: 2px 0; }
  .tb-tol td { border: 1px solid #64748b; padding: 0 2px; text-align: center; font-size: 8px; }
  .tb-tol-h, .tb-proj { font-weight: 700; font-size: 8px; }
  .tb-title { font-weight: 800; font-size: 12px; border-bottom: 1px solid #111; padding-bottom: 2px; margin-bottom: 3px; }
  .tb-title span { display: block; font-weight: 600; font-size: 10px; color: #0e7490; }
  .tb-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1px 8px; }
  .tb-sign { margin-top: 3px; border-top: 1px solid #111; padding-top: 2px; font-size: 8px; color: #475569; }
  .sheet.divider { justify-content: center; align-items: center; }
  .cover { text-align: center; }
  .cover-idx { font-size: 12px; letter-spacing: 3px; color: #0e7490; font-weight: 700; }
  .cover-title { font-size: 26px; font-weight: 800; margin: 8px 0; }
  .cover-sub { font-size: 12px; color: #475569; }
  @media print { .noprint { display: none; } .sheet { margin: 0; border: 1.2px solid #111; } body { background: #fff; } }
`;
