// =============================================================================
// SLD View — CAD-style Landscape Single-Line Diagram (SVG)
// Modelled on a professional AutoCAD SLD sheet: real equipment photographs
// (DCDB / inverter / ACDB / meters / lightning arrestor), realistic PV module
// tables with circled string numbers, thin colour-coded cable runs with size
// tags, earthing runs, and a full title strip (key plan, notes, legends,
// summary, approval status, revision table, project / client / vendor block).
// All ratings/materials are computed from the live design store per
// CEA 2013 / IEC 62446 / IS 732 / IS 3043 / IEC 60269-6 conventions.
// =============================================================================

import { useMemo } from 'react';
import { useDesignStore, MODULE_DATABASE, INVERTER_DATABASE } from '../store/designStore';
import type { ModuleSpec, InverterSpec, DesignInverter } from '../store/types';
import {
  lightningArrestorPhoto,
  dcdbPhoto,
  inverterPhoto,
  solarMeterPhoto,
  lotoBoxPhoto,
  netMeterPhoto,
  acdbPhoto,
} from './sldPhotoAssets';

// ─── Engineering helpers ─────────────────────────────────────────────────────

/** Round up to the next standard gPV fuse rating (A). */
function standardFuse(amps: number): number {
  const standard = [10, 15, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200];
  return standard.find(s => s >= amps) ?? Math.ceil(amps / 25) * 25;
}

/** Round up to the next standard breaker rating (A). */
function standardBreaker(amps: number): number {
  const standard = [6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250, 320, 400, 500, 630];
  return standard.find(s => s >= amps) ?? Math.ceil(amps / 100) * 100;
}

/** DC solar-cable size from continuous current (1.25× Isc), EN 50618. */
function selectDcCable(designCurrentA: number): string {
  if (designCurrentA <= 30) return '4 SQMM';
  if (designCurrentA <= 41) return '6 SQMM';
  if (designCurrentA <= 57) return '10 SQMM';
  if (designCurrentA <= 76) return '16 SQMM';
  if (designCurrentA <= 101) return '25 SQMM';
  if (designCurrentA <= 125) return '35 SQMM';
  return '50 SQMM';
}

/** AC cable (Cu small / Al armoured large) sized on nominal current. */
function selectAcCable(nominalCurrentA: number, phase: string): { cores: string; size: string; material: string } {
  const cores = phase.includes('Three') ? '4 CORE' : '3 CORE';
  // Cu for small loads, switch to aluminium armoured for larger feeders.
  if (nominalCurrentA <= 20) return { cores, size: '4 SQMM', material: 'CU' };
  if (nominalCurrentA <= 30) return { cores, size: '6 SQMM', material: 'CU' };
  if (nominalCurrentA <= 42) return { cores, size: '10 SQMM', material: 'CU' };
  if (nominalCurrentA <= 60) return { cores, size: '16 SQMM', material: 'CU' };
  if (nominalCurrentA <= 80) return { cores, size: '25 SQMM', material: 'AL ARMOURED' };
  if (nominalCurrentA <= 105) return { cores, size: '35 SQMM', material: 'AL ARMOURED' };
  if (nominalCurrentA <= 135) return { cores, size: '50 SQMM', material: 'AL ARMOURED' };
  if (nominalCurrentA <= 165) return { cores, size: '70 SQMM', material: 'AL ARMOURED' };
  if (nominalCurrentA <= 200) return { cores, size: '95 SQMM', material: 'AL ARMOURED' };
  if (nominalCurrentA <= 230) return { cores, size: '120 SQMM', material: 'AL ARMOURED' };
  return { cores, size: '185 SQMM', material: 'AL ARMOURED' };
}

interface InverterCalc {
  inv: DesignInverter;
  invSpec: InverterSpec;
  modSpec: ModuleSpec;
  totalStrings: number;
  modulesPerString: number;
  totalModules: number;
  stringVoc: number;
  stringVmpp: number;
  stringIsc: number;
  stringImpp: number;
  arrayKwp: number;
  arrayDcCurrent: number;   // nominal combined Impp
  acNominalA: number;       // nominal AC current
  acDesignA: number;        // 1.25 × nominal
  stringFuseA: number;
  dcMainA: number;
  dcIsolatorA: number;
  acBreakerA: number;
  dcStringCable: string;
  dcMainCable: string;
  acCable: { cores: string; size: string; material: string };
}

/** One displayed array group: the module count of each of its strings. */
interface ArrayGroup {
  stringSizes: number[];
  stringStart: number;      // 1-based number of its first string
}

interface SldData {
  calcs: InverterCalc[];
  systemKwp: number;
  totalModules: number;
  totalStrings: number;
  totalInverterKw: number;
  isThree: boolean;
  laRequired: boolean;
  earthPits: number;
  primary: InverterCalc;
  tiltText: string;
  orientText: string;
  tableText: string;
  arrays: ArrayGroup[];
}

// =============================================================================

export default function SLDView() {
  const store = useDesignStore();

  const data = useMemo<SldData | null>(() => {
    const inverters = store.inverters.filter(i => i.strings.length > 0);
    if (inverters.length === 0) return null;

    const calcs: InverterCalc[] = [];

    for (const inv of inverters) {
      const invSpec = INVERTER_DATABASE.find(s => s.id === inv.inverterSpecId);
      if (!invSpec) continue;

      // Resolve the module spec used by this inverter's strings.
      let modSpec: ModuleSpec =
        MODULE_DATABASE.find(m => m.id === store.projectConfig?.defaultModuleId) || MODULE_DATABASE[0];
      for (const sa of store.subArrays) {
        if (inv.strings.some(s => s.moduleIds.some(id => sa.modules.find(m => m.id === id)))) {
          modSpec = MODULE_DATABASE.find(ms => ms.id === sa.moduleSpecId) || modSpec;
          break;
        }
      }

      const totalStrings = inv.strings.length;
      const modulesPerString = Math.round(
        inv.strings.reduce((a, s) => a + s.moduleIds.length, 0) / totalStrings,
      );
      const totalModules = inv.strings.reduce((a, s) => a + s.moduleIds.length, 0);

      const stringVoc = modSpec.voc * modulesPerString;
      const stringVmpp = modSpec.vmpp * modulesPerString;
      const stringIsc = modSpec.isc;
      const stringImpp = modSpec.impp;

      const arrayKwp = (modSpec.wattage * totalModules) / 1000;
      const arrayDcCurrent = stringImpp * totalStrings;

      const isThree = (invSpec.phase || '').includes('Three');
      const acNominalA = isThree
        ? (invSpec.capacityKw * 1000) / (Math.sqrt(3) * 400 * 0.98)
        : (invSpec.capacityKw * 1000) / (230 * 0.98);
      const acDesignA = acNominalA * 1.25;

      // Protection ratings (per standards). String fuse: 1.56×Isc rounded up
      // to a standard rating (IEC 60269-6), but never above the module's max
      // series fuse — a bigger fuse could not protect the module.
      const fuseCalcA = standardFuse(stringIsc * 1.56);
      const stringFuseA = modSpec.maxSeriesFuse
        ? Math.min(fuseCalcA, modSpec.maxSeriesFuse)
        : fuseCalcA;
      const dcMainA = standardBreaker(stringIsc * totalStrings * 1.25);   // combined array
      const dcIsolatorA = standardBreaker(arrayDcCurrent * 1.25);
      const acBreakerA = standardBreaker(acDesignA);

      // Cable sizing.
      const dcStringCable = selectDcCable(stringIsc * 1.25);
      const dcMainCable = selectDcCable(arrayDcCurrent * 1.25);
      const acCable = selectAcCable(acNominalA, invSpec.phase || 'Single');

      calcs.push({
        inv, invSpec, modSpec,
        totalStrings, modulesPerString, totalModules,
        stringVoc, stringVmpp, stringIsc, stringImpp,
        arrayKwp, arrayDcCurrent, acNominalA, acDesignA,
        stringFuseA, dcMainA, dcIsolatorA, acBreakerA,
        dcStringCable, dcMainCable, acCable,
      });
    }

    if (calcs.length === 0) return null;

    const systemKwp = calcs.reduce((a, c) => a + c.arrayKwp, 0);
    const totalModules = calcs.reduce((a, c) => a + c.totalModules, 0);
    const totalStrings = calcs.reduce((a, c) => a + c.totalStrings, 0);
    const totalInverterKw = calcs.reduce((a, c) => a + c.invSpec.capacityKw, 0);
    const primary = calcs[0];
    const isThree = (primary.invSpec.phase || '').includes('Three');
    const laRequired = systemKwp >= 5;            // rooftop LA per IS/IEC 62305
    const earthPits = laRequired ? 3 : 2;          // DC, AC (+ LA)

    // Mounting summary from sub-arrays.
    const tilts = Array.from(new Set(store.subArrays.map(s => Math.round(s.tilt))));
    const orientations = Array.from(new Set(store.subArrays.map(s => s.orientation)));
    const tiltText = tilts.length ? `${tilts.join(' / ')}°` : '—';
    const orientText =
      orientations.length > 1 ? 'MIX' : (orientations[0] || '—').toString().toUpperCase();
    const firstSa = store.subArrays[0];
    const tableText = firstSa
      ? `TABLE ${firstSa.tableCols}C x ${firstSa.tableRows}R`
      : 'TABLE —';

    // Split the primary inverter's strings into two displayed array groups
    // (matching the reference sheet layout). One group when only one string.
    const sizes = primary.inv.strings.map(s => s.moduleIds.length);
    const half = Math.ceil(sizes.length / 2);
    const arrays: ArrayGroup[] =
      sizes.length > 1
        ? [
            { stringSizes: sizes.slice(0, half), stringStart: 1 },
            { stringSizes: sizes.slice(half), stringStart: half + 1 },
          ]
        : [{ stringSizes: sizes, stringStart: 1 }];

    return {
      calcs, systemKwp, totalModules, totalStrings, totalInverterKw,
      isThree, laRequired, earthPits, primary, tiltText, orientText,
      tableText, arrays,
    };
  }, [store.inverters, store.subArrays, store.projectConfig]);

  const handleExport = () => {
    const svgEl = document.getElementById('sld-svg');
    if (!svgEl) return;
    const svgData = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([svgData], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SLD_${store.projectName || 'design'}_${Date.now()}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="studio-canvas-area" style={{ background: '#0f1117', overflow: 'auto' }}>
      <div style={{ position: 'absolute', top: 12, right: 12, zIndex: 30, display: 'flex', gap: 8 }}>
        <button className="topbar-action-btn" onClick={handleExport}>📥 Export SVG</button>
      </div>

      {!data ? (
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          height: '100%', color: '#64748b', fontSize: 14,
        }}>
          No inverters/strings placed. Add an inverter and string the modules to generate the SLD.
        </div>
      ) : (
        <svg
          id="sld-svg"
          width="100%"
          viewBox="0 0 2380 1684"
          preserveAspectRatio="xMidYMid meet"
          style={{ background: 'white', display: 'block', minHeight: '100%' }}
          xmlns="http://www.w3.org/2000/svg"
          xmlnsXlink="http://www.w3.org/1999/xlink"
          fontFamily="Arial, Helvetica, sans-serif"
        >
          <SldDefs />
          <DrawingFrame />
          <MainDiagram data={data} />
          <TitleStrip data={data} projectName={store.projectName} />
          <BottomTitleBar data={data} />
        </svg>
      )}
    </div>
  );
}

// =============================================================================
// Shared defs — PV cell pattern, earth symbol, hatches
// =============================================================================

function SldDefs() {
  return (
    <defs>
      {/* PV module cell texture */}
      <pattern id="pv-cells" width="7" height="8" patternUnits="userSpaceOnUse">
        <rect width="7" height="8" fill="#1e3d8f" />
        <path d="M0 0 H7 M0 4 H7" stroke="#4f74d9" strokeWidth="0.55" />
        <path d="M0 0 V8 M3.5 0 V8" stroke="#4f74d9" strokeWidth="0.55" />
      </pattern>

      {/* Earth / ground */}
      <g id="sym-earth">
        <line x1="0" y1="-9" x2="0" y2="0" stroke="#16a34a" strokeWidth="1.6" />
        <line x1="-9" y1="0" x2="9" y2="0" stroke="#16a34a" strokeWidth="1.8" />
        <line x1="-6" y1="3.5" x2="6" y2="3.5" stroke="#16a34a" strokeWidth="1.5" />
        <line x1="-3" y1="7" x2="3" y2="7" stroke="#16a34a" strokeWidth="1.3" />
      </g>

      {/* Earth pit — hatched circle with rod */}
      <g id="sym-earthpit">
        <circle cx="0" cy="0" r="16" fill="none" stroke="#16a34a" strokeWidth="1.6" />
        <path d="M-11 -11 L11 11 M-14 -4 L4 14 M-4 -14 L14 4" stroke="#16a34a" strokeWidth="0.9" />
        <line x1="0" y1="-30" x2="0" y2="-16" stroke="#16a34a" strokeWidth="1.6" />
      </g>

      <marker id="sld-arrow" markerWidth="9" markerHeight="9" refX="7" refY="3" orient="auto">
        <polygon points="0 0, 8 3, 0 6" fill="#334155" />
      </marker>
    </defs>
  );
}

// =============================================================================
// Sheet frame
// =============================================================================

function DrawingFrame() {
  return (
    <g>
      <rect x="0" y="0" width="2380" height="1684" fill="white" />
      <rect x="14" y="14" width="2352" height="1656" fill="none" stroke="#111" strokeWidth="2.2" />
      <rect x="22" y="22" width="2336" height="1640" fill="none" stroke="#111" strokeWidth="0.8" />
    </g>
  );
}

// ─── Small primitives ────────────────────────────────────────────────────────

function Wire({ d, color, width = 1.7, dash }: { d: string; color: string; width?: number; dash?: string }) {
  return <path d={d} fill="none" stroke={color} strokeWidth={width} strokeDasharray={dash} />;
}

function Tag({ x, y, text, size = 13, anchor = 'middle', bold = false }: {
  x: number; y: number; text: string; size?: number; anchor?: 'start' | 'middle' | 'end'; bold?: boolean;
}) {
  return (
    <text x={x} y={y} textAnchor={anchor} fontSize={size} fontStyle="italic"
      fontWeight={bold ? 'bold' : 'normal'} fill="#111">
      {text}
    </text>
  );
}

function VTag({ x, y, text, size = 12 }: { x: number; y: number; text: string; size?: number }) {
  return (
    <text x={x} y={y} textAnchor="middle" fontSize={size} fontStyle="italic" fill="#111"
      transform={`rotate(-90 ${x} ${y})`}>
      {text}
    </text>
  );
}

/** A real photograph with a hairline frame and an italic label above/below. */
function Photo({ href, x, y, w, h, label, labelPos = 'top', labelSize = 15 }: {
  href: string; x: number; y: number; w: number; h: number;
  label?: string[]; labelPos?: 'top' | 'bottom'; labelSize?: number;
}) {
  return (
    <g>
      <image href={href} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid meet" />
      <rect x={x} y={y} width={w} height={h} fill="none" stroke="#94a3b8" strokeWidth="0.6" />
      {label?.map((line, i) => (
        <text
          key={i}
          x={x + w / 2}
          y={labelPos === 'top' ? y - 10 - (label.length - 1 - i) * 19 : y + h + 19 + i * 19}
          textAnchor="middle" fontSize={labelSize} fontStyle="italic" fontWeight="bold" fill="#111"
        >
          {line}
        </text>
      ))}
    </g>
  );
}

// =============================================================================
// PV ARRAY — realistic module tables with circled string numbers
// =============================================================================

const PANEL_W = 15;
const PANEL_H = 40;
const PANEL_GAP = 1.6;
const GROUP_GAP = 7;          // extra gap every 4 panels (separate tables)

function panelRowWidth(count: number): number {
  return count * (PANEL_W + PANEL_GAP) + Math.floor(Math.max(0, count - 1) / 4) * GROUP_GAP;
}

/** One string of PV modules drawn as table(s) of portrait panels. */
function PanelString({ x, y, count, maxShown = 16 }: { x: number; y: number; count: number; maxShown?: number }) {
  const shown = Math.min(count, maxShown);
  let px = 0;
  const panels = Array.from({ length: shown }).map((_, i) => {
    const cx = px;
    px += PANEL_W + PANEL_GAP + ((i + 1) % 4 === 0 ? GROUP_GAP : 0);
    return (
      <g key={i} transform={`translate(${cx}, 0)`}>
        <rect x="0" y="0" width={PANEL_W} height={PANEL_H} fill="url(#pv-cells)" stroke="#0b1f4d" strokeWidth="0.9" />
      </g>
    );
  });
  return (
    <g transform={`translate(${x}, ${y})`}>
      {panels}
      {count > shown && (
        <text x={panelRowWidth(shown) + 6} y={PANEL_H / 2 + 4} fontSize="11" fontStyle="italic" fill="#334155">
          +{count - shown}
        </text>
      )}
    </g>
  );
}

function ArrayGroupBlock({ calc, group, index, x, y }: {
  calc: InverterCalc; group: ArrayGroup; index: number; x: number; y: number;
}) {
  const { modSpec } = calc;
  const stringCount = group.stringSizes.length;
  const rowGap = Math.min(96, Math.max(58, 470 / Math.max(1, stringCount)));
  const maxRowW = panelRowWidth(Math.min(Math.max(...group.stringSizes, 1), 16)) + 44;
  const boxW = Math.max(300, maxRowW + 56);
  const boxH = stringCount * rowGap + 74;
  const panels = group.stringSizes.reduce((a, b) => a + b, 0);
  const perString = Math.round(panels / Math.max(1, stringCount));

  return (
    <g transform={`translate(${x}, ${y})`}>
      <text x={boxW / 2} y="-16" textAnchor="middle" fontSize="24" fontStyle="italic" fontWeight="bold" fill="#111">
        ARRAY - {index + 1}
      </text>
      <rect x="0" y="0" width={boxW} height={boxH} fill="white" stroke="#111" strokeWidth="1.1" />

      <text x="12" y="22" fontSize="12" fontStyle="italic" fontWeight="bold" fill="#111">
        TOTAL STRING : {stringCount}
      </text>
      <text x={boxW - 12} y="22" textAnchor="end" fontSize="12" fontStyle="italic" fill="#111">
        {perString} PANEL EACH STRING
      </text>

      {/* rotated capacity label on the left flank */}
      <VTag x={-18} y={boxH / 2} size={15}
        text={`${panels} PANELS - ${modSpec.brand.toUpperCase()} ${modSpec.wattage}W ${(modSpec.cellType || 'MONO').toUpperCase()}`} />

      {group.stringSizes.map((size, i) => {
        const sy = 46 + i * rowGap;
        const stringNo = group.stringStart + i;
        const rowW = panelRowWidth(Math.min(size, 16));
        return (
          <g key={i}>
            <PanelString x={46} y={sy} count={size} />
            {/* circled string number */}
            <circle cx={46 + rowW + 30} cy={sy + PANEL_H / 2} r="14" fill="white" stroke="#16a34a" strokeWidth="1.6" />
            <text x={46 + rowW + 30} y={sy + PANEL_H / 2 - 6} textAnchor="middle" fontSize="7" fill="#16a34a">STRING</text>
            <text x={46 + rowW + 30} y={sy + PANEL_H / 2 + 8} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#16a34a">
              {stringNo}
            </text>
            {/* string +/− take-off to the left bus */}
            <Wire d={`M 46 ${sy + PANEL_H - 6} H 30`} color="#dc2626" width={1.3} />
            <Wire d={`M 46 ${sy + PANEL_H - 1} H 24`} color="#2563eb" width={1.3} />
          </g>
        );
      })}

      {/* vertical +/− buses down the left inside edge, exiting bottom */}
      <Wire d={`M 30 ${46 + PANEL_H - 6} V ${boxH + 14}`} color="#dc2626" width={1.3} />
      <Wire d={`M 24 ${46 + PANEL_H - 1} V ${boxH + 20}`} color="#2563eb" width={1.3} />
    </g>
  );
}

// =============================================================================
// Main diagram
// =============================================================================

function MainDiagram({ data }: { data: SldData }) {
  const { primary, arrays, isThree, laRequired, calcs } = data;

  // Layout anchors
  const a1x = 150, a1y = 140;
  const a2x = 560, a2y = 140;
  const arr1 = arrays[0];
  const arr2 = arrays[1];

  const s1 = arr1.stringSizes.length;
  const rowGap1 = Math.min(96, Math.max(58, 470 / Math.max(1, s1)));
  const box1H = s1 * rowGap1 + 74;
  let box2H = 0;
  if (arr2) {
    const s2 = arr2.stringSizes.length;
    const rowGap2 = Math.min(96, Math.max(58, 470 / Math.max(1, s2)));
    box2H = s2 * rowGap2 + 74;
  }

  const dcRunY = Math.max(a1y + box1H, a2y + box2H) + 70;   // horizontal DC run level

  const laX = 1060, laY = 330;
  const dcdbX = 950, eqY = 620;      // photo top-left anchors
  const invX = 1230;
  const acdbX = 1540;

  const botY = 1130;                  // bottom equipment row (photo top edge)
  const gridX = 210, netX = 420, elcbX = 700, ltX = 950, lotoX = 1300, smX = 1560;

  const acColors = isThree ? ['#dc2626', '#eab308', '#2563eb', '#111827'] : ['#dc2626', '#111827'];

  return (
    <g>
      {/* ── ARRAYS ─────────────────────────────────────────────────────── */}
      <Tag x={34} y={a1y + 40} text="GI" size={15} bold anchor="start" />
      <Tag x={34} y={a1y + 60} text="MOUNTING" size={15} bold anchor="start" />
      <Tag x={34} y={a1y + 80} text="STRUCTURE" size={15} bold anchor="start" />
      <ArrayGroupBlock calc={primary} group={arr1} index={0} x={a1x} y={a1y} />
      {arr2 && (
        <>
          <ArrayGroupBlock calc={primary} group={arr2} index={1} x={a2x} y={a2y} />
          <Tag x={a2x + 460} y={a2y - 40} text="GI MOUNTING" size={15} bold anchor="start" />
          <Tag x={a2x + 460} y={a2y - 20} text="STRUCTURE" size={15} bold anchor="start" />
          <Wire d={`M ${a2x + 452} ${a2y - 34} L ${a2x + 380} ${a2y + 30}`} color="#334155" width={0.8} />
        </>
      )}

      {/* ── Array summary box ──────────────────────────────────────────── */}
      <g transform="translate(1290, 150)">
        <rect x="0" y="0" width="470" height={arr2 ? 112 : 90} fill="white" stroke="#16a34a" strokeWidth="1.4" />
        <text x="16" y="28" fontSize="17" fontStyle="italic" fontWeight="bold" fill="#111">
          TOTAL ARRAY = {arrays.length}
        </text>
        <text x="16" y="52" fontSize="15" fontStyle="italic" fill="#111">
          TOTAL STRING = {primary.totalStrings}
        </text>
        <text x="16" y="76" fontSize="15" fontStyle="italic" fill="#111">
          ARRAY 1 = {arr1.stringSizes.length} STRINGS X {arr1.stringSizes[0] ?? 0} PANEL EACH STRING
        </text>
        {arr2 && (
          <text x="16" y="100" fontSize="15" fontStyle="italic" fill="#111">
            ARRAY 2 = {arr2.stringSizes.length} STRINGS X {arr2.stringSizes[0] ?? 0} PANEL EACH STRING
          </text>
        )}
      </g>

      {/* ── LIGHTNING ARRESTOR (photo) ─────────────────────────────────── */}
      {laRequired && (
        <g>
          <Photo href={lightningArrestorPhoto} x={laX} y={laY} w={92} h={146} />
          <Tag x={laX + 150} y={laY + 55} text="LIGHTNING" size={17} bold anchor="start" />
          <Tag x={laX + 150} y={laY + 77} text="ARRESTOR" size={17} bold anchor="start" />
          {/* LA earthing lead — jog right of the DC cable tags, down between
              DCDB and inverter, then left above the bottom row into pit 1 */}
          <Wire d={`M ${laX + 46} ${laY + 146} V 560 H ${invX - 8} V 1040 H 120 V 1385`} color="#16a34a" width={1.4} />
          <Tag x={500} y={1032} text="EARTHING CU CABLE 16SQMM - LA" size={11} />
        </g>
      )}

      {/* ── DC runs: arrays → DCDB ─────────────────────────────────────── */}
      <Wire d={`M ${a1x + 30} ${a1y + box1H + 14} V ${dcRunY} H ${dcdbX - 16}`} color="#dc2626" width={1.4} />
      <Wire d={`M ${a1x + 24} ${a1y + box1H + 20} V ${dcRunY + 6} H ${dcdbX - 16}`} color="#2563eb" width={1.4} />
      {arr2 && (
        <>
          <Wire d={`M ${a2x + 30} ${a2y + box2H + 14} V ${dcRunY - 14} H ${dcdbX - 16}`} color="#dc2626" width={1.4} />
          <Wire d={`M ${a2x + 24} ${a2y + box2H + 20} V ${dcRunY - 8} H ${dcdbX - 16}`} color="#2563eb" width={1.4} />
        </>
      )}
      <Wire d={`M ${dcdbX - 16} ${dcRunY - 14} V ${eqY + 80} H ${dcdbX}`} color="#dc2626" width={1.4} />
      <Wire d={`M ${dcdbX - 22} ${dcRunY + 6} V ${eqY + 92} H ${dcdbX}`} color="#2563eb" width={1.4} />
      <Tag x={(a1x + dcdbX) / 2} y={dcRunY - 22} text={`${primary.dcStringCable} DC CABLE`} size={14} bold />

      {/* ── DCDB (photo) ───────────────────────────────────────────────── */}
      <Photo
        href={dcdbPhoto} x={dcdbX} y={eqY} w={132} h={182}
        label={[`DCDB ${primary.totalStrings} IN ${primary.totalStrings} OUT`]}
      />
      <text x={dcdbX + 66} y={eqY + 205} textAnchor="middle" fontSize="11" fontStyle="italic" fill="#334155">
        {primary.stringFuseA}A gPV / SPD / {primary.dcMainA}A MCB
      </text>

      {/* DCDB → inverter */}
      <Wire d={`M ${dcdbX + 132} ${eqY + 80} H ${invX}`} color="#dc2626" width={1.4} />
      <Wire d={`M ${dcdbX + 132} ${eqY + 92} H ${invX}`} color="#2563eb" width={1.4} />
      <Tag x={(dcdbX + 132 + invX) / 2} y={eqY + 50} text={`${primary.dcMainCable} DC CABLE`} size={13} bold />
      <Tag x={(dcdbX + 132 + invX) / 2} y={eqY + 66} text={`VIA ${primary.dcIsolatorA}A DC ISOLATOR`} size={11} />

      {/* ── INVERTER (photo) ───────────────────────────────────────────── */}
      <Photo
        href={inverterPhoto} x={invX} y={eqY - 20} w={200} h={202}
        label={[
          `${primary.invSpec.capacityKw} KW  ${isThree ? '3PH' : '1PH'}`,
          `INVERTER - ${primary.invSpec.brand.toUpperCase()}`,
        ]}
      />
      <text x={invX + 110} y={eqY + 205} textAnchor="middle" fontSize="11" fontStyle="italic" fill="#334155">
        {primary.invSpec.model} • {primary.invSpec.mpptCount} MPPT
      </text>
      {calcs.length > 1 && (
        <text x={invX + 110} y={eqY + 222} textAnchor="middle" fontSize="11" fontStyle="italic" fill="#64748b">
          (x{calcs.length} INVERTERS — PRIMARY SHOWN)
        </text>
      )}
      {/* Wi-Fi / internet drop (left of the caption text) */}
      <Wire d={`M ${invX + 30} ${eqY + 182} V ${eqY + 320}`} color="#7c3aed" width={1.1} dash="6,4" />
      <VTag x={invX + 18} y={eqY + 280} text="WIFI - INTERNET" size={11} />

      {/* inverter → ACDB */}
      {acColors.map((c, i) => (
        <Wire key={i} d={`M ${invX + 200} ${eqY + 60 + i * 10} H ${acdbX}`} color={c} width={1.4} />
      ))}
      <Tag x={(invX + 200 + acdbX) / 2} y={eqY + 44} text={`${primary.acCable.cores} FLEXI`} size={13} bold />
      <Tag x={(invX + 200 + acdbX) / 2} y={eqY + 30} text={`${primary.acCable.size} AC CABLE`} size={13} bold />

      {/* ── ACDB (photo) ───────────────────────────────────────────────── */}
      <Photo
        href={acdbPhoto} x={acdbX} y={eqY + 10} w={118} h={138}
        label={[`ACDB ${isThree ? '3PH' : '1PH'}`]}
      />
      <text x={acdbX + 59} y={eqY + 170} textAnchor="middle" fontSize="11" fontStyle="italic" fill="#334155">
        {primary.acBreakerA}A {isThree ? '4P' : '2P'} MCB / SPD T-II / RCCB 300mA
      </text>

      {/* ── ACDB → SOLAR METER (armoured AC feeder) ────────────────────── */}
      {acColors.map((c, i) => (
        <Wire key={i}
          d={`M ${acdbX + 118} ${eqY + 50 + i * 10} H ${smX + 250 + i * 8} V ${botY + 24 + i * 8} H ${smX + 170}`}
          color={c} width={1.4} />
      ))}
      <Tag x={smX + 230} y={(eqY + botY) / 2 + 40} text={`${primary.acCable.cores} ${primary.acCable.size}`} size={13} bold anchor="end" />
      <Tag x={smX + 230} y={(eqY + botY) / 2 + 58} text={`${primary.acCable.material} AC CABLE`} size={13} bold anchor="end" />

      {/* ── BOTTOM ROW: meters & panels ────────────────────────────────── */}
      {/* Solar meter (photo) */}
      <Photo href={solarMeterPhoto} x={smX} y={botY - 20} w={170} h={140}
        label={['SOLAR METER']} labelPos="bottom" />

      {/* LOTO meter (photo) */}
      <Photo href={lotoBoxPhoto} x={lotoX} y={botY - 10} w={130} h={116}
        label={['LOTO METER']} labelPos="bottom" />
      {acColors.map((c, i) => (
        <Wire key={i} d={`M ${smX} ${botY + 30 + i * 8} H ${lotoX + 130}`} color={c} width={1.4} />
      ))}

      {/* Existing LT panel */}
      <g>
        <rect x={ltX} y={botY - 5} width={210} height={110} fill="white" stroke="#111" strokeWidth="1.4" />
        <text x={ltX + 105} y={botY + 45} textAnchor="middle" fontSize="16" fontStyle="italic" fontWeight="bold" fill="#111">
          EXISTING LT
        </text>
        <text x={ltX + 105} y={botY + 68} textAnchor="middle" fontSize="16" fontStyle="italic" fontWeight="bold" fill="#111">
          PANEL
        </text>
      </g>
      {acColors.map((c, i) => (
        <Wire key={i} d={`M ${lotoX} ${botY + 30 + i * 8} H ${ltX + 210}`} color={c} width={1.4} />
      ))}

      {/* ELCB + MCCB */}
      <g>
        <rect x={elcbX} y={botY + 5} width={170} height={80} fill="white" stroke="#111" strokeWidth="1.4" />
        <text x={elcbX + 85} y={botY + 52} textAnchor="middle" fontSize="16" fontStyle="italic" fontWeight="bold" fill="#111">
          ELCB + MCCB
        </text>
      </g>
      {acColors.map((c, i) => (
        <Wire key={i} d={`M ${ltX} ${botY + 30 + i * 8} H ${elcbX + 170}`} color={c} width={1.4} />
      ))}

      {/* Net meter (photo) */}
      <Photo href={netMeterPhoto} x={netX} y={botY - 15} w={150} h={120}
        label={['NET METER']} />
      {acColors.map((c, i) => (
        <Wire key={i} d={`M ${elcbX} ${botY + 30 + i * 8} H ${netX + 150}`} color={c} width={1.4} />
      ))}

      {/* To grid */}
      <Wire d={`M ${netX} ${botY + 45} H ${gridX + 55}`} color="#dc2626" width={1.4} />
      <path d={`M ${gridX + 66} ${botY + 45} l 14 -7 v 14 z`} fill="#dc2626" />
      <Tag x={gridX + 50} y={botY + 30} text="TO DISCOM GRID" size={13} bold anchor="start" />
      <text x={netX + 75} y={botY + 130} textAnchor="middle" fontSize="10" fontStyle="italic" fill="#334155">
        BI-DIRECTIONAL • CONNECTED TO GRID
      </text>

      {/* ── EARTHING SYSTEM ────────────────────────────────────────────── */}
      {/* DC + AC earthing runs from DCDB / ACDB, routed above the bottom
          row of equipment, dropping into the earth pits at bottom-left. */}
      <Wire d={`M ${dcdbX + 66} ${eqY + 215} V 1062 H ${laRequired ? 180 : 120} V 1385`}
        color="#16a34a" width={1.2} dash="9,5" />
      <Tag x={500} y={1056} text="EARTHING CABLE 6SQMM - DC" size={11} />
      <Wire d={`M ${acdbX + 59} ${eqY + 180} V 1084 H ${laRequired ? 240 : 180} V 1385`}
        color="#16a34a" width={1.2} dash="9,5" />
      <Tag x={500} y={1078} text="EARTHING CABLE 6SQMM - AC" size={11} />

      <EarthPits x={120} y={1415} laRequired={laRequired} />
    </g>
  );
}

function EarthPits({ x, y, laRequired }: { x: number; y: number; laRequired: boolean }) {
  const labels = laRequired ? ['LA', 'DC', 'AC'] : ['DC', 'AC'];
  return (
    <g transform={`translate(${x}, ${y})`}>
      {labels.map((label, i) => (
        <g key={i} transform={`translate(${i * 60}, 0)`}>
          <use href="#sym-earthpit" />
          <text x={0} y={34} textAnchor="middle" fontSize="11" fontStyle="italic" fontWeight="bold" fill="#166534">
            {label}
          </text>
        </g>
      ))}
      <text x={labels.length * 60 - 20} y={5} fontSize="12" fontStyle="italic" fontWeight="bold" fill="#166534">
        EARTH PITS — &lt;5Ω (IS 3043)
      </text>
    </g>
  );
}

// =============================================================================
// Right-hand title strip — key plan, notes, legends, summary, approval,
// revision table, project / client / vendor / title rows
// =============================================================================

const RX = 1968;              // left edge of strip

function TitleStrip({ data, projectName }: { data: SldData; projectName: string }) {
  const { primary, systemKwp, totalModules, totalStrings, totalInverterKw } = data;
  const today = new Date().toLocaleDateString('en-GB');

  return (
    <g>
      <rect x={RX} y={22} width={2358 - RX} height={1640} fill="white" stroke="#111" strokeWidth="1.2" />

      {/* ── Key plan ─────────────────────────────────────────────────── */}
      <Compass cx={RX + 52} cy={100} r={34} />
      <g>
        <rect x={RX + 110} y={44} width={250} height={128} fill="#f1f5f9" stroke="#111" strokeWidth="0.9" />
        {/* stylised site blocks */}
        <rect x={RX + 128} y={62} width={60} height={38} fill="#cbd5e1" />
        <rect x={RX + 200} y={70} width={70} height={30} fill="#cbd5e1" />
        <rect x={RX + 286} y={58} width={50} height={44} fill="#cbd5e1" />
        <rect x={RX + 150} y={116} width={80} height={40} fill="#1e3d8f" opacity="0.85" />
        <rect x={RX + 150} y={116} width={80} height={40} fill="none" stroke="#dc2626" strokeWidth="1.6" />
        <rect x={RX + 246} y={120} width={60} height={34} fill="#cbd5e1" />
        <text x={RX + 235} y={188} textAnchor="middle" fontSize="11" fontStyle="italic" fill="#111">
          (SITE KEY PLAN)
        </text>
      </g>

      {/* ── Notes ────────────────────────────────────────────────────── */}
      <text x={RX + 14} y={222} fontSize="12" fontWeight="bold" fill="#111">NOTES:</text>
      <text x={RX + 14} y={240} fontSize="10.5" fill="#111">1.  ALL DIMENSIONS ARE IN MM, UNLESS OTHERWISE MENTIONED.</text>
      <text x={RX + 14} y={256} fontSize="10.5" fill="#111">2.  DO NOT SCALE THE DRAWING. ONLY WRITTEN DIMENSION TO BE</text>
      <text x={RX + 26} y={270} fontSize="10.5" fill="#111">FOLLOWED.</text>
      <line x1={RX} y1={284} x2={2358} y2={284} stroke="#111" strokeWidth="0.9" />

      {/* ── Legends ──────────────────────────────────────────────────── */}
      <text x={RX + 14} y={306} fontSize="13" fontWeight="bold" fill="#111">LEGENDS :-</text>
      <line x1={RX} y1={316} x2={2358} y2={316} stroke="#111" strokeWidth="0.7" />
      <text x={RX + 30} y={334} fontSize="11" fontWeight="bold" fill="#111">SYMBOL</text>
      <text x={RX + 150} y={334} fontSize="11" fontWeight="bold" fill="#111">DESCRIPTION</text>
      <line x1={RX + 130} y1={316} x2={RX + 130} y2={806} stroke="#111" strokeWidth="0.7" />
      <line x1={RX} y1={342} x2={2358} y2={342} stroke="#111" strokeWidth="0.7" />

      {[
        { draw: (y: number) => <rect x={RX + 40} y={y - 9} width={44} height={18} fill="url(#pv-cells)" stroke="#0b1f4d" strokeWidth="0.8" />, label: 'PV MODULE' },
        { draw: (y: number) => <line x1={RX + 36} y1={y} x2={RX + 92} y2={y} stroke="#dc2626" strokeWidth="2.4" />, label: 'DC CABLE +VE' },
        { draw: (y: number) => <line x1={RX + 36} y1={y} x2={RX + 92} y2={y} stroke="#2563eb" strokeWidth="2.4" />, label: 'DC CABLE -VE' },
        {
          draw: (y: number) => (
            <g>
              <line x1={RX + 36} y1={y - 4} x2={RX + 92} y2={y - 4} stroke="#dc2626" strokeWidth="1.8" />
              <line x1={RX + 36} y1={y} x2={RX + 92} y2={y} stroke="#eab308" strokeWidth="1.8" />
              <line x1={RX + 36} y1={y + 4} x2={RX + 92} y2={y + 4} stroke="#2563eb" strokeWidth="1.8" />
            </g>
          ),
          label: 'AC CABLE (R-Y-B)',
        },
        { draw: (y: number) => <line x1={RX + 36} y1={y} x2={RX + 92} y2={y} stroke="#16a34a" strokeWidth="2" strokeDasharray="8,5" />, label: 'EARTHING CABLE' },
        { draw: (y: number) => <line x1={RX + 36} y1={y} x2={RX + 92} y2={y} stroke="#d946ef" strokeWidth="2" strokeDasharray="10,4" />, label: 'GI EARTH STRIP' },
        { draw: (y: number) => <g transform={`translate(${RX + 64}, ${y}) scale(0.55)`}><use href="#sym-earthpit" /></g>, label: 'EARTH PIT / EARTHING' },
        {
          draw: (y: number) => (
            <g>
              <rect x={RX + 40} y={y - 9} width={44} height={18} fill="none" stroke="#ea580c" strokeWidth="1.2" />
              <text x={RX + 62} y={y + 4} textAnchor="middle" fontSize="9" fill="#ea580c">INV-X</text>
            </g>
          ),
          label: 'INVERTER (X=NUMBER)',
        },
        {
          draw: (y: number) => (
            <g>
              <rect x={RX + 40} y={y - 9} width={44} height={18} fill="none" stroke="#0369a1" strokeWidth="1.2" />
              <text x={RX + 62} y={y + 4} textAnchor="middle" fontSize="9" fill="#0369a1">ACDB</text>
            </g>
          ),
          label: 'FIELD ACDB / DCDB',
        },
        { draw: (y: number) => <image href={lightningArrestorPhoto} x={RX + 50} y={y - 15} width={22} height={30} preserveAspectRatio="xMidYMid meet" />, label: 'LA / EARTHING' },
        { draw: (y: number) => <line x1={RX + 36} y1={y} x2={RX + 92} y2={y} stroke="#7c3aed" strokeWidth="1.6" strokeDasharray="6,4" />, label: 'WIFI / MONITORING' },
      ].map((row, i) => {
        const y = 364 + i * 40;
        return (
          <g key={i}>
            {row.draw(y)}
            <text x={RX + 150} y={y + 4} fontSize="11" fill="#111">{row.label}</text>
            <line x1={RX} y1={y + 20} x2={2358} y2={y + 20} stroke="#cbd5e1" strokeWidth="0.5" />
          </g>
        );
      })}
      <line x1={RX} y1={806} x2={2358} y2={806} stroke="#111" strokeWidth="0.9" />

      {/* ── Summary ──────────────────────────────────────────────────── */}
      <text x={RX + 14} y={828} fontSize="13" fontWeight="bold" fill="#111">SUMMARY</text>
      <line x1={RX} y1={838} x2={2358} y2={838} stroke="#111" strokeWidth="0.7" />
      {[
        ['PROPOSED CAPACITY', `${systemKwp.toFixed(2)} kWp`],
        ['TOTAL NO. OF PV MODULES', `${totalModules} [${totalStrings} STRINGS]`],
        ['PV MODULE CAPACITY', `${primary.modSpec.wattage}Wp ${(primary.modSpec.cellType || 'MONO').toUpperCase()}`],
        ['PV MODULE MAKE', primary.modSpec.brand.toUpperCase()],
        ['PV MODULE DIMENSION', `${primary.modSpec.lengthMm} x ${primary.modSpec.widthMm} x 35 mm`],
        ['PV MOUNTING ORIENTATION', data.orientText],
        ['MODULE POST TILT ANGLE', data.tiltText],
        ['MOUNTING TABLE', data.tableText],
        ['INVERTER', `${primary.invSpec.brand.toUpperCase()} ${primary.invSpec.model}`],
        ['INVERTER CAPACITY', `${totalInverterKw} kW`],
        ['DC : AC RATIO', `${(systemKwp / totalInverterKw).toFixed(2)} : 1`],
        ['DC STRING CABLE', primary.dcStringCable],
        ['AC CABLE', `${primary.acCable.cores} ${primary.acCable.size} ${primary.acCable.material}`],
        ['EARTHING', `${data.earthPits} PITS, 6 SQMM CU, <5Ω`],
      ].map(([k, v], i) => {
        const y = 860 + i * 24;
        return (
          <g key={i}>
            <text x={RX + 14} y={y} fontSize="10.5" fill="#111">{k}</text>
            <text x={RX + 214} y={y} fontSize="10.5" fill="#111">: {v}</text>
          </g>
        );
      })}
      <line x1={RX} y1={1204} x2={2358} y2={1204} stroke="#111" strokeWidth="0.9" />

      {/* ── Approval status ──────────────────────────────────────────── */}
      {[
        ['FOR TENDER / CUSTOMER', false], ['FOR PRELIMINARY', false],
        ['FOR APPROVAL', true], ['FOR REVISION', false],
        ['FOR FABRICATION', false], ['GOOD FOR CONSTRUCTION', false],
      ].map(([label, checked], i) => {
        const cx = RX + 14 + (i % 2) * 196;
        const cy = 1222 + Math.floor(i / 2) * 26;
        return (
          <g key={i}>
            <rect x={cx} y={cy} width={12} height={12} fill="white" stroke={checked ? '#dc2626' : '#111'} strokeWidth="1" />
            {checked && <path d={`M ${cx + 2} ${cy + 6} l 3.5 4 l 6 -9`} fill="none" stroke="#dc2626" strokeWidth="2" />}
            <text x={cx + 18} y={cy + 10.5} fontSize="9.5" fill={checked ? '#dc2626' : '#111'} fontWeight={checked ? 'bold' : 'normal'}>
              {label as string}
            </text>
          </g>
        );
      })}
      <line x1={RX} y1={1300} x2={2358} y2={1300} stroke="#111" strokeWidth="0.9" />

      {/* ── Revision table ───────────────────────────────────────────── */}
      {(() => {
        const cols = [
          ['REV.', 0], ['DESCRIPTION', 44], ['DRAWN', 160], ['CHECKED', 218], ['APPD.', 284], ['DATE', 330],
        ] as const;
        return (
          <g>
            {cols.map(([t, xo], i) => (
              <g key={i}>
                {i > 0 && <line x1={RX + xo} y1={1300} x2={RX + xo} y2={1378} stroke="#111" strokeWidth="0.6" />}
                <text x={RX + xo + 5} y={1318} fontSize="9" fontWeight="bold" fill="#111">{t}</text>
              </g>
            ))}
            <line x1={RX} y1={1326} x2={2358} y2={1326} stroke="#111" strokeWidth="0.6" />
            <line x1={RX} y1={1352} x2={2358} y2={1352} stroke="#111" strokeWidth="0.6" />
            <text x={RX + 5} y={1344} fontSize="9" fill="#111">00</text>
            <text x={RX + 49} y={1344} fontSize="9" fill="#111">FOR APPROVAL</text>
            <text x={RX + 334} y={1344} fontSize="8.5" fill="#111">{today}</text>
            <line x1={RX} y1={1378} x2={2358} y2={1378} stroke="#111" strokeWidth="0.9" />
          </g>
        );
      })()}

      {/* ── Project / client / vendor / title rows ───────────────────── */}
      {(() => {
        const rows: [string, string, boolean][] = [
          ['PROJECT:', `${systemKwp.toFixed(2)} kWp ROOFTOP SOLAR POWER SYSTEM`, true],
          ['CLIENT:', projectName ? projectName.toUpperCase() : '', false],
          ['SOLAR VENDOR:', '', false],
        ];
        const h = [44, 44, 52];
        let y = 1378;
        return (
          <g>
            {rows.map(([label, value, bold], i) => {
              const y0 = y; y += h[i];
              return (
                <g key={i}>
                  <text x={RX + 8} y={y0 + 16} fontSize="9" fontWeight="bold" fill="#64748b">{label}</text>
                  <text x={RX + 14} y={y0 + 33} fontSize="10.5" fontWeight={bold ? 'bold' : 'normal'} fill="#111">
                    {value}
                  </text>
                  <line x1={RX} y1={y} x2={2358} y2={y} stroke="#111" strokeWidth="0.8" />
                </g>
              );
            })}
            {/* TITLE row with scale / sheet sub-column (1518 → 1572) */}
            <g>
              <text x={RX + 8} y={1534} fontSize="9" fontWeight="bold" fill="#64748b">TITLE:</text>
              <text x={RX + 14} y={1556} fontSize="14" fontWeight="bold" fill="#111">SINGLE LINE DIAGRAM</text>
              <line x1={RX + 230} y1={1518} x2={RX + 230} y2={1572} stroke="#111" strokeWidth="0.6" />
              <text x={RX + 238} y={1538} fontSize="9" fill="#64748b">SCALE: <tspan fill="#111" fontWeight="bold">NTS</tspan></text>
              <text x={RX + 238} y={1560} fontSize="9" fill="#64748b">SHEET: <tspan fill="#111" fontWeight="bold">01 OF 01</tspan></text>
              <line x1={RX} y1={1572} x2={2358} y2={1572} stroke="#111" strokeWidth="0.8" />
            </g>
            {/* DRG NO / date / rev block (1572 → frame bottom) */}
            <g>
              <text x={RX + 8} y={1596} fontSize="9" fontWeight="bold" fill="#64748b">DRG. NO:</text>
              <text x={RX + 14} y={1622} fontSize="15" fontWeight="bold" fill="#111">SLD-01</text>
              <line x1={RX + 230} y1={1572} x2={RX + 230} y2={1662} stroke="#111" strokeWidth="0.6" />
              <text x={RX + 238} y={1600} fontSize="9" fill="#64748b">DATE: <tspan fill="#111" fontWeight="bold">{today}</tspan></text>
              <text x={RX + 238} y={1626} fontSize="9" fill="#64748b">REV: <tspan fill="#111" fontWeight="bold">00</tspan></text>
            </g>
          </g>
        );
      })()}
    </g>
  );
}

function Compass({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g transform={`translate(${cx}, ${cy})`}>
      {/* 8-point rose */}
      {[0, 45, 90, 135, 180, 225, 270, 315].map(a => (
        <g key={a} transform={`rotate(${a})`}>
          <path d={`M 0 ${-r} L ${r * 0.14} ${-r * 0.2} L 0 0 Z`} fill={a % 90 === 0 ? '#111' : '#94a3b8'} />
          <path d={`M 0 ${-r} L ${-r * 0.14} ${-r * 0.2} L 0 0 Z`} fill="white" stroke="#111" strokeWidth="0.5" />
        </g>
      ))}
      <text x={0} y={-r - 6} textAnchor="middle" fontSize="13" fontWeight="bold" fill="#111">N</text>
      <text x={r + 10} y={4} textAnchor="middle" fontSize="11" fill="#111">E</text>
      <text x={0} y={r + 14} textAnchor="middle" fontSize="11" fill="#111">S</text>
      <text x={-r - 10} y={4} textAnchor="middle" fontSize="11" fill="#111">W</text>
    </g>
  );
}

// =============================================================================
// Bottom title bar — big drawing title + total capacities + signature
// =============================================================================

function BottomTitleBar({ data }: { data: SldData }) {
  const { systemKwp, totalInverterKw } = data;
  return (
    <g>
      <rect x={22} y={1520} width={RX - 22} height={142} fill="white" stroke="#111" strokeWidth="1.2" />
      <text x={56} y={1608} fontSize="38" fontWeight="bold" fontStyle="italic" fill="#111">
        SINGLE LINE DIAGRAM  FOR ROOFTOP SOLAR POWER PLANT
      </text>

      <line x1={1240} y1={1520} x2={1240} y2={1662} stroke="#111" strokeWidth="0.9" />
      <text x={1268} y={1572} fontSize="19" fontStyle="italic" fill="#111">
        TOTAL CAPACITY OF MODULES
        <tspan fontWeight="bold"> : {systemKwp.toFixed(2)} KW</tspan>
      </text>
      <text x={1268} y={1622} fontSize="19" fontStyle="italic" fill="#111">
        TOTAL CAPACITY OF INVERTER
        <tspan fontWeight="bold"> : {totalInverterKw} KW</tspan>
      </text>

      <line x1={1760} y1={1520} x2={1760} y2={1662} stroke="#111" strokeWidth="0.9" />
      <text x={1864} y={1645} textAnchor="middle" fontSize="13" fontStyle="italic" fill="#111">SIGNATURE</text>
      <line x1={1790} y1={1620} x2={1938} y2={1620} stroke="#111" strokeWidth="0.7" />
    </g>
  );
}
