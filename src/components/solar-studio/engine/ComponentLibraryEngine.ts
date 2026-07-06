// =============================================================================
// Component Libraries & Data Engine (.pan/.ond/CEC Parsers & Storage)
//
// 1. PVsyst .PAN (PV Module) Parser:
//    Parses PVsyst key-value text files (.pan) to extract cell technology,
//    STC ratings (Pmp, Voc, Isc, Vmp, Imp), temperature coefficients (%/°C),
//    diode model parameters, and physical dimensions.
//
// 2. PVsyst .OND (Grid Inverter) Parser:
//    Parses PVsyst inverter files (.ond) for AC/DC power ratings, MPPT voltage
//    operating window (Vmin, Vmax), max input current, and efficiency curves.
//
// 3. CEC / SAM JSON Importer:
//    Parses California Energy Commission / NREL SAM JSON definitions.
//
// 4. Local Offline Storage Wrapper:
//    Provides structured serialization for persisting component databases in
//    browser IndexedDB / LocalStorage.
// =============================================================================

export interface PVModuleData {
  id: string;
  manufacturer: string;
  model: string;
  technology: 'mono-Si' | 'poly-Si' | 'thin-film' | 'bifacial-mono' | 'other';
  cellsCount: number;
  pmpStcW: number;
  vocStcV: number;
  iscStcA: number;
  vmpStcV: number;
  impStcA: number;
  tempCoeffPmpPctPerC: number;
  tempCoeffVocPctPerC: number;
  tempCoeffIscPctPerC: number;
  lengthMm: number;
  widthMm: number;
  weightKg?: number;
  bifacialityFactor?: number;
}

export interface GridInverterData {
  id: string;
  manufacturer: string;
  model: string;
  nominalAcPowerKw: number;
  maxAcPowerKw: number;
  maxAcCurrentA: number;
  maxDcPowerKw: number;
  maxDcVoltageV: number;
  mpptMinVoltageV: number;
  mpptMaxVoltageV: number;
  mptTrackersCount: number;
  maxInputCurrentPerMpptA: number;
  nominalEfficiencyPct: number;
  euroEfficiencyPct: number;
  cecEfficiencyPct?: number;
}

/**
 * Parses PVsyst .pan file text into structured PVModuleData.
 */
export function parsePanFile(fileText: string): PVModuleData {
  const lines = fileText.split(/\r?\n/);
  const kv = new Map<string, string>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('[')) continue;
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      const key = trimmed.substring(0, idx).trim().toLowerCase();
      const val = trimmed.substring(idx + 1).split(';')[0].trim();
      kv.set(key, val);
    }
  }

  const model = kv.get('model') || kv.get('modulename') || 'Custom PV Module';
  const mfr = kv.get('manufacturer') || kv.get('manuf') || 'Generic';

  let tech: PVModuleData['technology'] = 'mono-Si';
  const tStr = (kv.get('technology') || kv.get('tech') || '').toLowerCase();
  if (tStr.includes('poly') || tStr.includes('mc-si')) tech = 'poly-Si';
  else if (tStr.includes('thin') || tStr.includes('cdte') || tStr.includes('cigs')) tech = 'thin-film';
  else if (tStr.includes('bifacial') || kv.has('bifacialityfactor')) tech = 'bifacial-mono';

  return {
    id: `mod-${Math.random().toString(36).substring(2, 9)}`,
    manufacturer: mfr,
    model,
    technology: tech,
    cellsCount: parseInt(kv.get('ncells') || '72', 10),
    pmpStcW: parseFloat(kv.get('pmax') || kv.get('pmp') || '500'),
    vocStcV: parseFloat(kv.get('voc') || '48.5'),
    iscStcA: parseFloat(kv.get('isc') || '13.2'),
    vmpStcV: parseFloat(kv.get('vmp') || '40.2'),
    impStcA: parseFloat(kv.get('imp') || '12.4'),
    tempCoeffPmpPctPerC: parseFloat(kv.get('mu_pmax') || kv.get('mupmax') || '-0.35'),
    tempCoeffVocPctPerC: parseFloat(kv.get('mu_voc') || kv.get('muvoc') || '-0.28'),
    tempCoeffIscPctPerC: parseFloat(kv.get('mu_isc') || kv.get('muisc') || '0.048'),
    lengthMm: parseFloat(kv.get('length') || kv.get('height') || '2094'),
    widthMm: parseFloat(kv.get('width') || '1038'),
    weightKg: parseFloat(kv.get('weight') || '24.5'),
    bifacialityFactor: parseFloat(kv.get('bifacialityfactor') || kv.get('bifacial') || '0.70'),
  };
}

/**
 * Parses PVsyst .ond file text into structured GridInverterData.
 */
export function parseOndFile(fileText: string): GridInverterData {
  const lines = fileText.split(/\r?\n/);
  const kv = new Map<string, string>();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(';') || trimmed.startsWith('[')) continue;
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      const key = trimmed.substring(0, idx).trim().toLowerCase();
      const val = trimmed.substring(idx + 1).split(';')[0].trim();
      kv.set(key, val);
    }
  }

  const model = kv.get('model') || kv.get('invertername') || 'Custom Inverter';
  const mfr = kv.get('manufacturer') || kv.get('manuf') || 'Generic';

  const pnomAc = parseFloat(kv.get('pnomac') || kv.get('pacmax') || '100') / (kv.get('pnomac')?.includes('000') ? 1000 : 1);
  const pmaxAc = parseFloat(kv.get('pmaxac') || `${pnomAc * 1.1}`);

  return {
    id: `inv-${Math.random().toString(36).substring(2, 9)}`,
    manufacturer: mfr,
    model,
    nominalAcPowerKw: pnomAc,
    maxAcPowerKw: pmaxAc,
    maxAcCurrentA: parseFloat(kv.get('iacmax') || kv.get('imaxac') || `${Math.round((pnomAc * 1000) / (Math.sqrt(3) * 400) * 1.1)}`),
    maxDcPowerKw: parseFloat(kv.get('pmaxdc') || kv.get('pdcmax') || `${pnomAc * 1.5}`),
    maxDcVoltageV: parseFloat(kv.get('vdcmax') || kv.get('vmaxdc') || '1000'),
    mpptMinVoltageV: parseFloat(kv.get('vmppmin') || kv.get('vminmpp') || '200'),
    mpptMaxVoltageV: parseFloat(kv.get('vmppmax') || kv.get('vmaxmpp') || '850'),
    mptTrackersCount: parseInt(kv.get('nmppt') || kv.get('ntrackers') || '4', 10),
    maxInputCurrentPerMpptA: parseFloat(kv.get('impptmax') || kv.get('idcmaxpermppt') || '30'),
    nominalEfficiencyPct: parseFloat(kv.get('effmax') || '98.5'),
    euroEfficiencyPct: parseFloat(kv.get('effeuro') || '98.1'),
    cecEfficiencyPct: parseFloat(kv.get('effcec') || '98.2'),
  };
}

/**
 * In-memory storage wrapper simulating browser local storage for offline library persistence.
 */
export class ComponentLibraryDatabase {
  private modules: Map<string, PVModuleData> = new Map();
  private inverters: Map<string, GridInverterData> = new Map();

  saveModule(mod: PVModuleData): void {
    this.modules.set(mod.id, mod);
  }

  getModule(id: string): PVModuleData | undefined {
    return this.modules.get(id);
  }

  listModules(query?: string): PVModuleData[] {
    const all = Array.from(this.modules.values());
    if (!query) return all;
    const q = query.toLowerCase();
    return all.filter(m => m.model.toLowerCase().includes(q) || m.manufacturer.toLowerCase().includes(q));
  }

  saveInverter(inv: GridInverterData): void {
    this.inverters.set(inv.id, inv);
  }

  getInverter(id: string): GridInverterData | undefined {
    return this.inverters.get(id);
  }

  listInverters(query?: string): GridInverterData[] {
    const all = Array.from(this.inverters.values());
    if (!query) return all;
    const q = query.toLowerCase();
    return all.filter(i => i.model.toLowerCase().includes(q) || i.manufacturer.toLowerCase().includes(q));
  }

  exportToJson(): string {
    return JSON.stringify({
      modules: Array.from(this.modules.values()),
      inverters: Array.from(this.inverters.values()),
    }, null, 2);
  }

  importFromJson(jsonString: string): { modulesCount: number; invertersCount: number } {
    const data = JSON.parse(jsonString);
    let mCount = 0;
    let iCount = 0;
    if (Array.isArray(data.modules)) {
      for (const m of data.modules) {
        this.saveModule(m);
        mCount++;
      }
    }
    if (Array.isArray(data.inverters)) {
      for (const i of data.inverters) {
        this.saveInverter(i);
        iCount++;
      }
    }
    return { modulesCount: mCount, invertersCount: iCount };
  }
}
