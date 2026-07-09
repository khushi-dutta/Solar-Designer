import { describe, it, expect } from 'vitest';
import { calculateThunderstormUplift } from '../ThunderstormAeroEngine';

describe('ThunderstormAeroEngine — IS 875 Part 3 Uplift & Critical Lift-off Analysis', () => {
  it('calculates Vz, pz, hold-down resistance (incl. rain ballast), and identifies SAFE status at moderate wind speeds', () => {
    const res = calculateThunderstormUplift({
      basicWindSpeedMs: 15,
      rainfallRateMmHr: 30,
      structureType: 'fixed_tilt_double',
      tiltDeg: 15,
      tableAreaM2: 40,
      deadWeightKN: 5.0,
      numAnchors: 4,
      anchorPulloutCapacityKN: 4.5,
      heightAboveGroundM: 10,
      terrainCategory: 2,
    });

    expect(res.currentWindSpeedMs).toBe(15);
    expect(res.designWindSpeedVzMs).toBeGreaterThan(15);
    expect(res.designPressurePzPa).toBeGreaterThan(0);
    // Hold-down now includes rain ballast: 0.9*DL + anchors + rainWaterLoad
    const expectedBase = 0.9 * 5.0 + 4 * 4.5;
    expect(res.totalHoldDownResistanceKN).toBeGreaterThan(expectedBase);
    expect(res.rainWaterLoadKN).toBeGreaterThan(0);
    expect(res.totalHoldDownResistanceKN).toBeCloseTo(expectedBase + res.rainWaterLoadKN, 2);
    expect(res.status).toBe('SAFE');
    expect(res.detachmentProgress).toBe(0);
  });

  it('with zero rain, hold-down equals 0.9*DL + anchors exactly', () => {
    const res = calculateThunderstormUplift({
      basicWindSpeedMs: 10,
      rainfallRateMmHr: 0,
      structureType: 'fixed_tilt_double',
      tiltDeg: 15,
      tableAreaM2: 40,
      deadWeightKN: 5.0,
      numAnchors: 4,
      anchorPulloutCapacityKN: 4.5,
      heightAboveGroundM: 10,
      terrainCategory: 2,
    });

    expect(res.rainWaterLoadKN).toBe(0);
    expect(res.totalHoldDownResistanceKN).toBeCloseTo(0.9 * 5.0 + 4 * 4.5, 6);
  });

  it('calculates CRITICAL_DETACHED status when wind speed exceeds critical lift-off threshold V_crit', () => {
    // First find critical wind speed (no rain — clean baseline)
    const safeRes = calculateThunderstormUplift({
      basicWindSpeedMs: 10,
      rainfallRateMmHr: 0,
      structureType: 'fixed_tilt_double',
      tiltDeg: 20,
      tableAreaM2: 50,
      deadWeightKN: 3.0,
      numAnchors: 4,
      anchorPulloutCapacityKN: 3.0,
      heightAboveGroundM: 10,
      terrainCategory: 2,
    });

    const vCrit = safeRes.criticalWindSpeedMs;
    expect(vCrit).toBeGreaterThan(10);

    // Now test above critical wind speed (with rain — rain adds ballast but not enough)
    const detachedRes = calculateThunderstormUplift({
      basicWindSpeedMs: vCrit + 10,
      rainfallRateMmHr: 50,
      structureType: 'fixed_tilt_double',
      tiltDeg: 20,
      tableAreaM2: 50,
      deadWeightKN: 3.0,
      numAnchors: 4,
      anchorPulloutCapacityKN: 3.0,
      heightAboveGroundM: 10,
      terrainCategory: 2,
    });

    expect(detachedRes.status).toBe('CRITICAL_DETACHED');
    expect(detachedRes.safetyFactorUplift).toBeLessThan(1.0);
    expect(detachedRes.detachmentProgress).toBeGreaterThan(0);
    expect(detachedRes.statusMessage).toContain('CRITICAL FAILURE');
  });

  it('rain ballast raises V_crit compared to dry conditions', () => {
    const dryRes = calculateThunderstormUplift({
      basicWindSpeedMs: 20,
      rainfallRateMmHr: 0,
      structureType: 'flush_roof',
      tiltDeg: 10,
      tableAreaM2: 30,
      deadWeightKN: 4.0,
      numAnchors: 4,
      anchorPulloutCapacityKN: 5.0,
      heightAboveGroundM: 10,
      terrainCategory: 2,
    });

    const wetRes = calculateThunderstormUplift({
      basicWindSpeedMs: 20,
      rainfallRateMmHr: 100,
      structureType: 'flush_roof',
      tiltDeg: 10,
      tableAreaM2: 30,
      deadWeightKN: 4.0,
      numAnchors: 4,
      anchorPulloutCapacityKN: 5.0,
      heightAboveGroundM: 10,
      terrainCategory: 2,
    });

    expect(wetRes.rainAccumulationMm).toBeGreaterThan(0);
    expect(wetRes.rainWaterLoadKN).toBeGreaterThan(0);
    // Rain adds ballast → higher hold-down → higher V_crit
    expect(wetRes.criticalWindSpeedMs).toBeGreaterThan(dryRes.criticalWindSpeedMs);
    expect(wetRes.totalHoldDownResistanceKN).toBeGreaterThan(dryRes.totalHoldDownResistanceKN);
  });
});
