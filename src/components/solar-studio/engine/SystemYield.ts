// =============================================================================
// System Yield Aggregator
//
// Single source of truth for aggregating per-sub-array energy yield into a
// system-wide result (annual kWh, monthly breakdown, specific yield,
// performance ratio and energy offset).
//
// Both the Energy Calculation panel and the Right panel previously duplicated
// this loop, which led to subtle drift (e.g. one passing site albedo and the
// other not). Centralising it here guarantees every surface reports identical
// numbers and makes the calculation unit-testable in isolation.
// =============================================================================

import { calculateEnergyYield, indiaMonthlySoilingLossPct } from './EnergyYield';
import { computeExceedance, type ExceedanceResult } from './YieldUncertainty';
import type { DesignSubArray, ModuleSpec } from '../store/types';
import { calculateHourlyYield } from './HourlyYield';
import type { HourlyWeatherRecord } from './TMYImport';

/** Advanced energy-model toggles as stored on the design (see store energyOptions). */
export interface EnergyOptions {
  soilingEnabled: boolean;
  horizonElevationDeg: number;
  bifacialEnabled: boolean;
  bifacialityFactor: number;
}

/**
 * Translate the UI energy-option toggles into the SystemYield inputs. Keeps the
 * Energy panel and the Right-panel summary perfectly in sync.
 */
export function energyOptionsToYield(opts: EnergyOptions):
  Pick<SystemYieldInput, 'horizonProfile' | 'monthlySoilingLossPct' | 'bifacialityOverride'> {
  return {
    horizonProfile: opts.horizonElevationDeg > 0 ? [opts.horizonElevationDeg] : null,
    monthlySoilingLossPct: opts.soilingEnabled ? indiaMonthlySoilingLossPct() : null,
    bifacialityOverride: opts.bifacialEnabled ? opts.bifacialityFactor : null,
  };
}

export interface SystemYieldInput {
  subArrays: DesignSubArray[];
  /** Resolve a module spec by its id (typically `MODULE_DATABASE.find`). */
  getModuleSpec: (moduleSpecId: string) => ModuleSpec | undefined;
  latitude: number;
  /** Monthly clearness index (12 values) from the weather service, if available. */
  monthlyClearness?: number[] | null;
  /** Monthly-average ambient temperature (12 values) from the weather service. */
  monthlyTempC?: number[] | null;
  /** Annual-average ground albedo (0–1) from the weather service. */
  albedo?: number | null;
  /**
   * Per-module solar-access percentages (0–100), keyed by module id. Used to
   * derive each sub-array's average shading factor. Only applied when
   * `solarAccessRun` is true.
   */
  solarAccess?: Record<string, number>;
  solarAccessRun?: boolean;
  /** Site annual consumption (kWh/year) for the energy-offset figure. */
  annualConsumptionKwh?: number | null;
  /**
   * Total inverter AC capacity (kW) across the system. When provided, inverter
   * clipping is modelled: the AC limit is allocated to each sub-array in
   * proportion to its DC capacity. When omitted/null, the yield is DC-side only.
   */
  totalInverterAcKw?: number | null;
  /**
   * Far-horizon obstruction elevations (deg) in N azimuth bins from north.
   * Applied as beam (far) shading to every sub-array. Optional.
   */
  horizonProfile?: number[] | null;
  /**
   * Monthly soiling loss (%, 12 values). Applied to every sub-array. When set,
   * the bundled system loss should exclude soiling. Optional.
   */
  monthlySoilingLossPct?: number[] | null;
  /**
   * When set, overrides every module's datasheet bifaciality (used by the UI
   * "treat modules as bifacial" toggle). Null/undefined → use the spec value.
   */
  bifacialityOverride?: number | null;
  /**
   * True when the yield is driven by an imported measured/TMY resource dataset
   * (tightens the resource uncertainty terms for the P50/P90 band). Defaults to
   * false (satellite climatology).
   */
  measuredResource?: boolean;
  /** Retained TMY rows; when present, selects the full hourly engine. */
  hourlyWeather?: HourlyWeatherRecord[] | null;
}

export interface SystemYieldResult {
  /** Total year-1 AC generation (kWh). */
  annualKwh: number;
  /** 12 monthly generation values (kWh). */
  monthlyKwh: number[];
  /** Total lifetime generation across the modelled years (kWh). */
  lifetimeGeneration: number;
  /** Installed DC capacity (kWp). */
  totalKw: number;
  /** Specific yield (kWh/kWp/year). 0 when no capacity. */
  specificYield: number;
  /** Performance ratio (0–1). 0 when no reference yield. */
  performanceRatio: number;
  /** System-wide inverter clipping loss (%). 0 when no inverter limit supplied. */
  clippingLossPct: number;
  /**
   * Energy offset (%) = annual generation ÷ annual consumption. `null` when no
   * consumption has been entered, so callers can show "—" instead of a guess.
   */
  energyOffsetPct: number | null;
  /**
   * P50/P75/P90/P99 exceedance band for the year-1 annual generation. The P50
   * equals `annualKwh`. Uses a tighter uncertainty budget when the resource is
   * an imported measured/TMY dataset.
   */
  exceedance: ExceedanceResult;
  model: 'hourly-8760' | 'monthly-representative';
  simulatedHours: number;
  inverterLossPct: number;
  temperatureLossPct: number;
}

/**
 * Compute the average shading factor (0–1) for a sub-array from per-module
 * solar-access percentages. Returns 1 (no shading) when access hasn't been run
 * or no module has a value yet.
 */
export function subArrayShadingFactor(
  sa: DesignSubArray,
  solarAccess: Record<string, number> | undefined,
  solarAccessRun: boolean | undefined,
): number {
  if (!solarAccessRun || !solarAccess) return 1;
  let sum = 0;
  let n = 0;
  for (const mod of sa.modules) {
    const pct = solarAccess[mod.id];
    if (pct !== undefined) { sum += pct; n++; }
  }
  return n > 0 ? (sum / n) / 100 : 1;
}

/**
 * Aggregate energy yield across all sub-arrays into a single system result.
 * This is the canonical calculation used by every energy-reporting surface.
 */
export function aggregateSystemYield(input: SystemYieldInput): SystemYieldResult {
  const {
    subArrays,
    getModuleSpec,
    latitude,
    monthlyClearness,
    monthlyTempC,
    albedo,
    solarAccess,
    solarAccessRun,
    annualConsumptionKwh,
    totalInverterAcKw,
    horizonProfile,
    monthlySoilingLossPct,
    bifacialityOverride,
    measuredResource,
    hourlyWeather,
  } = input;

  let annualKwh = 0;
  let totalKw = 0;
  let lifetimeGeneration = 0;
  let poaWeightedSum = 0; // Σ(POA_annual × kWp) → reference yield for PR
  let unclippedAnnualKwh = 0; // Σ DC-side annual before clipping (for system clip %)
  const monthlyKwh = new Array(12).fill(0);
  const useHourly = !!hourlyWeather && hourlyWeather.length >= 4000;
  let inverterLossWeighted = 0;
  let temperatureLossWeighted = 0;

  // Total system DC capacity is needed up front to allocate the inverter AC
  // limit across sub-arrays in proportion to their DC size.
  const systemDcKw = subArrays.reduce((sum, sa) => {
    const spec = getModuleSpec(sa.moduleSpecId);
    return spec ? sum + (sa.modules.length * spec.wattage) / 1000 : sum;
  }, 0);

  for (const sa of subArrays) {
    const spec = getModuleSpec(sa.moduleSpecId);
    if (!spec || sa.modules.length === 0) continue;

    const shadingFactor = subArrayShadingFactor(sa, solarAccess, solarAccessRun);
    const saKw = (sa.modules.length * spec.wattage) / 1000;

    // Allocate this sub-array's share of the inverter AC limit by DC capacity.
    const saInverterAcKw = (totalInverterAcKw && systemDcKw > 0)
      ? totalInverterAcKw * (saKw / systemDcKw)
      : undefined;

    const common = {
      panelCount: sa.modules.length,
      moduleWattage: spec.wattage,
      latitude,
      tiltDeg: sa.tilt,
      azimuthDeg: sa.azimuth,
      shadingFactor,
      monthlyClearness: monthlyClearness ?? undefined,
      monthlyTempC: monthlyTempC ?? undefined,
      albedo: albedo ?? undefined,
      tempCoeffPmax: spec.tempCoeffPmax,
      noct: spec.noct,
      inverterAcKw: saInverterAcKw,
      // Bifacial rear gain from the module datasheet; clearance from the mount
      // height. Far-horizon shading and soiling are system-wide.
      bifacialityFactor: bifacialityOverride ?? spec.bifacialityFactor,
      bifacialClearanceM: sa.mountHeight || undefined,
      horizonProfile: horizonProfile ?? undefined,
      monthlySoilingLossPct: monthlySoilingLossPct ?? undefined,
      structureType: sa.mountingConfig?.structureType || 'fixed_tilt_double',
      groundCoverageRatio: sa.mountingConfig?.groundCoverageRatio ?? 0.5,
    };
    const r = useHourly
      ? calculateHourlyYield({
          ...common,
          weather: hourlyWeather!,
          systemLosses: 0.10,
        })
      : calculateEnergyYield(common);

    annualKwh += r.annualKwh;
    totalKw += saKw;
    lifetimeGeneration += r.lifetimeGeneration;
    poaWeightedSum += r.poaAnnualKwhPerM2 * saKw;
    if ('inverterLossPct' in r) inverterLossWeighted += r.inverterLossPct * r.annualKwh;
    if ('temperatureLossPct' in r) temperatureLossWeighted += r.temperatureLossPct * r.annualKwh;
    // Reconstruct the unclipped DC-side annual for this sub-array.
    unclippedAnnualKwh += r.clippingLossPct > 0
      ? r.annualKwh / (1 - r.clippingLossPct / 100)
      : r.annualKwh;
    for (let i = 0; i < 12; i++) monthlyKwh[i] += r.monthlyKwh[i];
  }

  const specificYield = totalKw > 0 ? Math.round(annualKwh / totalKw) : 0;

  // Performance ratio = actual ÷ reference yield. POA (kWh/m²) equals the
  // reference yield in kWh/kWp at the 1 kW/m² STC reference, so the system PR
  // is annualKwh / Σ(POA × kWp).
  const performanceRatio = poaWeightedSum > 0 ? annualKwh / poaWeightedSum : 0;

  const consumption = annualConsumptionKwh ?? 0;
  const energyOffsetPct = consumption > 0
    ? Math.round((annualKwh / consumption) * 100)
    : null;

  const clippingLossPct = unclippedAnnualKwh > 0
    ? Math.round((1 - annualKwh / unclippedAnnualKwh) * 1000) / 10
    : 0;

  const exceedance = computeExceedance(annualKwh, !!measuredResource);

  return {
    annualKwh,
    monthlyKwh,
    lifetimeGeneration,
    totalKw,
    specificYield,
    performanceRatio,
    clippingLossPct,
    energyOffsetPct,
    exceedance,
    model: useHourly ? 'hourly-8760' : 'monthly-representative',
    simulatedHours: useHourly ? hourlyWeather!.length : 12,
    inverterLossPct: annualKwh > 0 ? inverterLossWeighted / annualKwh : 0,
    temperatureLossPct: annualKwh > 0 ? temperatureLossWeighted / annualKwh : 0,
  };
}
