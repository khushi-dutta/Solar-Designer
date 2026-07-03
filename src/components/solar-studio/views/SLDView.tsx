// =============================================================================
// SLD View — Professional Landscape Single-Line Diagram (SVG)
// Engineering-drawing style with title block, legends, summary, revision table
// and a left→right equipment flow (Array → DCDB → Inverter → ACDB → Meter → Grid)
// All ratings/materials are computed from the live design store per
// CEA 2013 / IEC 62446 / IS 732 / IS 3043 / IEC 60269-6 conventions.
// =============================================================================

import { useMemo } from 'react';
import { useDesignStore, MODULE_DATABASE, INVERTER_DATABASE } from '../store/designStore';
import type { ModuleSpec, InverterSpec, DesignInverter } from '../store/types';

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
  if (designCurrentA <= 30) return '4 sq.mm';
  if (designCurrentA <= 41) return '6 sq.mm';
  if (designCurrentA <= 57) return '10 sq.mm';
  if (designCurrentA <= 76) return '16 sq.mm';
  if (designCurrentA <= 101) return '25 sq.mm';
  if (designCurrentA <= 125) return '35 sq.mm';
  return '50 sq.mm';
}

/** AC cable (Cu small / Al armoured large) sized on nominal current. */
function selectAcCable(nominalCurrentA: number, phase: string): { cores: string; size: string; material: string } {
  const cores = phase.includes('Three') ? '4 Core' : '3 Core';
  // Cu for small loads, switch to aluminium armoured for larger feeders.
  if (nominalCurrentA <= 20) return { cores, size: '4 sq.mm', material: 'Cu' };
  if (nominalCurrentA <= 30) return { cores, size: '6 sq.mm', material: 'Cu' };
  if (nominalCurrentA <= 42) return { cores, size: '10 sq.mm', material: 'Cu' };
  if (nominalCurrentA <= 60) return { cores, size: '16 sq.mm', material: 'Cu' };
  if (nominalCurrentA <= 80) return { cores, size: '25 sq.mm', material: 'Al Armoured' };
  if (nominalCurrentA <= 105) return { cores, size: '35 sq.mm', material: 'Al Armoured' };
  if (nominalCurrentA <= 135) return { cores, size: '50 sq.mm', material: 'Al Armoured' };
  if (nominalCurrentA <= 165) return { cores, size: '70 sq.mm', material: 'Al Armoured' };
  if (nominalCurrentA <= 200) return { cores, size: '95 sq.mm', material: 'Al Armoured' };
  if (nominalCurrentA <= 230) return { cores, size: '120 sq.mm', material: 'Al Armoured' };
  return { cores, size: '185 sq.mm', material: 'Al Armoured' };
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

// =============================================================================

export default function SLDView() {
  const store = useDesignStore();

  const data = useMemo(() => {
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

    return {
      calcs, systemKwp, totalModules, totalStrings, totalInverterKw,
      isThree, laRequired, earthPits, primary, tiltText, orientText,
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
          fontFamily="Arial, Helvetica, sans-serif"
        >
          <SldDefs />
          <DrawingFrame />
          <MainDiagram data={data} />
          <TitleBlock data={data} projectName={store.projectName} />
        </svg>
      )}
    </div>
  );
}

// =============================================================================
// SVG symbol library (IEC 60617 style)
// =============================================================================

function SldDefs() {
  return (
    <defs>
      {/* PV module */}
      <g id="sym-pv">
        <rect x="-14" y="-10" width="28" height="20" fill="#1e3a8a" stroke="#0f172a" strokeWidth="1" />
        <line x1="-14" y1="-3.3" x2="14" y2="-3.3" stroke="#3b82f6" strokeWidth="0.6" />
        <line x1="-14" y1="3.3" x2="14" y2="3.3" stroke="#3b82f6" strokeWidth="0.6" />
        <line x1="-4.6" y1="-10" x2="-4.6" y2="10" stroke="#3b82f6" strokeWidth="0.6" />
        <line x1="4.6" y1="-10" x2="4.6" y2="10" stroke="#3b82f6" strokeWidth="0.6" />
      </g>

      {/* Fuse (IEC rectangle) */}
      <g id="sym-fuse">
        <rect x="-6" y="-12" width="12" height="24" fill="white" stroke="#111" strokeWidth="1.4" />
        <line x1="0" y1="-12" x2="0" y2="12" stroke="#111" strokeWidth="1.4" />
      </g>

      {/* Circuit breaker (MCB/MCCB) */}
      <g id="sym-breaker">
        <line x1="0" y1="-14" x2="0" y2="-7" stroke="#111" strokeWidth="1.6" />
        <line x1="0" y1="7" x2="0" y2="14" stroke="#111" strokeWidth="1.6" />
        <circle cx="0" cy="-7" r="2" fill="#111" />
        <line x1="0" y1="-7" x2="8" y2="6" stroke="#111" strokeWidth="1.6" />
        <path d="M -5 -2 L 0 -7 L 0 -1" fill="none" stroke="#111" strokeWidth="1.4" />
      </g>

      {/* Isolator / disconnect switch */}
      <g id="sym-isolator">
        <circle cx="0" cy="-9" r="2.2" fill="#111" />
        <circle cx="0" cy="9" r="2.2" fill="#111" />
        <line x1="0" y1="-9" x2="8" y2="7" stroke="#111" strokeWidth="1.6" />
      </g>

      {/* Surge protection device (SPD) */}
      <g id="sym-spd">
        <rect x="-7" y="-12" width="14" height="24" fill="white" stroke="#111" strokeWidth="1.3" />
        <path d="M -4 -7 L 2 -1 L -2 -1 L 4 7" fill="none" stroke="#dc2626" strokeWidth="1.4" />
      </g>

      {/* Energy meter */}
      <g id="sym-meter">
        <circle cx="0" cy="0" r="14" fill="white" stroke="#111" strokeWidth="1.5" />
        <text x="0" y="4" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#111">kWh</text>
      </g>

      {/* Earth / ground */}
      <g id="sym-earth">
        <line x1="0" y1="-8" x2="0" y2="0" stroke="#16a34a" strokeWidth="1.6" />
        <line x1="-9" y1="0" x2="9" y2="0" stroke="#16a34a" strokeWidth="1.8" />
        <line x1="-6" y1="3.5" x2="6" y2="3.5" stroke="#16a34a" strokeWidth="1.5" />
        <line x1="-3" y1="7" x2="3" y2="7" stroke="#16a34a" strokeWidth="1.3" />
      </g>

      {/* Lightning arrestor */}
      <g id="sym-la">
        <line x1="0" y1="0" x2="0" y2="34" stroke="#92400e" strokeWidth="2.4" />
        <path d="M 0 0 L -7 -10 M 0 0 L 0 -13 M 0 0 L 7 -10" stroke="#92400e" strokeWidth="2" fill="none" />
        <path d="M -10 34 L 0 28 L 10 34 Z" fill="#92400e" />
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
      <rect x="14" y="14" width="2352" height="1656" fill="none" stroke="#111" strokeWidth="2" />
      <rect x="24" y="24" width="2332" height="1636" fill="none" stroke="#111" strokeWidth="1" />
    </g>
  );
}

// =============================================================================
// Main diagram — left→right power flow
// =============================================================================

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
}

function MainDiagram({ data }: { data: SldData }) {
  const { calcs, primary, isThree, laRequired } = data;
  const firstStrings = Math.max(1, Math.ceil(primary.totalStrings / 2));
  const secondStrings = Math.max(1, primary.totalStrings - firstStrings);
  const array1X = 120;
  const array2X = 430;
  const arrayY = 118;
  const dcdbX = 820;
  const invX = 1060;
  const acdbX = 1325;
  const equipY = 720;
  const bottomY = 1110;
  const netX = 560;
  const ltX = 890;
  const lotoX = 1240;
  const solarMeterX = 1580;

  return (
    <g>
      <text x={980} y={62} textAnchor="middle" fontSize="30" fontWeight="bold" fill="#0f172a">
        SINGLE LINE DIAGRAM - ROOFTOP SOLAR POWER PLANT
      </text>
      <text x={980} y={88} textAnchor="middle" fontSize="14" fill="#475569">
        {data.systemKwp.toFixed(2)} kWp - {data.totalModules} Modules - {data.totalStrings} Strings - {data.totalInverterKw} kW Inverter
      </text>

      <DenseArrayBlock calc={primary} index={0} x={array1X} y={arrayY} stringsShown={firstStrings} stringStart={1} />
      <DenseArrayBlock calc={primary} index={1} x={array2X} y={arrayY} stringsShown={secondStrings} stringStart={firstStrings + 1} />

      <g transform="translate(1120, 122)">
        <rect x="0" y="0" width="380" height="92" fill="white" stroke="#22c55e" strokeWidth="2" />
        <text x="14" y="24" fontSize="15" fontWeight="bold" fill="#166534">TOTAL ARRAY = 2</text>
        <text x="14" y="44" fontSize="14" fill="#0f172a">TOTAL STRING = {primary.totalStrings}</text>
        <text x="14" y="64" fontSize="14" fill="#0f172a">ARRAY 1 = {firstStrings} STRINGS X {primary.modulesPerString} PANEL EACH STRING</text>
        <text x="14" y="82" fontSize="14" fill="#0f172a">ARRAY 2 = {secondStrings} STRINGS X {primary.modulesPerString} PANEL EACH STRING</text>
      </g>

      <Wire d={`M ${array1X + 250} ${arrayY + 600} V ${equipY - 44} H ${dcdbX - 70}`} color="#dc2626" width={4} />
      <Wire d={`M ${array1X + 268} ${arrayY + 600} V ${equipY - 32} H ${dcdbX - 70}`} color="#1f2937" width={4} />
      <Wire d={`M ${array2X + 250} ${arrayY + 600} V ${equipY - 20} H ${dcdbX - 70}`} color="#dc2626" width={4} />
      <Wire d={`M ${array2X + 268} ${arrayY + 600} V ${equipY - 8} H ${dcdbX - 70}`} color="#1f2937" width={4} />
      <CableTag x={570} y={equipY - 56} text={`${primary.dcStringCable} DC cable`} />

      <DcdbBlock calc={primary} x={dcdbX} y={equipY} />
      <Wire d={`M ${dcdbX + 70} ${equipY - 6} H ${invX - 62}`} color="#dc2626" width={4} />
      <Wire d={`M ${dcdbX + 70} ${equipY + 8} H ${invX - 62}`} color="#1f2937" width={4} />
      <CableTag x={940} y={equipY - 28} text={`${primary.dcMainCable} DC cable`} />

      <InverterBlock calc={primary} x={invX} y={equipY} multi={calcs.length} />
      <Wire d={`M ${invX + 62} ${equipY - 12} H ${acdbX - 60}`} color="#ef4444" width={3} />
      {isThree && <>
        <Wire d={`M ${invX + 62} ${equipY} H ${acdbX - 60}`} color="#eab308" width={3} />
        <Wire d={`M ${invX + 62} ${equipY + 12} H ${acdbX - 60}`} color="#111827" width={3} />
        <Wire d={`M ${invX + 62} ${equipY + 24} H ${acdbX - 60}`} color="#94a3b8" width={3} />
      </>}
      <CableTag x={1190} y={equipY - 34} text={`${primary.acCable.cores} ${primary.acCable.size} flexi AC cable`} />

      <AcdbBlock calc={primary} x={acdbX} y={equipY} isThree={isThree} />
      <Wire d={`M ${acdbX + 60} ${equipY - 12} V ${bottomY - 18} H ${solarMeterX - 70}`} color="#ef4444" width={3} />
      {isThree && <>
        <Wire d={`M ${acdbX + 72} ${equipY} V ${bottomY - 6} H ${solarMeterX - 70}`} color="#eab308" width={3} />
        <Wire d={`M ${acdbX + 84} ${equipY + 12} V ${bottomY + 6} H ${solarMeterX - 70}`} color="#111827" width={3} />
        <Wire d={`M ${acdbX + 96} ${equipY + 24} V ${bottomY + 18} H ${solarMeterX - 70}`} color="#94a3b8" width={3} />
      </>}

      <MeterCabinet x={solarMeterX} y={bottomY} label="SOLAR METER" />
      <SimplePanel x={lotoX} y={bottomY} w={112} h={128} title="LOTO METER" />
      <SimplePanel x={ltX} y={bottomY} w={190} h={92} title="EXISTING LT PANEL" />
      <SimplePanel x={700} y={bottomY} w={150} h={76} title="ELCB + MCCB" />
      <MeterCabinet x={netX} y={bottomY} label="NET METER" />

      <Wire d={`M ${solarMeterX - 70} ${bottomY - 18} H ${ltX + 95}`} color="#ef4444" width={3} />
      {isThree && <>
        <Wire d={`M ${solarMeterX - 70} ${bottomY - 6} H ${ltX + 95}`} color="#eab308" width={3} />
        <Wire d={`M ${solarMeterX - 70} ${bottomY + 6} H ${ltX + 95}`} color="#111827" width={3} />
        <Wire d={`M ${solarMeterX - 70} ${bottomY + 18} H ${ltX + 95}`} color="#94a3b8" width={3} />
      </>}
      <Wire d={`M ${ltX - 95} ${bottomY - 18} H ${netX + 30}`} color="#ef4444" width={3} />
      <Wire d={`M ${ltX - 95} ${bottomY - 6} H ${netX + 30}`} color="#eab308" width={3} />
      <Wire d={`M ${ltX - 95} ${bottomY + 6} H ${netX + 30}`} color="#111827" width={3} />
      <Wire d={`M ${netX - 30} ${bottomY} H ${netX - 150}`} color="#ef4444" width={2.4} />
      <text x={netX - 185} y={bottomY + 6} textAnchor="end" fontSize="13" fill="#0f172a">TATA DDL</text>
      <CableTag x={1190} y={bottomY + 64} text={`${primary.acCable.cores} ${primary.acCable.size} ${primary.acCable.material} AC cable`} />

      {laRequired && <LaBlock x={690} y={245} />}
      <EarthingBlock data={data} x={140} y={980} />
      <Wire d={`M 130 ${arrayY + 610} V 970`} color="#16a34a" width={2.4} />
      <Wire d={`M ${dcdbX} ${equipY + 90} V 970 H 320`} color="#16a34a" width={2.2} dash="8,5" />
      <Wire d={`M ${invX} ${equipY + 58} V 970 H 470`} color="#16a34a" width={2.2} dash="8,5" />
    </g>
  );

  // Layout anchors (x positions of each stage along the flow).
  const ARRAY_X = 120;
  const DCDB_X = 720;
  const INV_X = 1050;
  const ACDB_X = 1380;
  const METER_X = 1660;
  const GRID_X = 1900;
  const BUS_Y = 560;          // main horizontal DC/AC running level

  return (
    <g>
      {/* Section heading */}
      <text x={1190} y={70} textAnchor="middle" fontSize="30" fontWeight="bold" fill="#0f172a">
        SINGLE LINE DIAGRAM — ROOFTOP SOLAR POWER PLANT
      </text>
      <text x={1190} y={96} textAnchor="middle" fontSize="14" fill="#475569">
        {data.systemKwp.toFixed(2)} kWp • {data.totalModules} Modules • {data.totalStrings} Strings •
        {' '}{data.totalInverterKw} kW Inverter • As per CEA 2013 / IEC 62446 / IS 732 / IS 3043
      </text>

      {/* ── PV ARRAYS ───────────────────────────────────────────────────── */}
      {calcs.map((c, idx) => (
        <ArrayBlock key={idx} calc={c} index={idx} x={ARRAY_X} y={150 + idx * 470} />
      ))}

      {/* DC bundle from arrays to DCDB */}
      <Wire d={`M ${ARRAY_X + 360} ${BUS_Y} H ${DCDB_X - 70}`} color="#dc2626" />
      <Wire d={`M ${ARRAY_X + 360} ${BUS_Y + 10} H ${DCDB_X - 70}`} color="#1f2937" />
      <CableTag x={(ARRAY_X + 360 + DCDB_X) / 2} y={BUS_Y - 8}
        text={`${primary.dcStringCable} DC Cable (string)`} />

      {/* ── DCDB ────────────────────────────────────────────────────────── */}
      <DcdbBlock calc={primary} x={DCDB_X} y={BUS_Y} />

      {/* DCDB → Inverter */}
      <Wire d={`M ${DCDB_X + 70} ${BUS_Y} H ${INV_X - 60}`} color="#dc2626" />
      <Wire d={`M ${DCDB_X + 70} ${BUS_Y + 10} H ${INV_X - 60}`} color="#1f2937" />
      <CableTag x={(DCDB_X + 70 + INV_X) / 2} y={BUS_Y - 8}
        text={`${primary.dcMainCable} DC Cable (main)`} />

      {/* ── INVERTER ────────────────────────────────────────────────────── */}
      <InverterBlock calc={primary} x={INV_X} y={BUS_Y} multi={calcs.length} />

      {/* Inverter → ACDB */}
      <Wire d={`M ${INV_X + 60} ${BUS_Y} H ${ACDB_X - 60}`} color="#ef4444" />
      {isThree && <>
        <Wire d={`M ${INV_X + 60} ${BUS_Y + 8} H ${ACDB_X - 60}`} color="#eab308" />
        <Wire d={`M ${INV_X + 60} ${BUS_Y + 16} H ${ACDB_X - 60}`} color="#111827" />
        <Wire d={`M ${INV_X + 60} ${BUS_Y + 24} H ${ACDB_X - 60}`} color="#94a3b8" />
      </>}
      <CableTag x={(INV_X + 60 + ACDB_X) / 2} y={BUS_Y - 8}
        text={`4 Core ${primary.acCable.size} Flexi AC Cable`} />

      {/* ── ACDB ────────────────────────────────────────────────────────── */}
      <AcdbBlock calc={primary} x={ACDB_X} y={BUS_Y} isThree={isThree} />

      {/* ACDB → Meter */}
      <Wire d={`M ${ACDB_X + 60} ${BUS_Y} H ${METER_X - 30}`} color="#ef4444" />
      {isThree && <>
        <Wire d={`M ${ACDB_X + 60} ${BUS_Y + 8} H ${METER_X - 30}`} color="#eab308" />
        <Wire d={`M ${ACDB_X + 60} ${BUS_Y + 16} H ${METER_X - 30}`} color="#111827" />
      </>}
      <CableTag x={(ACDB_X + 60 + METER_X) / 2} y={BUS_Y - 8}
        text={`${primary.acCable.cores} ${primary.acCable.size} ${primary.acCable.material} AC Cable`} />

      {/* ── NET / BI-DIRECTIONAL METER ──────────────────────────────────── */}
      <MeterBlock x={METER_X} y={BUS_Y} />

      {/* Meter → Grid */}
      <Wire d={`M ${METER_X + 30} ${BUS_Y} H ${GRID_X - 40}`} color="#ef4444" />
      {isThree && <>
        <Wire d={`M ${METER_X + 30} ${BUS_Y + 8} H ${GRID_X - 40}`} color="#eab308" />
        <Wire d={`M ${METER_X + 30} ${BUS_Y + 16} H ${GRID_X - 40}`} color="#111827" />
      </>}

      {/* ── EXISTING LT PANEL / GRID ────────────────────────────────────── */}
      <GridBlock x={GRID_X} y={BUS_Y} isThree={isThree} />

      {/* ── LIGHTNING ARRESTOR ──────────────────────────────────────────── */}
      {laRequired && <LaBlock x={ARRAY_X + 470} y={210} />}

      {/* ── EARTHING SYSTEM ─────────────────────────────────────────────── */}
      <EarthingBlock data={data} x={DCDB_X - 40} y={BUS_Y + 230} />
    </g>
  );
}

// ─── Wire & label primitives ─────────────────────────────────────────────────

function Wire({ d, color, width = 2.4, dash }: { d: string; color: string; width?: number; dash?: string }) {
  return <path d={d} fill="none" stroke={color} strokeWidth={width} strokeDasharray={dash} />;
}

function CableTag({ x, y, text }: { x: number; y: number; text: string }) {
  return (
    <text x={x} y={y} textAnchor="middle" fontSize="11" fill="#334155" fontStyle="italic">
      {text}
    </text>
  );
}

// =============================================================================
// PV ARRAY block — strings of modules with per-string fuse
// =============================================================================

function DenseArrayBlock({
  calc,
  index,
  x,
  y,
  stringsShown,
  stringStart,
}: {
  calc: InverterCalc;
  index: number;
  x: number;
  y: number;
  stringsShown: number;
  stringStart: number;
}) {
  const { modulesPerString, modSpec, stringVoc, stringIsc, stringFuseA } = calc;
  const stringCount = Math.max(1, stringsShown);
  const stringGap = Math.min(86, 505 / stringCount);
  const moduleCount = Math.min(modulesPerString, 15);
  const moduleH = Math.min(24, 420 / moduleCount);

  return (
    <g transform={`translate(${x}, ${y})`}>
      <text x="110" y="-22" textAnchor="middle" fontSize="22" fontStyle="italic" fill="#0f172a">
        ARRAY-{index + 1}
      </text>
      <rect x="0" y="0" width="260" height="620" fill="white" stroke="#111" strokeWidth="1.4" />
      <text x="16" y="18" fontSize="10" fontWeight="bold" fill="#0f172a">TABLE &amp; CABLE</text>
      <text x="16" y="31" fontSize="9" fill="#0f172a">{stringCount} STRINGS</text>
      <text x="160" y="18" fontSize="10" fontWeight="bold" fill="#0f172a">TOTAL STRING: {stringCount}</text>
      <text x="160" y="31" fontSize="9" fill="#0f172a">{modulesPerString} PANELS EACH</text>
      <text x="-24" y="310" textAnchor="middle" fontSize="12" fontStyle="italic" fill="#0f172a" transform="rotate(-90 -24 310)">
        {calc.totalModules} PANELS - {modSpec.wattage}Wp {modSpec.cellType || 'MONO'}
      </text>

      {Array.from({ length: stringCount }).map((_, i) => {
        const sy = 62 + i * stringGap;
        const stringNo = stringStart + i;
        return (
          <g key={i}>
            <circle cx="28" cy={sy + 8} r="15" fill="white" stroke="#22c55e" strokeWidth="2" />
            <text x="28" y={sy + 12} textAnchor="middle" fontSize="10" fontWeight="bold" fill="#16a34a">{stringNo}</text>
            <g transform={`translate(64, ${sy})`}>
              {Array.from({ length: moduleCount }).map((_, m) => (
                <g key={m} transform={`translate(${m * 10}, 0)`}>
                  <rect x="0" y="0" width="8" height={moduleH} fill="#123a8c" stroke="#02133d" strokeWidth="0.5" />
                  <line x1="0" y1={moduleH / 2} x2="8" y2={moduleH / 2} stroke="#38bdf8" strokeWidth="0.4" />
                </g>
              ))}
              <line x1="-10" y1={moduleH + 8} x2={moduleCount * 10 + 18} y2={moduleH + 8} stroke="#dc2626" strokeWidth="2" />
              <line x1="-10" y1={moduleH + 15} x2={moduleCount * 10 + 18} y2={moduleH + 15} stroke="#1f2937" strokeWidth="2" />
              <text x={moduleCount * 10 + 24} y={moduleH + 4} fontSize="8" fill="#334155">{stringFuseA}A</text>
            </g>
          </g>
        );
      })}

      <line x1="210" y1="64" x2="210" y2="575" stroke="#dc2626" strokeWidth="3" />
      <line x1="226" y1="76" x2="226" y2="575" stroke="#1f2937" strokeWidth="3" />
      <line x1="210" y1="575" x2="250" y2="600" stroke="#dc2626" strokeWidth="3" />
      <line x1="226" y1="575" x2="268" y2="600" stroke="#1f2937" strokeWidth="3" />
      <text x="78" y="604" fontSize="9" fill="#475569">
        Voc {stringVoc.toFixed(0)}V / Isc {stringIsc.toFixed(1)}A
      </text>
    </g>
  );
}

function SimplePanel({ x, y, w, h, title }: { x: number; y: number; w: number; h: number; title: string }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x={-w / 2} y={-h / 2} width={w} height={h} fill="white" stroke="#111" strokeWidth="1.5" />
      <text x="0" y="4" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#0f172a">{title}</text>
      <rect x={-w / 2 + 10} y={h / 2 - 28} width={w - 20} height="14" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
    </g>
  );
}

function MeterCabinet({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="-56" y="-74" width="112" height="148" fill="#f8fafc" stroke="#a16207" strokeWidth="2" />
      <circle cx="0" cy="-6" r="32" fill="white" stroke="#111" strokeWidth="1.5" />
      <text x="0" y="-2" textAnchor="middle" fontSize="12" fontWeight="bold" fill="#111">kWh</text>
      <rect x="-26" y="30" width="52" height="18" fill="#dbeafe" stroke="#64748b" strokeWidth="1" />
      <text x="0" y="42" textAnchor="middle" fontSize="8" fill="#0369a1">00000.0</text>
      <text x="76" y="0" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#0f172a" transform="rotate(-90 76 0)">
        {label}
      </text>
    </g>
  );
}

function ArrayBlock({ calc, index, x, y }: { calc: InverterCalc; index: number; x: number; y: number }) {
  const { totalStrings, modulesPerString, modSpec, stringVoc, stringVmpp, stringIsc, stringFuseA } = calc;
  const shownStrings = Math.min(totalStrings, 6);
  const rowGap = 58;
  const boxH = shownStrings * rowGap + 70;

  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="0" y="0" width="360" height={boxH} fill="#fffdf5" stroke="#f59e0b"
        strokeWidth="2" rx="6" strokeDasharray="8,4" />
      <text x="12" y="22" fontSize="16" fontWeight="bold" fill="#1e3a8a">
        ARRAY {index + 1}
      </text>
      <text x="180" y="22" textAnchor="middle" fontSize="11" fill="#475569">
        {totalStrings} Strings × {modulesPerString} Modules
      </text>

      {Array.from({ length: shownStrings }).map((_, sIdx) => {
        const sy = 44 + sIdx * rowGap;
        const isLast = sIdx === shownStrings - 1 && totalStrings > shownStrings;
        const shownMods = 6;
        return (
          <g key={sIdx} transform={`translate(20, ${sy})`}>
            <text x="-6" y="2" fontSize="9" fontWeight="bold" fill="#0369a1">S{sIdx + 1}</text>
            {Array.from({ length: shownMods }).map((_, mIdx) => (
              <g key={mIdx} transform={`translate(${24 + mIdx * 34}, 0)`}>
                <use href="#sym-pv" />
                {mIdx < shownMods - 1 && (
                  <line x1="14" y1="0" x2="20" y2="0" stroke="#dc2626" strokeWidth="1.8" />
                )}
              </g>
            ))}
            {/* "+N more" indicator */}
            {modulesPerString > shownMods && (
              <text x={24 + shownMods * 34} y="3" fontSize="8" fill="#64748b">
                …+{modulesPerString - shownMods}
              </text>
            )}
            {/* string fuse + run to common rail */}
            <line x1={24 + shownMods * 34 + 26} y1="0" x2={300} y2="0" stroke="#dc2626" strokeWidth="1.8" />
            <g transform={`translate(${300}, 0) scale(0.6)`}>
              <use href="#sym-fuse" />
            </g>
            <text x={312} y="-10" fontSize="8" fill="#334155">{stringFuseA}A</text>
            {isLast && (
              <text x="150" y="26" fontSize="8" fill="#94a3b8">
                (+{totalStrings - shownStrings} more strings)
              </text>
            )}
          </g>
        );
      })}

      {/* String spec strip */}
      <text x="12" y={boxH - 30} fontSize="9" fill="#475569">
        Module: {modSpec.brand} {modSpec.wattage}Wp {modSpec.cellType || ''}
      </text>
      <text x="12" y={boxH - 16} fontSize="9" fill="#475569">
        String: Voc {stringVoc.toFixed(0)}V • Vmpp {stringVmpp.toFixed(0)}V • Isc {stringIsc.toFixed(1)}A
      </text>

      {/* DC + / − rail out */}
      <line x1="300" y1="44" x2="300" y2={boxH - 44} stroke="#dc2626" strokeWidth="2" />
      <line x1="340" y1="56" x2="340" y2={boxH - 44} stroke="#1f2937" strokeWidth="2" />
    </g>
  );
}

// =============================================================================
// DCDB (DC combiner / distribution box)
// =============================================================================

function DcdbBlock({ calc, x, y }: { calc: InverterCalc; x: number; y: number }) {
  const { totalStrings, dcMainA, dcStringCable } = calc;
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="-70" y="-90" width="140" height="180" fill="#eff6ff" stroke="#0369a1" strokeWidth="2" rx="6" />
      <text x="0" y="-70" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#0369a1">DCDB</text>
      <text x="0" y="-56" textAnchor="middle" fontSize="9" fill="#475569">
        {totalStrings} IN / 1 OUT
      </text>

      {/* SPD */}
      <g transform="translate(-36, -20)">
        <use href="#sym-spd" />
        <text x="0" y="24" textAnchor="middle" fontSize="8" fill="#334155">SPD</text>
        <text x="0" y="34" textAnchor="middle" fontSize="7" fill="#64748b">Type II</text>
        <line x1="0" y1="12" x2="0" y2="46" stroke="#16a34a" strokeWidth="1.4" />
        <g transform="translate(0, 46) scale(0.7)"><use href="#sym-earth" /></g>
      </g>

      {/* DC breaker */}
      <g transform="translate(36, -20)">
        <use href="#sym-breaker" />
        <text x="0" y="28" textAnchor="middle" fontSize="8" fill="#334155">MCB</text>
        <text x="0" y="38" textAnchor="middle" fontSize="7" fill="#64748b">{dcMainA}A DC</text>
      </g>

      <text x="0" y="78" textAnchor="middle" fontSize="8" fill="#64748b">
        {totalStrings}× {dcStringCable} in
      </text>
    </g>
  );
}

// =============================================================================
// INVERTER
// =============================================================================

function InverterBlock({ calc, x, y, multi }: { calc: InverterCalc; x: number; y: number; multi: number }) {
  const { invSpec, dcIsolatorA, stringVmpp, arrayDcCurrent } = calc;
  const isThree = (invSpec.phase || '').includes('Three');
  return (
    <g transform={`translate(${x}, ${y})`}>
      {/* DC isolator just before inverter */}
      <g transform="translate(-60, -42)">
        <use href="#sym-isolator" />
        <text x="0" y="-14" textAnchor="middle" fontSize="8" fill="#334155">DC Isolator</text>
        <text x="0" y="24" textAnchor="middle" fontSize="7" fill="#64748b">{dcIsolatorA}A • 1000V</text>
      </g>

      <rect x="-60" y="-58" width="120" height="116" fill="#f0f9ff" stroke="#0ea5e9" strokeWidth="2.4" rx="8" />
      <text x="0" y="-36" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#0369a1">INVERTER</text>
      <text x="0" y="-20" textAnchor="middle" fontSize="9" fill="#0c4a6e">{invSpec.brand}</text>
      <text x="0" y="-7" textAnchor="middle" fontSize="9" fill="#0c4a6e">{invSpec.model}</text>
      <line x1="-28" y1="2" x2="28" y2="2" stroke="#0369a1" strokeWidth="1" />
      <text x="0" y="16" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#0f172a">
        {invSpec.capacityKw} kW {isThree ? '3-Ph' : '1-Ph'}
      </text>
      <text x="0" y="30" textAnchor="middle" fontSize="8" fill="#475569">
        {invSpec.mpptCount} MPPT • η {(invSpec.efficiency * 100).toFixed(1)}%
      </text>
      <text x="0" y="44" textAnchor="middle" fontSize="8" fill="#475569">DC→AC</text>
      {/* DC input note */}
      <text x="-58" y="-62" fontSize="7" fill="#dc2626">DC in {stringVmpp.toFixed(0)}V / {arrayDcCurrent.toFixed(0)}A</text>
      {multi > 1 && (
        <text x="0" y="74" textAnchor="middle" fontSize="8" fill="#94a3b8">
          (×{multi} inverters — primary shown)
        </text>
      )}
      {/* Wi-Fi monitoring dot */}
      <circle cx="-50" cy="-50" r="4" fill="#10b981" />
      <text x="-44" y="-47" fontSize="6" fill="#059669">WiFi</text>
      {/* AC earthing */}
      <g transform="translate(0, 58) scale(0.7)"><use href="#sym-earth" /></g>
    </g>
  );
}

// =============================================================================
// ACDB (AC distribution board: MCB + SPD + RCCB)
// =============================================================================

function AcdbBlock({ calc, x, y, isThree }: { calc: InverterCalc; x: number; y: number; isThree: boolean }) {
  const { acBreakerA } = calc;
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="-60" y="-90" width="120" height="180" fill="#eff6ff" stroke="#0369a1" strokeWidth="2" rx="6" />
      <text x="0" y="-70" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#0369a1">ACDB</text>
      <text x="0" y="-56" textAnchor="middle" fontSize="9" fill="#475569">{isThree ? '3-Phase' : '1-Phase'}</text>

      <g transform="translate(-32, -22)">
        <use href="#sym-breaker" />
        <text x="0" y="28" textAnchor="middle" fontSize="8" fill="#334155">MCB</text>
        <text x="0" y="38" textAnchor="middle" fontSize="7" fill="#64748b">{acBreakerA}A {isThree ? '4P' : '2P'}</text>
      </g>

      <g transform="translate(0, -22)">
        <use href="#sym-spd" />
        <text x="0" y="24" textAnchor="middle" fontSize="8" fill="#334155">SPD</text>
        <text x="0" y="34" textAnchor="middle" fontSize="7" fill="#64748b">Type II</text>
        <line x1="0" y1="12" x2="0" y2="44" stroke="#16a34a" strokeWidth="1.4" />
        <g transform="translate(0, 44) scale(0.6)"><use href="#sym-earth" /></g>
      </g>

      <g transform="translate(32, -22)">
        <use href="#sym-breaker" />
        <text x="0" y="28" textAnchor="middle" fontSize="8" fill="#334155">RCCB</text>
        <text x="0" y="38" textAnchor="middle" fontSize="7" fill="#64748b">300mA</text>
      </g>

      <text x="0" y="78" textAnchor="middle" fontSize="8" fill="#64748b">ELCB + MCCB</text>
    </g>
  );
}

// =============================================================================
// Net / bi-directional meter
// =============================================================================

function MeterBlock({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="-30" y="-44" width="60" height="88" fill="#f0fdf4" stroke="#16a34a" strokeWidth="2" rx="6" />
      <g transform="translate(0, -8)"><use href="#sym-meter" /></g>
      <text x="0" y="22" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#166534">NET METER</text>
      <text x="0" y="34" textAnchor="middle" fontSize="7" fill="#475569">Bi-directional</text>
    </g>
  );
}

// =============================================================================
// Existing LT panel / utility grid
// =============================================================================

function GridBlock({ x, y, isThree }: { x: number; y: number; isThree: boolean }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <rect x="-40" y="-70" width="160" height="140" fill="#ecfdf5" stroke="#16a34a" strokeWidth="2.4" rx="8" />
      <text x="40" y="-46" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#166534">UTILITY GRID</text>
      <text x="40" y="-30" textAnchor="middle" fontSize="9" fill="#475569">Existing LT Panel</text>
      <g transform="translate(40, 6)">
        <circle cx="0" cy="0" r="26" fill="none" stroke="#166534" strokeWidth="2" />
        <line x1="-18" y1="-18" x2="18" y2="18" stroke="#166534" strokeWidth="2" />
        <line x1="-18" y1="18" x2="18" y2="-18" stroke="#166534" strokeWidth="2" />
      </g>
      <text x="40" y="52" textAnchor="middle" fontSize="9" fill="#166534">
        {isThree ? '415V 3-Ph' : '230V 1-Ph'} • 50Hz
      </text>
    </g>
  );
}

// =============================================================================
// Lightning arrestor
// =============================================================================

function LaBlock({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x}, ${y})`}>
      <use href="#sym-la" />
      <text x="0" y="52" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#92400e">LIGHTNING</text>
      <text x="0" y="64" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#92400e">ARRESTOR</text>
      <line x1="0" y1="34" x2="0" y2="120" stroke="#16a34a" strokeWidth="1.6" strokeDasharray="4,3" />
      <g transform="translate(0, 120) scale(0.8)"><use href="#sym-earth" /></g>
    </g>
  );
}

// =============================================================================
// Earthing system (DC / AC / LA pits)
// =============================================================================

function EarthingBlock({ data, x, y }: { data: SldData; x: number; y: number }) {
  const labels = ['DC Earthing', 'AC Earthing'];
  if (data.laRequired) labels.push('LA Earthing');
  return (
    <g transform={`translate(${x}, ${y})`}>
      <text x="0" y="-10" fontSize="11" fontWeight="bold" fill="#166534">
        EARTHING SYSTEM — {data.earthPits} Pits • 6 sq.mm Cu • &lt; 5Ω (IS 3043)
      </text>
      {labels.map((label, i) => (
        <g key={i} transform={`translate(${i * 150}, 30)`}>
          <g transform="scale(1.4)"><use href="#sym-earth" /></g>
          <text x="0" y="36" textAnchor="middle" fontSize="9" fill="#334155">{label}</text>
        </g>
      ))}
    </g>
  );
}

// =============================================================================
// Title block (right + bottom) — legends, summary, revision table
// Project / Client / Solar Vendor are left blank for the user to fill in later.
// =============================================================================

function TitleBlock({ data, projectName }: { data: SldData; projectName: string }) {
  const { primary, systemKwp, totalModules, totalStrings, totalInverterKw } = data;
  const RX = 1960;            // left edge of the right-hand title strip
  const RW = 396;             // width of the title strip

  return (
    <g>
      {/* ── Right-hand legend / summary strip ─────────────────────────── */}
      <rect x={RX} y={110} width={RW} height={1290} fill="white" stroke="#111" strokeWidth="1.4" />

      {/* Legends */}
      <text x={RX + 12} y={140} fontSize="14" fontWeight="bold" fill="#0f172a">LEGENDS</text>
      <line x1={RX + 12} y1={148} x2={RX + RW - 12} y2={148} stroke="#111" strokeWidth="1" />
      {[
        { sym: 'pv', label: 'PV Module' },
        { sym: 'fuse', label: 'DC Fuse' },
        { sym: 'breaker', label: 'MCB / MCCB' },
        { sym: 'isolator', label: 'DC Isolator' },
        { sym: 'spd', label: 'Surge Protection (SPD)' },
        { sym: 'meter', label: 'Energy Meter' },
        { sym: 'earth', label: 'Earthing / Earth Pit' },
        { sym: 'la', label: 'Lightning Arrestor' },
      ].map((item, i) => {
        const ly = 172 + i * 34;
        return (
          <g key={i}>
            <g transform={`translate(${RX + 36}, ${ly}) scale(0.7)`}>
              <use href={`#sym-${item.sym}`} />
            </g>
            <text x={RX + 72} y={ly + 4} fontSize="11" fill="#334155">{item.label}</text>
          </g>
        );
      })}
      {/* line styles */}
      <g transform={`translate(${RX + 12}, ${172 + 8 * 34})`}>
        <line x1="12" y1="0" x2="48" y2="0" stroke="#dc2626" strokeWidth="3" />
        <text x="60" y="4" fontSize="11" fill="#334155">DC Positive (+)</text>
        <line x1="12" y1="22" x2="48" y2="22" stroke="#1f2937" strokeWidth="3" />
        <text x="60" y="26" fontSize="11" fill="#334155">DC Negative (−)</text>
        <line x1="12" y1="44" x2="48" y2="44" stroke="#ef4444" strokeWidth="3" />
        <text x="60" y="48" fontSize="11" fill="#334155">AC Line</text>
        <line x1="12" y1="66" x2="48" y2="66" stroke="#94a3b8" strokeWidth="3" />
        <text x="60" y="70" fontSize="11" fill="#334155">AC Neutral</text>
        <line x1="12" y1="88" x2="48" y2="88" stroke="#16a34a" strokeWidth="3" />
        <text x="60" y="92" fontSize="11" fill="#334155">Earth Conductor</text>
      </g>

      {/* Summary */}
      <text x={RX + 12} y={640} fontSize="14" fontWeight="bold" fill="#0f172a">SUMMARY</text>
      <line x1={RX + 12} y1={648} x2={RX + RW - 12} y2={648} stroke="#111" strokeWidth="1" />
      {[
        ['Proposed Capacity', `${systemKwp.toFixed(2)} kWp`],
        ['Total PV Modules', `${totalModules} [${totalStrings} Strings]`],
        ['Module', `${primary.modSpec.brand} ${primary.modSpec.wattage}Wp`],
        ['Module Type', `${primary.modSpec.cellType || 'Mono'}`],
        ['Module Dimension', `${primary.modSpec.lengthMm} × ${primary.modSpec.widthMm} × 35 mm`],
        ['Mounting Orientation', data.orientText],
        ['Module Tilt Angle', data.tiltText],
        ['Inverter', `${primary.invSpec.brand} ${primary.invSpec.model}`],
        ['Inverter Capacity', `${totalInverterKw} kW`],
        ['DC : AC Ratio', `${(systemKwp / totalInverterKw).toFixed(2)} : 1`],
        ['DC String Cable', `${primary.dcStringCable}`],
        ['DC Main Cable', `${primary.dcMainCable}`],
        ['AC Cable', `${primary.acCable.cores} ${primary.acCable.size} ${primary.acCable.material}`],
        ['Earthing', `${data.earthPits} Pits, 6 sq.mm Cu, <5Ω`],
        ['Lightning Protection', data.laRequired ? 'Required (LA provided)' : 'Recommended'],
      ].map(([k, v], i) => {
        const sy = 672 + i * 26;
        return (
          <g key={i}>
            <text x={RX + 12} y={sy} fontSize="11" fill="#475569">{k}</text>
            <text x={RX + RW - 12} y={sy} textAnchor="end" fontSize="11" fontWeight="bold" fill="#0f172a">{v}</text>
            <line x1={RX + 12} y1={sy + 7} x2={RX + RW - 12} y2={sy + 7} stroke="#e2e8f0" strokeWidth="0.6" />
          </g>
        );
      })}

      {/* ── Bottom title bar ──────────────────────────────────────────── */}
      <rect x={24} y={1410} width={2332} height={250} fill="white" stroke="#111" strokeWidth="1.4" />

      {/* Big drawing title */}
      <text x={60} y={1500} fontSize="30" fontWeight="bold" fontStyle="italic" fill="#0f172a">
        SINGLE LINE DIAGRAM FOR ROOFTOP SOLAR POWER PLANT
      </text>
      <text x={60} y={1545} fontSize="18" fill="#334155">
        TOTAL CAPACITY OF MODULES : {systemKwp.toFixed(2)} kW
      </text>
      <text x={60} y={1575} fontSize="18" fill="#334155">
        TOTAL CAPACITY OF INVERTER : {totalInverterKw} kW
      </text>

      {/* Notes */}
      <text x={60} y={1615} fontSize="11" fontWeight="bold" fill="#475569">NOTES:</text>
      <text x={60} y={1632} fontSize="10" fill="#64748b">
        1. ALL DIMENSIONS ARE IN MM, UNLESS OTHERWISE MENTIONED.
      </text>
      <text x={60} y={1648} fontSize="10" fill="#64748b">
        2. DO NOT SCALE THE DRAWING. ONLY WRITTEN DIMENSIONS TO BE FOLLOWED.
      </text>

      {/* Project / Client / Vendor placeholder block */}
      <g transform="translate(1180, 1420)">
        <rect x="0" y="0" width="560" height="160" fill="none" stroke="#111" strokeWidth="1" />
        {['PROJECT', 'CLIENT', 'SOLAR VENDOR'].map((label, i) => (
          <g key={i}>
            <line x1="0" y1={(i + 1) * 40} x2="560" y2={(i + 1) * 40} stroke="#111" strokeWidth="0.8" />
            <line x1="140" y1={i * 40} x2="140" y2={(i + 1) * 40} stroke="#111" strokeWidth="0.8" />
            <text x="12" y={i * 40 + 25} fontSize="12" fontWeight="bold" fill="#0f172a">{label}</text>
            {/* value area intentionally left blank to be filled later */}
          </g>
        ))}
        <text x="152" y="25" fontSize="12" fill="#94a3b8" fontStyle="italic">
          {projectName || '— to be filled —'}
        </text>
      </g>

      {/* Revision table */}
      <g transform="translate(1760, 1420)">
        <rect x="0" y="0" width="572" height="160" fill="none" stroke="#111" strokeWidth="1" />
        {/* header */}
        {[
          ['REV', 0], ['DESCRIPTION', 50], ['DRAWN', 230],
          ['CHECKED', 310], ['APPROVED', 400], ['DATE', 490],
        ].map(([t, xoff], i) => (
          <g key={i}>
            <line x1={Number(xoff)} y1={0} x2={Number(xoff)} y2={160} stroke="#111" strokeWidth="0.8" />
            <text x={Number(xoff) + 6} y={20} fontSize="10" fontWeight="bold" fill="#0f172a">{t}</text>
          </g>
        ))}
        <line x1="0" y1="30" x2="572" y2="30" stroke="#111" strokeWidth="0.8" />
        <line x1="0" y1="60" x2="572" y2="60" stroke="#111" strokeWidth="0.8" />
        {/* one editable revision row */}
        <text x="6" y="50" fontSize="10" fill="#334155">00</text>
        <text x="56" y="50" fontSize="10" fill="#334155">FOR APPROVAL</text>
        <text x="496" y="50" fontSize="10" fill="#334155">
          {new Date().toLocaleDateString('en-GB')}
        </text>
        <text x="6" y="92" fontSize="9" fill="#94a3b8">Sheet: 01 of 01</text>
        <text x="6" y="112" fontSize="9" fill="#94a3b8">Scale: NTS</text>
        <text x="6" y="132" fontSize="9" fill="#94a3b8">Dwg No: ___________</text>
      </g>
    </g>
  );
}
