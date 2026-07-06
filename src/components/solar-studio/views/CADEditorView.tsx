// =============================================================================
// CAD Editor View — open, edit and export AutoCAD DXF drawings
//
// A lightweight 2D CAD editor built on Konva. It can:
//   • import a .dxf file (drag-drop or picker) via DxfReader
//   • pull the current solar design in as an editable drawing
//   • draw / edit LINE, CIRCLE, POLYLINE and TEXT entities on layers
//   • select, move and delete entities; pan and zoom the sheet
//   • export the edited drawing back to a .dxf file
//
// Coordinates are stored in CAD world space (Y-up, metres). The view maps
// world → screen manually (screen Y-down) so text renders upright.
// =============================================================================

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Line, Circle, Arc, Text, Rect } from 'react-konva';
import type Konva from 'konva';
import {
  Upload, Download, MousePointer2, Minus, Circle as CircleIcon,
  Spline, Type as TypeIcon, Trash2, Hand, LayoutGrid, Home,
} from 'lucide-react';
import { parseDxf, computeBounds, cadNextId, type CadEntity, type CadLayer, type Pt } from '../engine/DxfReader';
import { serializeCad } from '../engine/CadDxfSerialize';
import { exportLayoutDxf } from '../engine/LayoutDxfExport';
import { useDesignStore, MODULE_DATABASE } from '../store/designStore';

type CadTool = 'select' | 'pan' | 'line' | 'circle' | 'polyline' | 'text';

// AutoCAD Color Index → hex (indices 1-9, the common set). Falls back to grey.
const ACI: Record<number, string> = {
  1: '#ff0000', 2: '#ffff00', 3: '#00ff00', 4: '#00ffff',
  5: '#3b82f6', 6: '#ff00ff', 7: '#e5e7eb', 8: '#6b7280', 9: '#9ca3af',
};
const aciHex = (c?: number, layerColor = 7): string => ACI[c ?? layerColor] ?? ACI[layerColor] ?? '#e5e7eb';

export default function CADEditorView() {
  const store = useDesignStore();
  const wrapRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });

  const [entities, setEntities] = useState<CadEntity[]>([]);
  const [layers, setLayers] = useState<CadLayer[]>([{ name: '0', color: 7 }]);
  const [tool, setTool] = useState<CadTool>('select');
  const [activeLayer, setActiveLayer] = useState('0');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('drawing.dxf');

  // View transform: world → screen.  screen = world * scale + pan (Y flipped).
  const [scale, setScale] = useState(20);
  const [pan, setPan] = useState({ x: 100, y: 400 });

  // In-progress drawing state.
  const [draft, setDraft] = useState<Pt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const dragRef = useRef<{ id: string; start: Pt; orig: CadEntity } | null>(null);
  const panRef = useRef<{ sx: number; sy: number; px: number; py: number } | null>(null);

  // ── Coordinate mapping ─────────────────────────────────────────────────────
  const toScreen = useCallback((p: Pt) => ({ x: p.x * scale + pan.x, y: -p.y * scale + pan.y }), [scale, pan]);
  const toWorld = useCallback((s: Pt) => ({ x: (s.x - pan.x) / scale, y: -(s.y - pan.y) / scale }), [scale, pan]);

  // ── Resize observer ─────────────────────────────────────────────────────────
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // ── Fit the drawing to the viewport ─────────────────────────────────────────
  const fitToView = useCallback((ents: CadEntity[] = entities) => {
    const b = computeBounds(ents);
    if (!b) { setScale(20); setPan({ x: size.w / 2, y: size.h / 2 }); return; }
    const pad = 60;
    const w = Math.max(b.maxX - b.minX, 1e-3);
    const h = Math.max(b.maxY - b.minY, 1e-3);
    const avail = { w: Math.max(size.w - 2 * pad, 100), h: Math.max(size.h - 2 * pad, 100) };
    let s = Math.min(avail.w / w, avail.h / h);
    if (!isFinite(s) || s <= 0) s = 20;
    s = Math.max(0.05, Math.min(2000, s));
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    setScale(s);
    setPan({ x: size.w / 2 - cx * s, y: size.h / 2 + cy * s });
  }, [entities, size]);

  // ── Import ──────────────────────────────────────────────────────────────────
  const loadDxfText = useCallback((text: string, name: string) => {
    const doc = parseDxf(text);
    const layerList = doc.layers.length ? doc.layers : [{ name: '0', color: 7 }];
    setEntities(doc.entities);
    setLayers(layerList);
    setActiveLayer(layerList[0]?.name ?? '0');
    setSelectedId(null);
    setFileName(name.replace(/\.dxf$/i, '') + '.dxf');
    // Defer fit until state + size are settled.
    setTimeout(() => fitToView(doc.entities), 0);
  }, [fitToView]);

  const onPickFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => loadDxfText(String(reader.result || ''), f.name);
    reader.readAsText(f);
    e.target.value = '';
  }, [loadDxfText]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (!f || !/\.dxf$/i.test(f.name)) return;
    const reader = new FileReader();
    reader.onload = () => loadDxfText(String(reader.result || ''), f.name);
    reader.readAsText(f);
  }, [loadDxfText]);

  // ── Consume a DXF seeded from elsewhere (e.g. a generated fabrication set) ───
  // Warn before replacing an existing drawing so unsaved edits aren't clobbered.
  const entityCountRef = useRef(0);
  entityCountRef.current = entities.length;
  useEffect(() => {
    const seed = store.cadSeedDxf;
    if (!seed) return;
    const ok = entityCountRef.current === 0
      || window.confirm('Replace the current CAD drawing with the generated fabrication set? Unsaved edits will be lost.');
    if (ok) loadDxfText(seed.text, seed.name);
    store.consumeCadSeed();
  }, [store.cadSeedDxf, loadDxfText, store]);

  // ── Load the current solar design as an editable drawing ────────────────────
  const loadCurrentDesign = useCallback(() => {
    const projectName = (store.projectConfig as any)?.name as string | undefined;
    const dxf = exportLayoutDxf(store, {
      projectName,
      pxPerMeter: store.pxPerMeter,
      getModuleSpec: (id: string) => MODULE_DATABASE.find(m => m.id === id),
    });
    loadDxfText(dxf, (projectName || 'solar-layout') + '.dxf');
  }, [store, loadDxfText]);

  // ── Export ──────────────────────────────────────────────────────────────────
  const exportDxf = useCallback(() => {
    const text = serializeCad(entities, layers);
    const blob = new Blob([text], { type: 'application/dxf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }, [entities, layers, fileName]);

  // ── Hit testing (screen-space distance) ─────────────────────────────────────
  const hitTest = useCallback((sw: Pt): string | null => {
    const tol = 8; // px
    const distToSeg = (p: Pt, a: Pt, b: Pt) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const l2 = dx * dx + dy * dy || 1;
      let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    };
    // Iterate back-to-front so topmost wins.
    for (let i = entities.length - 1; i >= 0; i--) {
      const e = entities[i];
      if (e.type === 'line') {
        if (distToSeg(sw, toScreen(e.a), toScreen(e.b)) <= tol) return e.id;
      } else if (e.type === 'polyline') {
        const pts = e.points.map(toScreen);
        const lim = e.closed ? pts.length : pts.length - 1;
        for (let k = 0; k < lim; k++) if (distToSeg(sw, pts[k], pts[(k + 1) % pts.length]) <= tol) return e.id;
      } else if (e.type === 'circle' || e.type === 'arc') {
        const c = toScreen(e.center);
        const r = e.radius * scale;
        if (Math.abs(Math.hypot(sw.x - c.x, sw.y - c.y) - r) <= tol) return e.id;
      } else if (e.type === 'text' || e.type === 'point') {
        const c = toScreen(e.pos);
        if (Math.hypot(sw.x - c.x, sw.y - c.y) <= Math.max(tol, (e.type === 'text' ? e.height * scale : 4))) return e.id;
      }
    }
    return null;
  }, [entities, toScreen, scale]);

  // ── Entity mutation helpers ─────────────────────────────────────────────────
  const updateEntity = useCallback((id: string, patch: Partial<CadEntity>) => {
    setEntities(es => es.map(e => (e.id === id ? { ...e, ...patch } as CadEntity : e)));
  }, []);

  const translateEntity = (e: CadEntity, dx: number, dy: number): CadEntity => {
    const mv = (p: Pt) => ({ x: p.x + dx, y: p.y + dy });
    switch (e.type) {
      case 'line': return { ...e, a: mv(e.a), b: mv(e.b) };
      case 'circle': case 'arc': return { ...e, center: mv(e.center) };
      case 'polyline': return { ...e, points: e.points.map(mv) };
      case 'text': case 'point': return { ...e, pos: mv(e.pos) };
    }
  };

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    setEntities(es => es.filter(e => e.id !== selectedId));
    setSelectedId(null);
  }, [selectedId]);

  // ── Keyboard: delete, escape, tool hotkeys ──────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(); }
      else if (e.key === 'Escape') { setDraft([]); setSelectedId(null); setTool('select'); }
      else if (e.key === 'v') setTool('select');
      else if (e.key === 'l') setTool('line');
      else if (e.key === 'c') setTool('circle');
      else if (e.key === 'p') setTool('polyline');
      else if (e.key === 't') setTool('text');
      else if (e.key === 'h') setTool('pan');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteSelected]);

  // ── Zoom to cursor ──────────────────────────────────────────────────────────
  const onWheel = useCallback((e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = e.target.getStage();
    if (!stage) return;
    const ptr = stage.getPointerPosition();
    if (!ptr) return;
    const factor = e.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    const newScale = Math.max(0.05, Math.min(2000, scale * factor));
    // Keep the world point under the cursor fixed.
    const wx = (ptr.x - pan.x) / scale;
    const wy = -(ptr.y - pan.y) / scale;
    setScale(newScale);
    setPan({ x: ptr.x - wx * newScale, y: ptr.y + wy * newScale });
  }, [scale, pan]);

  // ── Pointer interactions ────────────────────────────────────────────────────
  const stagePtr = (e: Konva.KonvaEventObject<any>): Pt | null => {
    const p = e.target.getStage()?.getPointerPosition();
    return p ? { x: p.x, y: p.y } : null;
  };

  const onMouseDown = useCallback((e: Konva.KonvaEventObject<MouseEvent>) => {
    const sp = stagePtr(e);
    if (!sp) return;
    const w = toWorld(sp);

    if (tool === 'pan' || e.evt.button === 1) {
      panRef.current = { sx: sp.x, sy: sp.y, px: pan.x, py: pan.y };
      return;
    }
    if (tool === 'select') {
      const id = hitTest(sp);
      setSelectedId(id);
      if (id) {
        const orig = entities.find(x => x.id === id)!;
        dragRef.current = { id, start: w, orig };
      } else {
        // Empty click starts a pan.
        panRef.current = { sx: sp.x, sy: sp.y, px: pan.x, py: pan.y };
      }
      return;
    }
    if (tool === 'line' || tool === 'circle') {
      if (draft.length === 0) setDraft([w]);
      else {
        if (tool === 'line') {
          setEntities(es => [...es, { type: 'line', id: cadNextId('line'), layer: activeLayer, a: draft[0], b: w }]);
        } else {
          const r = Math.hypot(w.x - draft[0].x, w.y - draft[0].y);
          setEntities(es => [...es, { type: 'circle', id: cadNextId('circle'), layer: activeLayer, center: draft[0], radius: r }]);
        }
        setDraft([]);
      }
      return;
    }
    if (tool === 'polyline') {
      setDraft(d => [...d, w]);
      return;
    }
    if (tool === 'text') {
      const value = window.prompt('Text:', '');
      if (value) {
        const h = 12 / scale; // ~12px tall on screen
        setEntities(es => [...es, { type: 'text', id: cadNextId('text'), layer: activeLayer, pos: w, height: h, value, align: 'left' }]);
      }
      setTool('select');
      return;
    }
  }, [tool, toWorld, hitTest, entities, draft, activeLayer, pan, scale]);

  const onMouseMove = useCallback((e: Konva.KonvaEventObject<MouseEvent>) => {
    const sp = stagePtr(e);
    if (!sp) return;
    setCursor(toWorld(sp));

    if (panRef.current) {
      setPan({ x: panRef.current.px + (sp.x - panRef.current.sx), y: panRef.current.py + (sp.y - panRef.current.sy) });
      return;
    }
    if (dragRef.current) {
      const w = toWorld(sp);
      const dx = w.x - dragRef.current.start.x;
      const dy = w.y - dragRef.current.start.y;
      const moved = translateEntity(dragRef.current.orig, dx, dy);
      setEntities(es => es.map(x => (x.id === dragRef.current!.id ? moved : x)));
    }
  }, [toWorld]);

  const onMouseUp = useCallback(() => {
    panRef.current = null;
    dragRef.current = null;
  }, []);

  const onDblClick = useCallback(() => {
    // Finish an open polyline on double-click.
    if (tool === 'polyline' && draft.length >= 2) {
      setEntities(es => [...es, { type: 'polyline', id: cadNextId('pline'), layer: activeLayer, points: draft, closed: false }]);
      setDraft([]);
    }
  }, [tool, draft, activeLayer]);

  // ── Selected entity summary (for the properties panel) ──────────────────────
  const selected = useMemo(() => entities.find(e => e.id === selectedId) || null, [entities, selectedId]);

  // ── Background grid lines (world-aligned, adaptive spacing) ──────────────────
  const grid = useMemo(() => {
    const lines: { pts: number[]; major: boolean }[] = [];
    // Choose a spacing that is ~40-120px on screen. Guard against a degenerate
    // scale (0 / NaN / negative) that would make these loops never terminate.
    const s = isFinite(scale) && scale > 1e-6 ? scale : 20;
    let step = 1, guard = 0;
    while (step * s < 40 && guard++ < 40) step *= 10;
    while (step * s > 120 && guard++ < 80) step /= 10;
    const tl = toWorld({ x: 0, y: 0 });
    const br = toWorld({ x: size.w, y: size.h });
    const x0 = Math.floor(Math.min(tl.x, br.x) / step) * step;
    const x1 = Math.max(tl.x, br.x);
    const y0 = Math.floor(Math.min(tl.y, br.y) / step) * step;
    const y1 = Math.max(tl.y, br.y);
    for (let x = x0; x <= x1; x += step) {
      const a = toScreen({ x, y: y0 }), b = toScreen({ x, y: y1 });
      lines.push({ pts: [a.x, a.y, b.x, b.y], major: Math.abs(x % (step * 10)) < step / 2 });
    }
    for (let y = y0; y <= y1; y += step) {
      const a = toScreen({ x: x0, y }), b = toScreen({ x: x1, y });
      lines.push({ pts: [a.x, a.y, b.x, b.y], major: Math.abs(y % (step * 10)) < step / 2 });
    }
    return { lines, step };
  }, [scale, pan, size, toWorld, toScreen]);

  // ── Render one entity ───────────────────────────────────────────────────────
  const layerColor = (name: string) => layers.find(l => l.name === name)?.color ?? 7;
  const renderEntity = (e: CadEntity) => {
    const sel = e.id === selectedId;
    const color = sel ? '#f59e0b' : aciHex(e.color, layerColor(e.layer));
    const sw = sel ? 2 : 1.2;
    switch (e.type) {
      case 'line': {
        const a = toScreen(e.a), b = toScreen(e.b);
        return <Line key={e.id} points={[a.x, a.y, b.x, b.y]} stroke={color} strokeWidth={sw} />;
      }
      case 'polyline': {
        const pts = e.points.flatMap(p => { const s = toScreen(p); return [s.x, s.y]; });
        return <Line key={e.id} points={pts} stroke={color} strokeWidth={sw} closed={e.closed} />;
      }
      case 'circle': {
        const c = toScreen(e.center);
        return <Circle key={e.id} x={c.x} y={c.y} radius={e.radius * scale} stroke={color} strokeWidth={sw} />;
      }
      case 'arc': {
        const c = toScreen(e.center);
        // Konva Arc: rotation = start angle (CW from +X in screen space); our Y is flipped.
        const rot = -e.endAngle;
        const sweep = ((e.endAngle - e.startAngle) % 360 + 360) % 360;
        return <Arc key={e.id} x={c.x} y={c.y} innerRadius={e.radius * scale} outerRadius={e.radius * scale}
          angle={sweep} rotation={rot} stroke={color} strokeWidth={sw} />;
      }
      case 'text': {
        const p = toScreen(e.pos);
        const fs = Math.max(6, e.height * scale);
        return <Text key={e.id} x={e.align === 'center' ? p.x - (e.value.length * fs * 0.3) : p.x}
          y={p.y - fs} text={e.value} fontSize={fs} fill={color} />;
      }
      case 'point': {
        const p = toScreen(e.pos);
        return <Circle key={e.id} x={p.x} y={p.y} radius={3} fill={color} />;
      }
    }
  };

  // Preview of the in-progress draft.
  const draftPreview = () => {
    if (draft.length === 0 || !cursor) return null;
    if (tool === 'line') {
      const a = toScreen(draft[0]), b = toScreen(cursor);
      return <Line points={[a.x, a.y, b.x, b.y]} stroke="#f59e0b" strokeWidth={1} dash={[4, 4]} />;
    }
    if (tool === 'circle') {
      const c = toScreen(draft[0]);
      const r = Math.hypot(cursor.x - draft[0].x, cursor.y - draft[0].y) * scale;
      return <Circle x={c.x} y={c.y} radius={r} stroke="#f59e0b" strokeWidth={1} dash={[4, 4]} />;
    }
    if (tool === 'polyline') {
      const pts = [...draft, cursor].flatMap(p => { const s = toScreen(p); return [s.x, s.y]; });
      return <Line points={pts} stroke="#f59e0b" strokeWidth={1} dash={[4, 4]} />;
    }
    return null;
  };

  const tools: { id: CadTool; icon: JSX.Element; label: string }[] = [
    { id: 'select', icon: <MousePointer2 size={16} />, label: 'Select (V)' },
    { id: 'pan', icon: <Hand size={16} />, label: 'Pan (H)' },
    { id: 'line', icon: <Minus size={16} />, label: 'Line (L)' },
    { id: 'polyline', icon: <Spline size={16} />, label: 'Polyline (P)' },
    { id: 'circle', icon: <CircleIcon size={16} />, label: 'Circle (C)' },
    { id: 'text', icon: <TypeIcon size={16} />, label: 'Text (T)' },
  ];

  const cursorStyle = tool === 'pan' ? (panRef.current ? 'grabbing' : 'grab') : tool === 'select' ? 'default' : 'crosshair';

  return (
    <div className="cad-editor" style={{ display: 'flex', width: '100%', height: '100%', background: '#0f172a', color: '#e5e7eb' }}>
      {/* Left tool rail */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: 6, background: '#111827', borderRight: '1px solid #1f2937' }}>
        {tools.map(t => (
          <button key={t.id} title={t.label} onClick={() => { setTool(t.id); setDraft([]); }}
            style={railBtn(tool === t.id)}>
            {t.icon}
          </button>
        ))}
        <div style={{ height: 1, background: '#1f2937', margin: '4px 0' }} />
        <button title="Delete (Del)" onClick={deleteSelected} disabled={!selectedId} style={railBtn(false, !selectedId)}>
          <Trash2 size={16} />
        </button>
        <button title="Fit to view" onClick={() => fitToView()} style={railBtn(false)}>
          <Home size={16} />
        </button>
      </div>

      {/* Canvas */}
      <div ref={wrapRef} style={{ position: 'relative', flex: 1, overflow: 'hidden' }}
        onDrop={onDrop} onDragOver={e => e.preventDefault()}>
        <Stage width={size.w} height={size.h} onWheel={onWheel}
          onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp}
          onMouseLeave={onMouseUp} onDblClick={onDblClick} style={{ cursor: cursorStyle }}>
          <Layer listening={false}>
            <Rect x={0} y={0} width={size.w} height={size.h} fill="#0f172a" />
            {grid.lines.map((g, i) => (
              <Line key={i} points={g.pts} stroke={g.major ? '#1e293b' : '#172033'} strokeWidth={1} />
            ))}
          </Layer>
          <Layer>
            {entities.map(renderEntity)}
            {draftPreview()}
          </Layer>
        </Stage>

        {/* Empty-state overlay */}
        {entities.length === 0 && (
          <div style={overlayCard}>
            <LayoutGrid size={40} style={{ opacity: 0.5, marginBottom: 12 }} />
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>CAD Editor — DXF</div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 16, textAlign: 'center', maxWidth: 280 }}>
              Open an AutoCAD .dxf file, or bring your current solar layout in as an editable drawing.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => fileRef.current?.click()} style={primaryBtn}><Upload size={14} /> Open DXF</button>
              <button onClick={loadCurrentDesign} style={ghostBtn}><LayoutGrid size={14} /> Load layout</button>
            </div>
          </div>
        )}

        {/* Coordinate readout */}
        {cursor && (
          <div style={{ position: 'absolute', bottom: 8, left: 8, fontSize: 11, color: '#64748b', background: 'rgba(15,23,42,0.8)', padding: '2px 8px', borderRadius: 4, fontFamily: 'monospace' }}>
            X {cursor.x.toFixed(2)}  Y {cursor.y.toFixed(2)}  ·  grid {grid.step}m  ·  {entities.length} entities
          </div>
        )}
      </div>

      {/* Right inspector */}
      <div style={{ width: 220, background: '#111827', borderLeft: '1px solid #1f2937', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: 10, borderBottom: '1px solid #1f2937', display: 'flex', gap: 6 }}>
          <button onClick={() => fileRef.current?.click()} style={{ ...ghostBtn, flex: 1 }}><Upload size={13} /> Open</button>
          <button onClick={exportDxf} style={{ ...primaryBtn, flex: 1 }} disabled={entities.length === 0}><Download size={13} /> Export</button>
        </div>
        <button onClick={loadCurrentDesign} style={{ ...ghostBtn, margin: 10 }}><LayoutGrid size={13} /> Load current layout</button>

        {/* Layers */}
        <div style={{ padding: '4px 10px', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: '#64748b' }}>Layers</div>
        <div style={{ overflowY: 'auto', maxHeight: 180, padding: '0 6px' }}>
          {layers.map(l => (
            <div key={l.name} onClick={() => setActiveLayer(l.name)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 8px', borderRadius: 4, cursor: 'pointer',
                background: activeLayer === l.name ? '#1e293b' : 'transparent' }}>
              <span style={{ width: 12, height: 12, borderRadius: 2, background: aciHex(l.color), border: '1px solid #334155' }} />
              <span style={{ fontSize: 12, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span>
              <span style={{ fontSize: 10, color: '#64748b' }}>{entities.filter(e => e.layer === l.name).length}</span>
            </div>
          ))}
        </div>

        {/* Properties */}
        <div style={{ padding: '8px 10px', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: '#64748b', borderTop: '1px solid #1f2937', marginTop: 8 }}>Properties</div>
        <div style={{ padding: '0 10px 10px', fontSize: 12 }}>
          {selected ? (
            <>
              <Row k="Type" v={selected.type} />
              <Row k="Layer" v={selected.layer} />
              {selected.type === 'circle' && <Row k="Radius" v={selected.radius.toFixed(3) + ' m'} />}
              {selected.type === 'line' && <Row k="Length" v={Math.hypot(selected.b.x - selected.a.x, selected.b.y - selected.a.y).toFixed(3) + ' m'} />}
              {selected.type === 'polyline' && <Row k="Vertices" v={String(selected.points.length)} />}
              {selected.type === 'text' && (
                <div style={{ marginTop: 6 }}>
                  <div style={{ color: '#64748b', marginBottom: 2 }}>Text</div>
                  <input value={selected.value} onChange={ev => updateEntity(selected.id, { value: ev.target.value } as any)}
                    style={{ width: '100%', background: '#0f172a', border: '1px solid #334155', color: '#e5e7eb', padding: '4px 6px', borderRadius: 4, fontSize: 12 }} />
                </div>
              )}
            </>
          ) : (
            <div style={{ color: '#64748b', fontSize: 12 }}>Nothing selected. Click an entity to inspect it.</div>
          )}
        </div>
      </div>

      <input ref={fileRef} type="file" accept=".dxf" onChange={onPickFile} style={{ display: 'none' }} />
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', borderBottom: '1px solid #1f2937' }}>
      <span style={{ color: '#64748b' }}>{k}</span>
      <span style={{ fontFamily: 'monospace' }}>{v}</span>
    </div>
  );
}

const railBtn = (active: boolean, disabled = false): React.CSSProperties => ({
  width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center',
  background: active ? '#2563eb' : 'transparent', color: disabled ? '#475569' : '#e5e7eb',
  border: '1px solid ' + (active ? '#2563eb' : '#1f2937'), borderRadius: 6,
  cursor: disabled ? 'not-allowed' : 'pointer',
});

const primaryBtn: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, padding: '7px 10px', fontSize: 12, cursor: 'pointer',
};
const ghostBtn: React.CSSProperties = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
  background: 'transparent', color: '#e5e7eb', border: '1px solid #334155', borderRadius: 6, padding: '7px 10px', fontSize: 12, cursor: 'pointer',
};
const overlayCard: React.CSSProperties = {
  position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)',
  display: 'flex', flexDirection: 'column', alignItems: 'center',
  background: 'rgba(17,24,39,0.92)', border: '1px solid #1f2937', borderRadius: 12, padding: 28,
};
