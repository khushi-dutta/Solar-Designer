// =============================================================================
// Thunderstorm & Aerodynamic Uplift Engine — IS 875 (Part 3) & ASCE 7-22
// Computes live storm pressures, net uplift vs hold-down resistance, critical
// wind speed (V_crit) where panels lift off the roof, and rainfall dynamic loads.
// =============================================================================

import { terrainHeightFactorK2, riskCoefficientK1, netPressureCoefficient } from './StructuralDesignEngine';

export interface ThunderstormSimulationInput {
  basicWindSpeedMs: number;       // Current wind speed Vb (m/s)
  rainfallRateMmHr: number;       // Rainfall intensity (mm/hr)
  structureType: string;          // e.g. 'fixed_tilt_double', 'elevated_roof', 'flush_roof'
  tiltDeg: number;                // Tilt angle (degrees)
  tableAreaM2: number;            // Surface area of panel array (m2)
  deadWeightKN: number;           // Total dead weight of modules + rails (kN)
  numAnchors: number;             // Number of hold-down anchors / footings
  anchorPulloutCapacityKN: number;// Pullout resistance per anchor (kN)
  heightAboveGroundM: number;     // Building / roof height (m)
  terrainCategory: 1 | 2 | 3 | 4; // Terrain category
}

export interface ThunderstormSimulationResult {
  // Live Wind Parameters
  currentWindSpeedMs: number;
  currentWindSpeedKmh: number;
  designWindSpeedVzMs: number;
  designPressurePzPa: number;
  designPressureKPa: number;

  // Aerodynamic Forces
  netPressureCoeffCp: number;
  upliftForceKN: number;          // Total upward suction force on array (kN)
  lateralDragForceKN: number;     // Downwind lateral shear force (kN)

  // Hold-down & Resistance
  factoredDeadLoadKN: number;     // 0.9 * DeadWeight (IS 800 uplift combo)
  totalAnchorCapacityKN: number;  // Total anchor hold-down resistance
  totalHoldDownResistanceKN: number; // Factored DL + Anchors

  // Critical Failure Thresholds
  criticalWindSpeedMs: number;    // V_crit where Uplift >= Hold-down (m/s)
  criticalWindSpeedKmh: number;   // V_crit in km/h
  safetyFactorUplift: number;     // HoldDown / Uplift
  remainingCapacityKN: number;    // HoldDown - Uplift (>0 safe, <0 failure)

  // Rain / Storm Effects
  rainWaterLoadKN: number;        // Added water film / ponding weight during heavy rain
  rainAccumulationMm: number;     // Equivalent ponding depth

  // Status & Animation Stage
  status: 'SAFE' | 'WARNING_VIBRATION' | 'CRITICAL_DETACHED';
  statusMessage: string;
  detachmentProgress: number;     // 0 = grounded, 0..1 transition, 1 = fully airborne
}

/**
 * Calculates thunderstorm aerodynamic uplift, critical lift-off wind speed,
 * and failure state for a solar array.
 */
export function calculateThunderstormUplift(
  input: ThunderstormSimulationInput
): ThunderstormSimulationResult {
  const vb = Math.max(0.1, input.basicWindSpeedMs);
  const tilt = Math.max(0, Math.min(90, input.tiltDeg || 15));
  const area = Math.max(1, input.tableAreaM2 || 20);
  const height = Math.max(3, input.heightAboveGroundM || 10);
  const cat = input.terrainCategory || 2;

  // 1. Factors per IS 875 Part 3
  const k1 = riskCoefficientK1(vb, 50);
  const k2 = terrainHeightFactorK2(height, cat);
  const k3 = 1.0; // Topography factor
  const k4 = 1.15; // Cyclonic / Thunderstorm squall gust factor

  const vz = vb * k1 * k2 * k3 * k4;
  const pz = 0.6 * vz * vz; // N/m2 (Pa)

  // Net pressure coefficient (suction upward)
  const cpNet = Math.abs(netPressureCoefficient(tilt, input.structureType));

  // Uplift force in kN
  const upliftForceKN = (pz * cpNet * area) / 1000;

  // Drag force in kN
  const tiltRad = (tilt * Math.PI) / 180;
  const cDrag = 1.2 * Math.sin(tiltRad) + 0.2;
  const lateralDragForceKN = (pz * cDrag * area) / 1000;

  // Hold-Down resistance
  // Per IS 800 / IS 875 uplift load combination: 0.9 * DL + Anchor pullout
  const dl = Math.max(0.5, input.deadWeightKN || 2.5);
  const factoredDeadLoadKN = 0.9 * dl;
  const numAnchors = Math.max(2, input.numAnchors || 4);
  const pulloutPerAnchor = Math.max(0.5, input.anchorPulloutCapacityKN || 4.0);
  const totalAnchorCapacityKN = numAnchors * pulloutPerAnchor;

  // Rain Load calculation (computed before hold-down so it contributes as ballast)
  // Rain film / ponding water weight: water density = 1000 kg/m3 = 9.81 kN/m3
  // Rain rate in mm/hr -> estimated dynamic retention depth during storm (mm)
  const rainAccumulationMm = Math.min(25, (input.rainfallRateMmHr / 10) * Math.cos(tiltRad));
  const rainWaterLoadKN = (area * (rainAccumulationMm / 1000) * 9.81);

  // Total hold-down = factored dead load + anchors + rain water ballast
  const totalHoldDownResistanceKN = factoredDeadLoadKN + totalAnchorCapacityKN + rainWaterLoadKN;

  // Critical Wind Speed V_crit (m/s) where Uplift == TotalHoldDown
  // F_uplift = (0.6 * (V_crit * k1*k2*k3*k4)^2 * Cp * Area) / 1000 = R_hold
  // (V_crit * K)^2 = (R_hold * 1000) / (0.6 * Cp * Area)
  const kCombined = k1 * k2 * k3 * k4;
  const critVzSquared = (totalHoldDownResistanceKN * 1000) / (0.6 * Math.max(0.2, cpNet) * area);
  const critVz = Math.sqrt(Math.max(1, critVzSquared));
  const criticalWindSpeedMs = critVz / Math.max(0.1, kCombined);
  const criticalWindSpeedKmh = criticalWindSpeedMs * 3.6;

  // Safety factor against uplift
  const safetyFactorUplift = upliftForceKN > 0.001 ? totalHoldDownResistanceKN / upliftForceKN : 99.9;
  const remainingCapacityKN = totalHoldDownResistanceKN - upliftForceKN;

  // Status determination
  let status: 'SAFE' | 'WARNING_VIBRATION' | 'CRITICAL_DETACHED' = 'SAFE';
  let statusMessage = 'Structure stable. Aerodynamic uplift well within hold-down limits.';
  let detachmentProgress = 0;

  if (vb >= criticalWindSpeedMs) {
    status = 'CRITICAL_DETACHED';
    const overageRatio = (vb - criticalWindSpeedMs) / Math.max(1, criticalWindSpeedMs * 0.25);
    detachmentProgress = Math.min(1, Math.max(0.15, overageRatio));
    statusMessage = `⚠️ CRITICAL FAILURE: Wind speed (${(vb * 3.6).toFixed(0)} km/h) exceeds critical lift-off threshold (${criticalWindSpeedKmh.toFixed(0)} km/h)! Aerodynamic uplift (${upliftForceKN.toFixed(1)} kN) overcomes anchor hold-down (${totalHoldDownResistanceKN.toFixed(1)} kN). Structure detaching from roof!`;
  } else if (vb >= criticalWindSpeedMs * 0.75 || safetyFactorUplift <= 1.35) {
    status = 'WARNING_VIBRATION';
    statusMessage = `⚡ WARNING: High aerodynamic suction (${upliftForceKN.toFixed(1)} kN). Approaching critical lift-off at ${criticalWindSpeedMs.toFixed(1)} m/s (${criticalWindSpeedKmh.toFixed(0)} km/h). Severe frame vibration and bolt fatigue stress.`;
  }

  return {
    currentWindSpeedMs: vb,
    currentWindSpeedKmh: vb * 3.6,
    designWindSpeedVzMs: vz,
    designPressurePzPa: pz,
    designPressureKPa: pz / 1000,
    netPressureCoeffCp: cpNet,
    upliftForceKN,
    lateralDragForceKN,
    factoredDeadLoadKN,
    totalAnchorCapacityKN,
    totalHoldDownResistanceKN,
    criticalWindSpeedMs,
    criticalWindSpeedKmh,
    safetyFactorUplift,
    remainingCapacityKN,
    rainWaterLoadKN,
    rainAccumulationMm,
    status,
    statusMessage,
    detachmentProgress,
  };
}
