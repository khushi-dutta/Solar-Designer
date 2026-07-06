// =============================================================================
// AutoCAD DXF reader (ASCII, R12 / AC1009 and most later ASCII flavours)
//
// Parses the ENTITIES section of a DXF file into a flat list of primitive
// entities the CAD editor can render and manipulate. DXF is a group-code /
// value text format: pairs of lines (integer code, then value). This reader
// walks those pairs, groups them by entity, and maps the common entity types
// to a small, editable model.
//
// Coordinates are kept in DXF/world space (CAD Y-up). The editor is responsible
// for flipping Y for screen display. Supported entities: LINE, CIRCLE, ARC,
// LWPOLYLINE, POLYLINE (+VERTEX), TEXT, MTEXT, POINT. Unknown entities are
// skipped so partial imports still succeed.
// =============================================================================

export type CadEntity =
  | { type: 'line'; id: string; layer: string; color?: number; a: Pt; b: Pt }
  | { type: 'circle'; id: string; layer: string; color?: number; center: Pt; radius: number }
  | { type: 'arc'; id: string; layer: string; color?: number; center: Pt; radius: number; startAngle: number; endAngle: number }
  | { type: 'polyline'; id: string; layer: string; color?: number; points: Pt[]; closed: boolean }
  | { type: 'text'; id: string; layer: string; color?: number; pos: Pt; height: number; value: string; align?: 'left' | 'center' | 'right' }
  | { type: 'point'; id: string; layer: string; color?: number; pos: Pt };

export interface Pt { x: number; y: number; }

export interface CadLayer { name: string; color: number; }

export interface DxfDocument {
  entities: CadEntity[];
  layers: CadLayer[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number } | null;
}

interface Pair { code: number; value: string; }

let idCounter = 0;
function nextId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(idCounter++).toString(36)}`;
}

/** Tokenise the DXF text into (code, value) pairs. */
function tokenize(text: string): Pair[] {
  // DXF lines can use \r\n or \n; values may contain leading/trailing spaces
  // that are significant for text but not for codes.
  const lines = text.split(/\r\n|\r|\n/);
  const pairs: Pair[] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = parseInt(lines[i].trim(), 10);
    if (Number.isNaN(code)) { i -= 1; continue; } // resync on stray blank line
    pairs.push({ code, value: lines[i + 1] ?? '' });
  }
  return pairs;
}

/** DXF ACI colour index → whether an explicit colour was set (0/256 = BYBLOCK/BYLAYER). */
function normalizeColor(v: number | undefined): number | undefined {
  if (v == null || v === 0 || v === 256) return undefined;
  return v;
}

export function parseDxf(text: string): DxfDocument {
  const pairs = tokenize(text);
  const entities: CadEntity[] = [];
  const layers: CadLayer[] = [];
  const layerSeen = new Set<string>();

  let i = 0;
  const n = pairs.length;

  // ── Skip to and read the TABLES section for layer definitions ──────────────
  for (i = 0; i < n; i++) {
    if (pairs[i].code === 2 && pairs[i].value.trim() === 'LAYER' && i > 0 && pairs[i - 1].value.trim() === 'TABLE') {
      // Walk LAYER records until ENDTAB.
      let cur: Partial<CadLayer> = {};
      for (i++; i < n; i++) {
        const { code, value } = pairs[i];
        if (code === 0) {
          if (cur.name && !layerSeen.has(cur.name)) { layers.push({ name: cur.name, color: cur.color ?? 7 }); layerSeen.add(cur.name); }
          if (value.trim() === 'ENDTAB') break;
          cur = {};
        } else if (code === 2) cur.name = value.trim();
        else if (code === 62) cur.color = Math.abs(parseInt(value, 10)) || 7;
      }
      break;
    }
  }

  // ── Find the ENTITIES section ──────────────────────────────────────────────
  let start = -1;
  for (i = 0; i < n - 1; i++) {
    if (pairs[i].code === 0 && pairs[i].value.trim() === 'SECTION' &&
        pairs[i + 1].code === 2 && pairs[i + 1].value.trim() === 'ENTITIES') {
      start = i + 2;
      break;
    }
  }
  if (start === -1) {
    return { entities, layers, bounds: null };
  }

  // Group entity pairs by leading code-0 marker.
  i = start;
  while (i < n) {
    if (pairs[i].code !== 0) { i++; continue; }
    const kind = pairs[i].value.trim();
    if (kind === 'ENDSEC' || kind === 'EOF') break;

    // Collect all pairs up to (but not including) the next code-0 marker.
    const body: Pair[] = [];
    let j = i + 1;
    for (; j < n && pairs[j].code !== 0; j++) body.push(pairs[j]);

    switch (kind) {
      case 'LINE': entities.push(parseLine(body)); break;
      case 'CIRCLE': entities.push(parseCircle(body)); break;
      case 'ARC': entities.push(parseArc(body)); break;
      case 'LWPOLYLINE': entities.push(parseLwPolyline(body)); break;
      case 'TEXT':
      case 'MTEXT': entities.push(parseText(body, kind === 'MTEXT')); break;
      case 'POINT': entities.push(parsePoint(body)); break;
      case 'POLYLINE': {
        // Old-style POLYLINE: header here, then VERTEX entities, then SEQEND.
        const { entity, nextIndex } = parseOldPolyline(pairs, i, body);
        entities.push(entity);
        i = nextIndex;
        continue;
      }
      default: break; // unsupported entity — skip
    }
    i = j;
  }

  return { entities, layers, bounds: computeBounds(entities) };
}

// ── Per-entity parsers ───────────────────────────────────────────────────────

function grab(body: Pair[]) {
  const first = new Map<number, string>();
  const all: Pair[] = body;
  for (const p of body) if (!first.has(p.code)) first.set(p.code, p.value);
  const num = (code: number, def = 0) => { const v = first.get(code); return v == null ? def : parseFloat(v); };
  const str = (code: number, def = '') => (first.get(code) ?? def).trim();
  const layer = str(8, '0');
  const color = normalizeColor(first.has(62) ? parseInt(first.get(62)!, 10) : undefined);
  return { num, str, layer, color, all };
}

function parseLine(body: Pair[]): CadEntity {
  const g = grab(body);
  return { type: 'line', id: nextId('line'), layer: g.layer, color: g.color,
    a: { x: g.num(10), y: g.num(20) }, b: { x: g.num(11), y: g.num(21) } };
}

function parseCircle(body: Pair[]): CadEntity {
  const g = grab(body);
  return { type: 'circle', id: nextId('circle'), layer: g.layer, color: g.color,
    center: { x: g.num(10), y: g.num(20) }, radius: g.num(40) };
}

function parseArc(body: Pair[]): CadEntity {
  const g = grab(body);
  return { type: 'arc', id: nextId('arc'), layer: g.layer, color: g.color,
    center: { x: g.num(10), y: g.num(20) }, radius: g.num(40),
    startAngle: g.num(50), endAngle: g.num(51) };
}

function parseLwPolyline(body: Pair[]): CadEntity {
  const g = grab(body);
  const points: Pt[] = [];
  let cur: Partial<Pt> = {};
  for (const p of g.all) {
    if (p.code === 10) { if (cur.x != null) { points.push({ x: cur.x, y: cur.y ?? 0 }); } cur = { x: parseFloat(p.value) }; }
    else if (p.code === 20) cur.y = parseFloat(p.value);
  }
  if (cur.x != null) points.push({ x: cur.x, y: cur.y ?? 0 });
  const closed = (g.num(70) & 1) === 1;
  return { type: 'polyline', id: nextId('pline'), layer: g.layer, color: g.color, points, closed };
}

function parseOldPolyline(pairs: Pair[], headerIndex: number, headerBody: Pair[]): { entity: CadEntity; nextIndex: number } {
  const g = grab(headerBody);
  const closed = (g.num(70) & 1) === 1;
  const points: Pt[] = [];
  const n = pairs.length;
  let i = headerIndex + 1 + headerBody.length; // move past header body
  while (i < n) {
    if (pairs[i].code !== 0) { i++; continue; }
    const kind = pairs[i].value.trim();
    if (kind === 'SEQEND') { i++; break; }
    if (kind === 'VERTEX') {
      const vb: Pair[] = [];
      let j = i + 1;
      for (; j < n && pairs[j].code !== 0; j++) vb.push(pairs[j]);
      const vg = grab(vb);
      points.push({ x: vg.num(10), y: vg.num(20) });
      i = j;
    } else { break; }
  }
  return { entity: { type: 'polyline', id: nextId('pline'), layer: g.layer, color: g.color, points, closed }, nextIndex: i };
}

function parseText(body: Pair[], isMtext: boolean): CadEntity {
  const g = grab(body);
  let value = g.str(1);
  if (isMtext) {
    // MTEXT may split content across multiple code-3 continuations before code-1.
    const parts = g.all.filter(p => p.code === 3).map(p => p.value);
    value = (parts.join('') + value).replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;]*;/g, '');
  }
  const justify = g.num(72);
  return { type: 'text', id: nextId('text'), layer: g.layer, color: g.color,
    pos: { x: g.num(10), y: g.num(20) }, height: g.num(40) || 1,
    value, align: justify === 1 ? 'center' : justify === 2 ? 'right' : 'left' };
}

function parsePoint(body: Pair[]): CadEntity {
  const g = grab(body);
  return { type: 'point', id: nextId('point'), layer: g.layer, color: g.color, pos: { x: g.num(10), y: g.num(20) } };
}

// ── Bounds ───────────────────────────────────────────────────────────────────

export function computeBounds(entities: CadEntity[]): DxfDocument['bounds'] {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const acc = (x: number, y: number) => { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; };
  for (const e of entities) {
    switch (e.type) {
      case 'line': acc(e.a.x, e.a.y); acc(e.b.x, e.b.y); break;
      case 'circle': case 'arc': acc(e.center.x - e.radius, e.center.y - e.radius); acc(e.center.x + e.radius, e.center.y + e.radius); break;
      case 'polyline': for (const p of e.points) acc(p.x, p.y); break;
      case 'text': acc(e.pos.x, e.pos.y); acc(e.pos.x + e.value.length * e.height * 0.6, e.pos.y + e.height); break;
      case 'point': acc(e.pos.x, e.pos.y); break;
    }
  }
  if (!isFinite(minX)) return null;
  return { minX, minY, maxX, maxY };
}

export { nextId as cadNextId };
