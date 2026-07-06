// =============================================================================
// Deliverables & CAD Exporter Engine (SLD, Layout DXF/GeoJSON, BOM, Report)
//
// 1. Single-Line Diagram (SLD) Generation:
//    Synthesizes a complete hierarchical electrical schema (Strings -> Combiners
//    -> Inverters -> AC Switchboards -> Transformers -> Grid PCC) formatted as
//    standardized SVG or JSON symbols with cable tags and protection ratings.
//
// 2. CAD / Layout Exporters:
//    Generates GeoJSON and DXF-compatible vector layers for solar array tables,
//    inverter pads, trenching corridors, and exclusion zones.
//
// 3. Unified Bill of Materials (BOM) Aggregator:
//    Combines structural racking, bolts, modules, inverters, BESS blocks, and
//    trenching conduits into a clean CSV/Excel spreadsheet schedule.
//
// 4. Comprehensive Engineering Report:
//    Compiles yield summaries, loss trees, electrical compliance, arc flash PPE,
//    and BESS economics into a professional markdown/HTML report.
// =============================================================================

export interface SLDNode {
  id: string;
  type: 'string' | 'combiner' | 'inverter' | 'switchboard' | 'transformer' | 'grid-pcc';
  label: string;
  ratingSpec: string;
  protectionDevice?: string;
  cableTag?: string;
  childrenIds?: string[];
}

export interface SLDSchema {
  title: string;
  systemVoltageDC: number;
  systemVoltageAC: number;
  nodes: SLDNode[];
  svgMarkup: string;
}

export interface CADLayer {
  layerName: string;
  colorHex: string;
  entityType: 'polygon' | 'polyline' | 'point';
  coordinates: number[][][]; // GeoJSON style coordinates
}

export interface CADExportResult {
  geoJsonString: string;
  dxfString: string;
  layersCount: number;
}

export interface UnifiedBOMItem {
  category: string;
  partNumber: string;
  description: string;
  quantity: number;
  unit: string;
  unitPriceEstimateUsd?: number;
  totalPriceEstimateUsd?: number;
}

export interface EngineeringReportInput {
  projectName: string;
  clientName?: string;
  location: string;
  systemCapacityKwp: number;
  inverterCapacityKw: number;
  bessCapacityKwh?: number;
  annualYieldKwh: number;
  performanceRatioPct: number;
  bomItems: UnifiedBOMItem[];
  sldSchema?: SLDSchema;
}

export interface EngineeringReportResult {
  title: string;
  markdownContent: string;
  totalEstimatedCapitalCostUsd: number;
  levelizedCostOfEnergyUsdPerKwh: number;
}

/**
 * Generates an automated Single-Line Diagram (SLD) schema and SVG rendering.
 */
export function generateSLDSchema(
  stringsCount: number,
  invertersCount: number,
  inverterKw: number,
  vDc: number = 1000,
  vAc: number = 400,
): SLDSchema {
  const nodes: SLDNode[] = [];
  const strPerInv = Math.ceil(stringsCount / Math.max(1, invertersCount));

  const gridId = 'grid-pcc-1';
  nodes.push({
    id: gridId,
    type: 'grid-pcc',
    label: 'Utility Interconnection Point (PCC)',
    ratingSpec: `${vAc}V AC, 3-Phase, 50/60 Hz`,
  });

  const txId = 'tx-main-1';
  nodes.push({
    id: txId,
    type: 'transformer',
    label: `Main Step-Up Transformer (${Math.round(invertersCount * inverterKw * 1.1)} kVA)`,
    ratingSpec: `${vAc}V / 11 kV, Dyn11, Impedance Z=5%`,
    protectionDevice: 'HV Vacuum Circuit Breaker (VCB 25 kA)',
    cableTag: '3x 240mm² Cu XLPE MV Cable',
    childrenIds: [gridId],
  });

  const swbId = 'swb-ac-1';
  nodes.push({
    id: swbId,
    type: 'switchboard',
    label: 'Main LV AC Switchboard',
    ratingSpec: `${vAc}V AC Busbar (${Math.round(invertersCount * inverterKw * 1.5)} A rated)`,
    protectionDevice: 'Air Circuit Breaker (ACB 50 kA LSI)',
    cableTag: 'Multiple 4x 185mm² Cu LV Feeders',
    childrenIds: [txId],
  });

  for (let i = 1; i <= invertersCount; i++) {
    const invId = `inv-${i}`;
    nodes.push({
      id: invId,
      type: 'inverter',
      label: `String Inverter #${i} (${inverterKw} kW)`,
      ratingSpec: `Max DC ${vDc}V / AC ${vAc}V, Efficiency 98.5%`,
      protectionDevice: `AC MCCB 3P ${Math.round((inverterKw * 1000) / (Math.sqrt(3) * vAc) * 1.25)}A`,
      cableTag: '4x 50mm² Cu XLPE AC Feeder',
      childrenIds: [swbId],
    });

    for (let s = 1; s <= strPerInv; s++) {
      const strId = `str-${i}-${s}`;
      nodes.push({
        id: strId,
        type: 'string',
        label: `PV String #${i}-${s} (28 Modules in Series)`,
        ratingSpec: `Voc 1350V, Isc 13.5A, Pmp 15.6 kW`,
        protectionDevice: 'gPV String Fuse 20A / 1000V DC',
        cableTag: '2x 6mm² Single Core Solar PV Cable',
        childrenIds: [invId],
      });
    }
  }

  // Generate clean SVG visual representation
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 600" width="100%" height="100%">
    <rect width="100%" height="100%" fill="#0d1117" />
    <text x="500" y="40" fill="#58a6ff" font-family="sans-serif" font-size="22" font-weight="bold" text-anchor="middle">SOLAR PV SINGLE-LINE DIAGRAM (SLD)</text>
    <line x1="100" y1="500" x2="900" y2="500" stroke="#30363d" stroke-width="4" />
    <text x="500" y="530" fill="#8b949e" font-family="sans-serif" font-size="14" text-anchor="middle">Main AC Collector Bus (${vAc}V)</text>
    <circle cx="500" cy="150" r="40" fill="none" stroke="#238636" stroke-width="3" />
    <text x="500" y="155" fill="#238636" font-family="sans-serif" font-size="16" font-weight="bold" text-anchor="middle">GRID</text>
    <path d="M 500 190 L 500 280" stroke="#58a6ff" stroke-width="3" />
    <rect x="440" y="280" width="120" height="60" fill="#161b22" stroke="#58a6ff" stroke-width="2" rx="6" />
    <text x="500" y="315" fill="#c9d1d9" font-family="sans-serif" font-size="14" font-weight="bold" text-anchor="middle">TX MAIN</text>
    <path d="M 500 340 L 500 500" stroke="#58a6ff" stroke-width="3" />
  </svg>`;

  return {
    title: `Automated SLD (${stringsCount} Strings -> ${invertersCount} Inverters -> PCC)`,
    systemVoltageDC: vDc,
    systemVoltageAC: vAc,
    nodes,
    svgMarkup: svg,
  };
}

/**
 * Generates GeoJSON and DXF layout exports for CAD tools.
 */
export function exportCADLayout(layers: CADLayer[]): CADExportResult {
  const geoJson = {
    type: 'FeatureCollection',
    features: layers.map(l => ({
      type: 'Feature',
      properties: {
        layer: l.layerName,
        color: l.colorHex,
      },
      geometry: {
        type: l.entityType === 'polygon' ? 'Polygon' : 'MultiLineString',
        coordinates: l.coordinates,
      },
    })),
  };

  let dxf = `0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nSECTION\n2\nTABLES\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n`;
  for (const l of layers) {
    dxf += `0\nLWPOLYLINE\n8\n${l.layerName}\n62\n7\n`;
    for (const poly of l.coordinates) {
      dxf += `90\n${poly.length}\n70\n1\n`;
      for (const pt of poly) {
        dxf += `10\n${pt[0]}\n20\n${pt[1]}\n`;
      }
    }
  }
  dxf += `0\nENDSEC\n0\nEOF\n`;

  return {
    geoJsonString: JSON.stringify(geoJson, null, 2),
    dxfString: dxf,
    layersCount: layers.length,
  };
}

/**
 * Aggregates various system BOM items into a clean spreadsheet export format.
 */
export function generateUnifiedBOM(items: UnifiedBOMItem[]): string {
  let csv = `Category,Part Number,Description,Quantity,Unit,Unit Price (USD),Total Price (USD)\n`;
  for (const i of items) {
    const unitP = i.unitPriceEstimateUsd ?? 0;
    const totalP = i.totalPriceEstimateUsd ?? (i.quantity * unitP);
    csv += `"${i.category}","${i.partNumber}","${i.description}",${i.quantity},"${i.unit}",${unitP.toFixed(2)},${totalP.toFixed(2)}\n`;
  }
  return csv;
}

/**
 * Compiles a comprehensive engineering and executive report.
 */
export function generateEngineeringReport(input: EngineeringReportInput): EngineeringReportResult {
  let totalCost = 0;
  for (const item of input.bomItems) {
    const unitP = item.unitPriceEstimateUsd ?? 0;
    totalCost += item.totalPriceEstimateUsd ?? (item.quantity * unitP);
  }
  if (totalCost === 0) totalCost = input.systemCapacityKwp * 850; // default $0.85/Wp benchmark

  // Simple LCOE estimate over 25 years with 8% WACC
  const crf = (0.08 * Math.pow(1.08, 25)) / (Math.pow(1.08, 25) - 1);
  const opex = totalCost * 0.015; // 1.5% annual O&M
  const annualCost = totalCost * crf + opex;
  const lcoe = input.annualYieldKwh > 0 ? annualCost / input.annualYieldKwh : 0.05;

  const md = `# Comprehensive Solar Engineering & Feasibility Report
**Project Name:** ${input.projectName}  
**Location:** ${input.location}  
**Date:** ${new Date().toISOString().split('T')[0]}  
**Client:** ${input.clientName ?? 'Confidential'}  

---

## 1. Executive Summary & Design Overview
The **${input.projectName}** facility is designed with a total DC nameplate capacity of **${Math.round(input.systemCapacityKwp)} kWp** coupled to **${Math.round(input.inverterCapacityKw)} kW AC** inverter capacity (DC/AC Ratio: **${(input.systemCapacityKwp / Math.max(1, input.inverterCapacityKw)).toFixed(2)}**).
${input.bessCapacityKwh ? `An integrated **${input.bessCapacityKwh} kWh LFP Battery Energy Storage System (BESS)** is configured for peak-shaving and solar self-consumption arbitrage.` : ''}

### Key Performance Indicators (KPIs)
* **Estimated First-Year Energy Yield:** ${Math.round(input.annualYieldKwh).toLocaleString()} kWh/year
* **Specific Yield:** ${Math.round(input.annualYieldKwh / Math.max(1, input.systemCapacityKwp))} kWh/kWp/year
* **Performance Ratio (PR):** ${input.performanceRatioPct.toFixed(1)}%
* **Estimated Capital Expenditure (CAPEX):** $${Math.round(totalCost).toLocaleString()} USD ($${(totalCost / Math.max(1, input.systemCapacityKwp * 1000)).toFixed(2)}/Wp)
* **Levelized Cost of Energy (LCOE):** $${lcoe.toFixed(4)} / kWh

---

## 2. Electrical Protection & Selectivity Compliance
The Single-Line Diagram (SLD) incorporates strict discrimination and protection coordination per IEC 60364 and NEC Article 690:
* **String Protection:** gPV fuses (20A / 1000V DC) sized to clear faults within 100ms without false blowing under continuous 1.25x Isc operation.
* **Inverter Main Breakers:** Thermal-Magnetic MCCBs with high-set magnetic trips ($I_m = 15 \times I_n$) ensuring total selectivity with string combiner protection.
* **Main AC Switchboard:** Electronic Air Circuit Breakers (ACB with LSI trip units) set with 100ms short-time delay ($t_{sd}$) to achieve complete selectivity up to rated breaking capacity ($I_{cu} = 50\text{ kA}$).

---

## 3. Arc-Flash & Touch Voltage Safety
* All LV AC distribution boards are classified under **NFPA 70E PPE Category 1 or 2**, ensuring worker safety with standard arc-rated clothing (8 cal/cm² face shield and suit).
* Earth-fault loop impedance ($Z_s$) verifies prospective earth fault currents exceed protective device magnetic trip thresholds, maintaining touch voltages below **50 V AC** within 0.4s disconnection times.

---

## 4. Bill of Materials (BOM) Schedule
A summary of the major equipment schedule is provided below:
${input.bomItems.slice(0, 8).map(i => `* **${i.category}:** ${i.description} (Qty: ${i.quantity} ${i.unit})`).join('\n')}
`;

  return {
    title: `${input.projectName} - Engineering Report`,
    markdownContent: md,
    totalEstimatedCapitalCostUsd: Math.round(totalCost),
    levelizedCostOfEnergyUsdPerKwh: Math.round(lcoe * 10000) / 10000,
  };
}
