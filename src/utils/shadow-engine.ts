
// =============================================================================
// Shadow Geometry Utilities
//
// Sun position is delegated to the single canonical engine
// `calculateSolarPosition` (SunCalc) in solar-calculations.ts, so this module,
// the Sun-Path panel and the SunPathEngine heatmap all share one astronomy
// model. Only the point-in-shadow ray test is local.
//
// NOTE: the previous `runAnnualShadingAnalysis` annual-shading engine (and its
// helpers `castPanelRowShadow`, `shadowFreeRowPitchM`, `getPanelSamplePoints`,
// `applyShading`) was a SECOND, UI-unused shading methodology that sampled
// differently from the live energy-weighted worker (ShadingEngine.worker.ts).
// It has been removed; the live worker is the single shading engine. Row
// spacing has one canonical source: `geometry.shadowFreeRowSpacing`.
// =============================================================================

import { calculateSolarPosition } from './solar-calculations';

// ─── Core Types ───────────────────────────────────────────────────────────────

export interface SunPosition {
  elevation: number;    // degrees above horizon (negative = below)
  azimuth: number;      // degrees from North, clockwise (0=N, 90=E, 180=S, 270=W)
  isAboveHorizon: boolean;
}

export interface Point3D { x: number; y: number; z: number; }
export interface Point2D { x: number; y: number; }

export interface Obstruction3D {
  /** Polygon footprint in meters relative to scene origin */
  basePolygon: Point2D[];
  heightM: number;
  label?: string;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const DEG = Math.PI / 180;
const INDIA_TZ = 5.5;

// ─── Date Helpers ─────────────────────────────────────────────────────────────

export function getDayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  const diff = date.getTime() - start.getTime();
  return Math.floor(diff / 86400000);
}

// ─── Sun Position (delegated to the canonical SunCalc engine) ─────────────────

/**
 * Sun position for a local wall-clock time at the site. Thin wrapper over the
 * single canonical `calculateSolarPosition` (SunCalc) so every part of the app
 * shares one astronomy model. Output shape (elevation/azimuth 0=N CW /
 * isAboveHorizon) is preserved for existing callers.
 */
export function getSunPosition(input: {
  date: Date;
  lat: number;
  lng: number;
  timezone?: number;  // hours east of UTC at the site (e.g. IST = 5.5)
  clockHour?: number; // decimal hour of day in local clock time
}): SunPosition {
  const { date, lat, lng, timezone = INDIA_TZ } = input;
  const clockHour = input.clockHour ?? (date.getHours() + date.getMinutes() / 60);
  const hourInt = Math.floor(clockHour);
  const minute = Math.round((clockHour - hourInt) * 60);

  const sp = calculateSolarPosition(
    lat,
    lng,
    date.getDate(),
    date.getMonth() + 1,
    hourInt,
    minute,
    timezone * 60,        // hours → minutes east of UTC
    date.getFullYear(),
  );

  return {
    elevation: sp.elevation,
    azimuth: sp.azimuth,
    isAboveHorizon: sp.elevation > 0,
  };
}

// ─── 3D Ray-AABB Intersection ─────────────────────────────────────────────────

interface AABB { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; }

function polygonToAABB(polygon: Point2D[], heightM: number): AABB {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of polygon) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.y); // y in 2D = z in 3D (south axis)
    maxZ = Math.max(maxZ, p.y);
  }
  return { minX, maxX, minY: 0, maxY: heightM, minZ, maxZ };
}

/**
 * Slab-method ray-AABB intersection (Smits' algorithm).
 * Ray: origin + t*direction for t > 0 hits the box.
 */
function rayHitsAABB(
  ox: number, oy: number, oz: number,  // ray origin
  dx: number, dy: number, dz: number,  // ray direction (toward sun)
  box: AABB
): boolean {
  const invDx = dx === 0 ? Infinity : 1 / dx;
  const invDy = dy === 0 ? Infinity : 1 / dy;
  const invDz = dz === 0 ? Infinity : 1 / dz;

  const tx1 = (box.minX - ox) * invDx;
  const tx2 = (box.maxX - ox) * invDx;
  const tmin1 = Math.min(tx1, tx2), tmax1 = Math.max(tx1, tx2);

  const ty1 = (box.minY - oy) * invDy;
  const ty2 = (box.maxY - oy) * invDy;
  const tmin2 = Math.min(ty1, ty2), tmax2 = Math.max(ty1, ty2);

  const tz1 = (box.minZ - oz) * invDz;
  const tz2 = (box.maxZ - oz) * invDz;
  const tmin3 = Math.min(tz1, tz2), tmax3 = Math.max(tz1, tz2);

  const tmin = Math.max(tmin1, tmin2, tmin3);
  const tmax = Math.min(tmax1, tmax2, tmax3);

  // tmax > tmin AND hit is in front of origin (t > 0.1 to avoid self-intersection)
  return tmax > tmin && tmax > 0.1;
}

/**
 * Check if a 3D point is shaded by any obstruction given the sun direction.
 * Uses ray-AABB intersection for O(n) speed.
 */
export function isPointShaded(input: {
  point: Point3D;
  obstructions: Obstruction3D[];
  sunPosition: SunPosition;
}): boolean {
  const { point, obstructions, sunPosition } = input;
  if (!sunPosition.isAboveHorizon) return true; // Night

  const elRad = sunPosition.elevation * DEG;
  const azRad = sunPosition.azimuth * DEG;

  // Sun direction vector (normalized, pointing toward the sun)
  // Convention: x=east, y=up, z=south. Azimuth is 0=N, clockwise (90=E).
  // East component must be +sin(az) so a sun in the east (az=90) gives +x.
  // (This matches SunPathEngine.shadeDirection, which the worker uses.)
  const dx = Math.cos(elRad) * Math.sin(azRad);   // east component
  const dy = Math.sin(elRad);                       // up component
  const dz = -Math.cos(elRad) * Math.cos(azRad);  // south component

  for (const obs of obstructions) {
    const box = polygonToAABB(obs.basePolygon, obs.heightM);
    if (rayHitsAABB(point.x, point.y, point.z, dx, dy, dz, box)) {
      return true;
    }
  }
  return false;
}
