// =============================================================================
// Mounting Structure Engine — pure TypeScript structural geometry + BOM
// =============================================================================

import type {
  BOMItem,
  DesignSubArray,
  FoundationDescriptor,
  ModuleSpec,
  MountingConfig,
  MountingStructureType,
  StructuralAssembly,
  StructuralMaterial,
  StructuralMember,
  StructuralMemberType,
} from '../store/types';
import { DEFAULT_MOUNTING_CONFIGS } from '../store/types';

import type { ProfileConfig } from '../store/types';
import { DEFAULT_COMPONENT_CONFIG, getProfileWidthHeight, MATERIAL_DENSITIES_KG_M3 } from './StandardPresets';
import { resolveWindZone, type WindZone } from './IndiaWindZones';


const DEG = Math.PI / 180;

export interface StructureGenerationInput {
  subArray: DesignSubArray;
  moduleSpec: ModuleSpec;
  pxPerMeter: number;
  baseElevationM?: number;
  /** Site latitude (deg). When provided, the IS 875 wind zone/speed is resolved
   *  from the real location instead of the generic default. */
  siteLat?: number;
  /** Site longitude (deg). See siteLat. */
  siteLng?: number;
}

type Vec3 = [number, number, number];

interface AssemblyDraft {
  members: StructuralMember[];
  foundations: FoundationDescriptor[];
}



const MEMBER_LABELS: Record<StructuralMemberType, string> = {
  column: 'Vertical support posts',
  rail: 'Module support rails',
  rafter: 'Tilt rafters',
  purlin: 'Longitudinal purlins',
  brace: 'Diagonal bracing',
  torque_tube: 'Tracker torque tube',
  clamp: 'Module clamps',
  foundation: 'Foundation hardware',
  ballast: 'Concrete ballast blocks',
  l_foot: 'Roof L-feet',
  bearing: 'Tracker bearings',
  drive_unit: 'Tracker drive unit',
  crossbeam: 'Crossbeams',
};

export function resolveMountingConfig(
  subArray: DesignSubArray,
  site?: { lat?: number; lng?: number },
): MountingConfig {
  const structureType = subArray.mountingConfig?.structureType
    ?? structureTypeFromTemplate(subArray.templateType);
  const defaults = DEFAULT_MOUNTING_CONFIGS[structureType];

  // Resolve the real IS 875 wind zone/speed from the site coordinates when
  // available. This replaces the previous hardcoded "Zone IV / Delhi" default so
  // the design is correct anywhere in India.
  const siteWind = (site && typeof site.lat === 'number' && typeof site.lng === 'number')
    ? resolveWindZone(site.lat, site.lng)
    : null;

  const config: MountingConfig = {
    structureType,
    tilt: subArray.tilt,
    azimuth: subArray.azimuth,
    groundClearanceM: subArray.mountHeight || defaults.groundClearanceM || 0.2,
    legSpacingM: defaults.legSpacingM || 2,
    tableWidthM: 0,
    tableHeightM: 0,
    foundationType: defaults.foundationType || 'pile',
    foundationDepthM: defaults.foundationDepthM || 0,
    columnSectionMm: defaults.columnSectionMm || 80,
    railSectionW: defaults.railSectionW || 50,
    railSectionH: defaults.railSectionH || 35,
    bracingEnabled: defaults.bracingEnabled ?? false,
    material: defaults.material || 'steel_galv',
    windZone: siteWind?.windZone ?? defaults.windZone ?? 'IV',
    basicWindSpeedMs: siteWind?.basicWindSpeedMs,
    snowLoadKPa: defaults.snowLoadKPa || 0.75,
    ewTiltDeg: defaults.ewTiltDeg ?? 10,
    trackerRotationDeg: defaults.trackerRotationDeg ?? 0,
    driveAisleWidthM: defaults.driveAisleWidthM ?? 1,
    ...subArray.mountingConfig,
  };

  // Ensure basicWindSpeedMs is consistent with the (possibly user-overridden)
  // wind zone if no explicit speed has been resolved/stored.
  if (config.basicWindSpeedMs === undefined) {
    config.basicWindSpeedMs = BASIC_WIND_SPEED_BY_ZONE[config.windZone];
  }

  // IS 875 high-wind reinforcement: brace and up-size for Zone IV and above
  // (Vb ≥ 47 m/s), covering Delhi/plains as well as the cyclone-prone coasts.
  if (config.basicWindSpeedMs >= 47) {
    if (['elevated_roof', 'fixed_tilt_single', 'fixed_tilt_double', 'east_west', 'sat_single_axis'].includes(config.structureType)) {
      config.bracingEnabled = true;
    }
    if (config.structureType === 'elevated_roof' && config.columnSectionMm < 80) {
      config.columnSectionMm = 80;
    }
  }

  return config;
}

/** IS 875 basic wind speed (m/s) representative of each wind zone. */
const BASIC_WIND_SPEED_BY_ZONE: Record<WindZone, number> = {
  I: 33, II: 39, III: 44, IV: 47, V: 50, VI: 55,
};

export function generateStructure(input: StructureGenerationInput): StructuralAssembly {
  const site = (typeof input.siteLat === 'number' && typeof input.siteLng === 'number')
    ? { lat: input.siteLat, lng: input.siteLng }
    : undefined;
  const config = resolveMountingConfig(input.subArray, site);

  // IS 875 Wind Load Validation (Dynamic Structural Sizing).
  // Use the site's real basic wind speed Vb (m/s) instead of a fixed value.
  const tableArea = input.subArray.modules.length * (input.moduleSpec.lengthMm/1000) * (input.moduleSpec.widthMm/1000);
  const Vz = config.basicWindSpeedMs ?? BASIC_WIND_SPEED_BY_ZONE[config.windZone];
  const pz = 0.6 * Vz * Vz; // Design wind pressure in Pa (N/m2)
  const windForceKN = (pz * tableArea * 1.3) / 1000; // 1.3 is net pressure coefficient Cp
  const overturningMomentKNm = windForceKN * (config.groundClearanceM + (input.moduleSpec.lengthMm/2000));
  
  if (overturningMomentKNm > 50) {
      config.columnSectionMm = Math.max(config.columnSectionMm, 100);
      config.bracingEnabled = true;
      config.foundationDepthM = Math.max(config.foundationDepthM, 1.2);
  } else if (overturningMomentKNm > 20) {
      config.columnSectionMm = Math.max(config.columnSectionMm, 80);
      config.bracingEnabled = true;
      config.foundationDepthM = Math.max(config.foundationDepthM, 0.8);
  }

  const draft = (() => {
    switch (config.structureType) {
      case 'flush_roof':
        return generateFlushRooftop(input, config);
      case 'elevated_roof':
        return generateElevatedRooftop(input, config);
      case 'fixed_tilt_single':
        return generateFixedTiltSingle(input, config);
      case 'fixed_tilt_double':
        return generateFixedTiltDouble(input, config);
      case 'east_west':
        return generateEastWest(input, config);
      case 'ballasted_roof':
        return generateBallasted(input, config);
      case 'sat_single_axis':
        return generateSingleAxisTracker(input, config);
      default:
        return generateFlushRooftop(input, config);
    }
  })();

  return {
    ...draft,
    bom: generateBOM(draft, input.subArray, config),
  };
}

export function generateFlushRooftop(input: StructureGenerationInput, config = resolveMountingConfig(input.subArray)): AssemblyDraft {
  const ctx = makeContext(input, config);
  const members: StructuralMember[] = [];
  const foundations: FoundationDescriptor[] = [];

  for (const table of ctx.tables) {
    addRailPair(members, table, ctx, 0.15, 0.85, 'aluminum');
    addFoundationLine(members, foundations, table, ctx, 'l_foot', 0.18);
    addClamps(members, table, ctx);
  }

  return { members, foundations };
}

export function generateElevatedRooftop(input: StructureGenerationInput, config = resolveMountingConfig(input.subArray)): AssemblyDraft {
  const ctx = makeContext(input, config);
  const members: StructuralMember[] = [];
  const foundations: FoundationDescriptor[] = [];

  for (const table of ctx.tables) {
    const frontZ = supportEdgeZ(table, -1);
    const backZ = supportEdgeZ(table, 1);
    for (const x of supportXs(table, ctx.config.legSpacingM)) {
      const frontBase = localToWorld(table, [x, ctx.baseY, frontZ]);
      const backBase = localToWorld(table, [x, ctx.baseY, backZ]);
      const frontTop = localToWorld(table, [x, table.planeYAt(frontZ) - 0.05, frontZ]);
      const backTop = localToWorld(table, [x, table.planeYAt(backZ) - 0.05, backZ]);
      members.push(member('column', frontBase, frontTop, ctx.profiles.column || ctx.profiles.rail));
      members.push(member('column', backBase, backTop, ctx.profiles.column || ctx.profiles.rail));
      addFoundation(foundations, frontBase, ctx, ctx.foundationW);
      addFoundation(foundations, backBase, ctx, ctx.foundationW);
    }
    addRailPair(members, table, ctx, 0.18, 0.82);
  }

  return { members, foundations };
}

export function generateFixedTiltSingle(input: StructureGenerationInput, config = resolveMountingConfig(input.subArray)): AssemblyDraft {
  const ctx = makeContext(input, config);
  const members: StructuralMember[] = [];
  const foundations: FoundationDescriptor[] = [];

  for (const table of ctx.tables) {
    for (const x of supportXs(table, ctx.config.legSpacingM)) {
      const postBase = localToWorld(table, [x, ctx.baseY, 0]);
      const postTop = localToWorld(table, [x, table.planeYAt(0) - 0.1, 0]);
      const beamA = localToWorld(table, [x, table.planeYAt(-table.height / 2), -table.height / 2]);
      const beamB = localToWorld(table, [x, table.planeYAt(table.height / 2), table.height / 2]);
      members.push(member('column', postBase, postTop, ctx.profiles.column || ctx.profiles.rail));
      members.push(member('rafter', beamA, beamB, ctx.profiles.rafter || ctx.profiles.rail));
      if (ctx.config.bracingEnabled) {
        members.push(member('brace', postBase, beamB, ctx.profiles.brace || ctx.profiles.rail));
      }
      addFoundation(foundations, postBase, ctx, ctx.foundationW);
    }
    addPurlins(members, table, ctx, 3);
    addRailPair(members, table, ctx, 0.18, 0.82);
  }

  return { members, foundations };
}

export function generateFixedTiltDouble(input: StructureGenerationInput, config = resolveMountingConfig(input.subArray)): AssemblyDraft {
  const ctx = makeContext(input, config);
  const members: StructuralMember[] = [];
  const foundations: FoundationDescriptor[] = [];

  for (const table of ctx.tables) {
    const frontZ = supportEdgeZ(table, -1);
    const backZ = supportEdgeZ(table, 1);
    for (const x of supportXs(table, ctx.config.legSpacingM)) {
      const frontBase = localToWorld(table, [x, ctx.baseY, frontZ]);
      const backBase = localToWorld(table, [x, ctx.baseY, backZ]);
      const frontTop = localToWorld(table, [x, table.planeYAt(frontZ) - 0.08, frontZ]);
      const backTop = localToWorld(table, [x, table.planeYAt(backZ) - 0.08, backZ]);
      members.push(member('column', frontBase, frontTop, ctx.profiles.column || ctx.profiles.rail));
      members.push(member('column', backBase, backTop, ctx.profiles.column || ctx.profiles.rail));
      members.push(member('rafter', frontTop, backTop, ctx.profiles.rafter || ctx.profiles.rail));
      if (ctx.config.bracingEnabled) members.push(member('brace', frontBase, backTop, ctx.profiles.brace || ctx.profiles.rail));
      addFoundation(foundations, frontBase, ctx, ctx.foundationW);
      addFoundation(foundations, backBase, ctx, ctx.foundationW);
    }
    addPurlins(members, table, ctx, 3);
    addRailPair(members, table, ctx, 0.18, 0.82);
  }

  return { members, foundations };
}

export function generateEastWest(input: StructureGenerationInput, config = resolveMountingConfig(input.subArray)): AssemblyDraft {
  const ctx = makeContext(input, { ...config, tilt: config.ewTiltDeg ?? 10 });
  const members: StructuralMember[] = [];
  const foundations: FoundationDescriptor[] = [];

  for (const table of ctx.tables) {
    const ridgeY = ctx.baseY + ctx.config.groundClearanceM + 0.35;
    const ewPlaneYAt = (z: number) => ridgeY - Math.abs(z) * Math.sin(ctx.tiltRad);

    for (const x of supportXs(table, ctx.config.legSpacingM)) {
      const base = localToWorld(table, [x, ctx.baseY, 0]);
      const top = localToWorld(table, [x, ridgeY, 0]);
      members.push(member('column', base, top, ctx.profiles.column || ctx.profiles.rail));
      members.push(member('rafter', top, localToWorld(table, [x, ewPlaneYAt(-table.height / 2), -table.height / 2]), ctx.profiles.rafter || ctx.profiles.rail));
      members.push(member('rafter', top, localToWorld(table, [x, ewPlaneYAt(table.height / 2), table.height / 2]), ctx.profiles.rafter || ctx.profiles.rail));
      addFoundation(foundations, base, ctx, ctx.foundationW);
    }

    for (const t of [0.18, 0.42, 0.58, 0.82]) {
      const z = -table.height / 2 + table.height * t;
      members.push(member(
        'rail',
        localToWorld(table, [-table.width / 2, ewPlaneYAt(z), z]),
        localToWorld(table, [table.width / 2, ewPlaneYAt(z), z]),
        ctx.profiles.rail,
      ));
    }
  }

  return { members, foundations };
}

export function generateBallasted(input: StructureGenerationInput, config = resolveMountingConfig(input.subArray)): AssemblyDraft {
  const ctx = makeContext(input, config);
  const members: StructuralMember[] = [];
  const foundations: FoundationDescriptor[] = [];

  for (const table of ctx.tables) {
    const frontZ = supportEdgeZ(table, -1) + 0.1;
    const backZ = supportEdgeZ(table, 1) - 0.1;

    for (const x of supportXs(table, ctx.config.legSpacingM || 1.5)) {
      const frontBase = localToWorld(table, [x, ctx.baseY, frontZ]);
      const backBase = localToWorld(table, [x, ctx.baseY, backZ]);
      
      const frontTop = localToWorld(table, [x, table.planeYAt(frontZ) - 0.05, frontZ]);
      const backTop = localToWorld(table, [x, table.planeYAt(backZ) - 0.05, backZ]);

      members.push(member('column', frontBase, frontTop, ctx.profiles.column || ctx.profiles.rail));
      members.push(member('column', backBase, backTop, ctx.profiles.column || ctx.profiles.rail));
      members.push(member('rafter', frontTop, backTop, ctx.profiles.rafter || ctx.profiles.rail));
      members.push(member('brace', frontBase, backBase, ctx.profiles.brace || ctx.profiles.rail));

      addFoundation(foundations, frontBase, ctx, 0.4, 'ballast');
      addFoundation(foundations, backBase, ctx, 0.6, 'ballast');
    }

    addRailPair(members, table, ctx, 0.2, 0.8, 'aluminum');
  }

  return { members, foundations };
}

export function generateSingleAxisTracker(input: StructureGenerationInput, config = resolveMountingConfig(input.subArray)): AssemblyDraft {
  const ctx = makeContext(input, config);
  const members: StructuralMember[] = [];
  const foundations: FoundationDescriptor[] = [];

  for (const table of ctx.tables) {
    const axisY = ctx.baseY + ctx.config.groundClearanceM + 0.35;
    const axisA = localToWorld(table, [-table.width / 2, axisY, 0]);
    const axisB = localToWorld(table, [table.width / 2, axisY, 0]);
    members.push(member('torque_tube', axisA, axisB, ctx.profiles.torque_tube || ctx.profiles.rail, { trackerAxis: true }));

    const xs = supportXs(table, ctx.config.legSpacingM);
    for (const [idx, x] of xs.entries()) {
      const base = localToWorld(table, [x, ctx.baseY, 0]);
      const top = localToWorld(table, [x, axisY, 0]);
      members.push(member('column', base, top, ctx.profiles.column || ctx.profiles.rail));
      members.push(discreteMember(idx === 0 ? 'drive_unit' : 'bearing', [top[0] - 0.18, top[1], top[2]], [top[0] + 0.18, top[1], top[2]], 0.22, 0.22, 'steel_galv'));
      addFoundation(foundations, base, ctx, ctx.foundationW);
    }
    addPurlins(members, { ...table, tiltRad: 0, planeYAt: () => axisY + ctx.railH * 0.75 }, ctx, 3);
  }

  return { members, foundations };
}

export function generateBOM(draft: AssemblyDraft, subArray: DesignSubArray, config: MountingConfig): BOMItem[] {
  const memberGroups = new Map<string, { type: StructuralMemberType; material: StructuralMaterial; length: number; weightKg: number; count: number }>();

  for (const m of draft.members) {
    const length = distance(m.start, m.end);
    let weightKg = 0;
    
    if (m.manufacturerKgPerM !== undefined) {
      weightKg = m.manufacturerKgPerM * length;
    } else if (m.profile && m.thicknessMm) {
      const area = crossSectionalArea({
        profile: m.profile,
        dimensionsMm: { width: m.sectionW*1000, height: m.sectionH*1000, topWidth: m.sectionW*1000, bottomLip: 20, diameter: m.sectionW*1000, leg1: m.sectionW*1000, leg2: m.sectionH*1000 },
        thicknessMm: m.thicknessMm,
        material: m.material,
        source: 'preset'
      });
      weightKg = area * (MATERIAL_DENSITIES_KG_M3[m.material] || 7850) * length;
    } else {
      // Discrete items or legacy
      const vol = Math.max(length, 0.05) * m.sectionW * m.sectionH;
      weightKg = vol * (MATERIAL_DENSITIES_KG_M3[m.material] || 7850);
    }
    
    // For discrete parts
    if (['clamp', 'l_foot'].includes(m.type)) weightKg = 0.12;
    if (m.type === 'bearing') weightKg = 3.0;
    if (m.type === 'drive_unit') weightKg = 100.0;

    const key = `${m.type}:${m.material}:${m.profile || 'none'}`;
    const prev = memberGroups.get(key) || { type: m.type, material: m.material, length: 0, weightKg: 0, count: 0 };
    prev.length += length;
    prev.weightKg += weightKg;
    prev.count += 1;
    memberGroups.set(key, prev);
  }

  const items: BOMItem[] = Array.from(memberGroups.values()).filter(g => !['clamp', 'l_foot', 'bearing', 'drive_unit'].includes(g.type)).map(group => {
    const isEach = group.type === 'ballast';
    const category = group.type === 'ballast' ? 'foundation'
      : group.type === 'rail' ? 'rails'
      : 'structural';

    return {
      category,
      description: `${MEMBER_LABELS[group.type]} (${materialLabel(group.material)})`,
      unit: isEach ? 'pcs' : 'm',
      quantity: round(isEach ? group.count : group.length),
      totalWeightKg: round(group.weightKg),
      notes: `${group.count} pieces`,
    };
  });

  // EXACT HARDWARE MATH
  let midClamps = 0;
  let endClamps = 0;
  let spliceKits = 0;
  let boltSets = 0;

  const grouped = new Map<string, typeof subArray.modules>();
  for (const mod of subArray.modules) {
    const tableR = Math.floor(mod.row / Math.max(subArray.tableRows, 1));
    const tableC = Math.floor(mod.col / Math.max(subArray.tableCols, 1));
    const key = `${tableR}:${tableC}`;
    grouped.set(key, [...(grouped.get(key) || []), mod]);
  }

  const isTracker = config.structureType === 'sat_single_axis';
  
  for (const _modules of grouped.values()) {
    // Exact clamp math
    midClamps += 2 * (subArray.tableCols - 1) * subArray.tableRows;
    endClamps += 4 * subArray.tableRows;
    
    // Exact splices
    const tableW = subArray.tableCols * (subArray.orientation === 'landscape' ? 2 : 1); // rough tableW for splices
    const railsPerTable = subArray.tableRows * 2;
    spliceKits += Math.floor(tableW / 4.8) * railsPerTable;
    
    // Bolt sets per table (approx intersections)
    if (!isTracker) {
       const rafterCount = Math.ceil(tableW / config.legSpacingM) + 1;
       const colCount = rafterCount * 2; 
       boltSets += rafterCount * colCount * 4; // Rafter to column
       boltSets += railsPerTable * rafterCount * 2; // Purlin to rafter
    }
  }

  items.push({
    category: 'fasteners',
    description: 'Mid Clamps',
    unit: 'pcs',
    quantity: midClamps,
    unitWeightKg: 0.09,
    totalWeightKg: round(midClamps * 0.09),
  });
  
  items.push({
    category: 'fasteners',
    description: 'End Clamps',
    unit: 'pcs',
    quantity: endClamps,
    unitWeightKg: 0.07,
    totalWeightKg: round(endClamps * 0.07),
  });

  if (spliceKits > 0) {
    items.push({
      category: 'fasteners',
      description: 'Rail Splice Kits',
      unit: 'pcs',
      quantity: spliceKits,
      unitWeightKg: 0.15,
      totalWeightKg: round(spliceKits * 0.15),
    });
  }

  if (boltSets > 0) {
    items.push({
      category: 'fasteners',
      description: 'M10 A2-70 Bolt Sets',
      unit: 'pcs',
      quantity: boltSets,
      unitWeightKg: 0.035,
      totalWeightKg: round(boltSets * 0.035),
    });
  }

  // L-feet / Roof Hooks
  if (['flush_roof', 'elevated_roof'].includes(config.structureType)) {
      const railLength = Array.from(memberGroups.values()).find(g => g.type === 'rail')?.length || 0;
      // Tighter L-foot spacing in high-wind areas (Vb ≥ 47 m/s, IS 875 Zone IV+).
      const vb = config.basicWindSpeedMs ?? BASIC_WIND_SPEED_BY_ZONE[config.windZone];
      const spacing = vb >= 47 ? 1.2 : 1.5;
      const lFeetCount = Math.ceil(railLength / spacing) + subArray.tableRows * 2;
      const unitWeight = config.structureType === 'flush_roof' ? 0.12 : 0.25;
      
      items.push({
        category: 'fasteners',
        description: config.structureType === 'flush_roof' ? 'L-Feet (Aluminum)' : 'Roof Hooks (Stainless)',
        unit: 'pcs',
        quantity: lFeetCount,
        unitWeightKg: unitWeight,
        totalWeightKg: round(lFeetCount * unitWeight),
      });
  }
  
  if (isTracker) {
    items.push({
      category: 'structural',
      description: 'Tracker Drive Unit',
      unit: 'pcs',
      quantity: grouped.size,
      totalWeightKg: grouped.size * 100,
    });
    items.push({
      category: 'fasteners',
      description: 'Tracker Bearings',
      unit: 'pcs',
      quantity: draft.foundations.length,
      totalWeightKg: draft.foundations.length * 3.0,
    });
  }

  const foundationCount = draft.foundations.length;
  if (foundationCount > 0) {
    const concreteVolume = draft.foundations
      .filter(f => f.type === 'rcc_footing' || f.type === 'pile' || f.type === 'screw_pile' || f.type === 'ballast')
      .reduce((sum, f) => sum + f.widthM * f.widthM * Math.max(f.depthM, f.type === 'ballast' ? 0.16 : 0.25), 0);

    items.push({
      category: 'foundation',
      description: `${foundationLabel(config.foundationType)} points`,
      unit: 'pcs',
      quantity: foundationCount,
      notes: `${round(concreteVolume)} m3 estimated concrete/ballast volume`,
    });
  }

  return items.sort((a, b) => a.category.localeCompare(b.category) || a.description.localeCompare(b.description));
}


export function resolveProfile(
  userInput: Partial<ProfileConfig> | undefined,
  structureType: string,
  role: string,
  globalMaterial: StructuralMaterial
): ProfileConfig {
  const fallback = DEFAULT_COMPONENT_CONFIG[structureType]?.[role] || DEFAULT_COMPONENT_CONFIG['fixed_tilt_double']['rafter'];
  return { material: globalMaterial, ...fallback, ...userInput };
}

export function crossSectionalArea(p: ProfileConfig): number {
  if (p.source === 'manufacturer_override') return 0;
  const t = p.thicknessMm / 1000;
  
  if (p.profile === 'c_channel') {
    const w = (p.dimensionsMm.width || 41) / 1000;
    const h = (p.dimensionsMm.height || 41) / 1000;
    return 2 * (w * t) + (h - 2 * t) * t;
  }
  if (p.profile === 'hat_channel') {
    const tw = (p.dimensionsMm.topWidth || 40) / 1000;
    const h = (p.dimensionsMm.height || 30) / 1000;
    const bl = (p.dimensionsMm.bottomLip || 20) / 1000;
    return (tw * t) + 2 * (h * t) + 2 * (bl * t);
  }
  if (p.profile === 'shs') {
    const w = (p.dimensionsMm.width || 100) / 1000;
    const h = (p.dimensionsMm.height || 100) / 1000;
    return 2 * t * (h + w - 2 * t);
  }
  if (p.profile === 'chs') {
    const d = (p.dimensionsMm.diameter || 100) / 1000;
    return Math.PI * (d - t) * t;
  }
  if (p.profile === 'l_angle') {
    const l1 = (p.dimensionsMm.leg1 || 50) / 1000;
    const l2 = (p.dimensionsMm.leg2 || 50) / 1000;
    return (l1 + l2 - t) * t;
  }
  return 0;
}

function makeContext(input: StructureGenerationInput, config: MountingConfig) {
  const moduleW = input.subArray.orientation === 'landscape'
    ? input.moduleSpec.lengthMm / 1000
    : input.moduleSpec.widthMm / 1000;
  const moduleH = input.subArray.orientation === 'landscape'
    ? input.moduleSpec.widthMm / 1000
    : input.moduleSpec.lengthMm / 1000;
  const tiltRad = config.tilt * DEG;
  const azimuthRad = (config.azimuth - 180) * DEG;
  const baseY = input.baseElevationM ?? 0;
  const railW = config.railSectionW / 1000;
  const railH = config.railSectionH / 1000;

  return {
    config,
    profiles: {
      column: resolveProfile(config.components?.column, config.structureType, 'column', config.material),
      rafter: resolveProfile(config.components?.rafter, config.structureType, 'rafter', config.material),
      purlin: resolveProfile(config.components?.purlin, config.structureType, 'purlin', config.material),
      rail: resolveProfile(config.components?.rail, config.structureType, 'rail', config.material),
      base_rail: resolveProfile(config.components?.base_rail, config.structureType, 'base_rail', config.material),
      brace: resolveProfile(config.components?.brace, config.structureType, 'brace', config.material),
      torque_tube: resolveProfile(config.components?.torque_tube, config.structureType, 'torque_tube', config.material),
    },
    moduleW,
    moduleH,
    tiltRad,
    azimuthRad,
    baseY,
    railW,
    railH,
    columnW: config.columnSectionMm / 1000,
    foundationW: Math.max(0.25, config.columnSectionMm / 500),
    pxPerMeter: input.pxPerMeter,
    tables: buildTables(input, moduleW, moduleH, tiltRad, azimuthRad, config.groundClearanceM),
  };
}

function buildTables(input: StructureGenerationInput, moduleW: number, moduleH: number, tiltRad: number, azimuthRad: number, groundClearanceM: number) {
  const grouped = new Map<string, typeof input.subArray.modules>();
  for (const mod of input.subArray.modules) {
    const tableR = Math.floor(mod.row / Math.max(input.subArray.tableRows, 1));
    const tableC = Math.floor(mod.col / Math.max(input.subArray.tableCols, 1));
    const key = `${tableR}:${tableC}`;
    grouped.set(key, [...(grouped.get(key) || []), mod]);
  }

  const cosA = Math.cos(-azimuthRad);
  const sinA = Math.sin(-azimuthRad);

  return Array.from(grouped.values()).map(modules => {
    const worldXs = modules.map(m => m.x / input.pxPerMeter);
    const worldZs = modules.map(m => m.y / input.pxPerMeter);
    const cx = (Math.min(...worldXs) + Math.max(...worldXs)) / 2;
    const cz = (Math.min(...worldZs) + Math.max(...worldZs)) / 2;

    const localXs = modules.map(m => {
      const dx = m.x / input.pxPerMeter - cx;
      const dz = m.y / input.pxPerMeter - cz;
      return dx * cosA - dz * sinA;
    });

    const localZs = modules.map(m => {
      const dx = m.x / input.pxPerMeter - cx;
      const dz = m.y / input.pxPerMeter - cz;
      return dx * sinA + dz * cosA;
    });

    const width = Math.max(moduleW, Math.max(...localXs) - Math.min(...localXs) + moduleW);
    const height = Math.max(moduleH, Math.max(...localZs) - Math.min(...localZs) + moduleH);
    
    const planeYAt = (z: number) => (input.baseElevationM ?? 0) + groundClearanceM + (z + height / 2) * Math.sin(tiltRad);

    return {
      cx,
      cz,
      width,
      height,
      tiltRad,
      azimuthRad,
      modules,
      planeYAt,
    };
  });
}

function addRailPair(members: StructuralMember[], table: ReturnType<typeof buildTables>[number], ctx: ReturnType<typeof makeContext>, a: number, b: number, _material = ctx.config.material) {
  for (const t of [a, b]) {
    const z = -table.height / 2 + table.height * t;
    members.push(member(
      'rail',
      localToWorld(table, [-table.width / 2, table.planeYAt(z), z]),
      localToWorld(table, [table.width / 2, table.planeYAt(z), z]),
      ctx.profiles.rail
    ));
  }
}

function addPurlins(members: StructuralMember[], table: ReturnType<typeof buildTables>[number], ctx: ReturnType<typeof makeContext>, count: number) {
  for (let i = 0; i < count; i++) {
    const z = -table.height / 2 + (table.height * (i + 1)) / (count + 1);
    members.push(member('purlin', localToWorld(table, [-table.width / 2, table.planeYAt(z), z]), localToWorld(table, [table.width / 2, table.planeYAt(z), z]), ctx.profiles.purlin || ctx.profiles.rail));
  }
}

function addClamps(members: StructuralMember[], table: ReturnType<typeof buildTables>[number], ctx: ReturnType<typeof makeContext>) {
  for (const mod of table.modules) {
    const x = mod.x / ctx.pxPerMeter - table.cx;
    const z = mod.y / ctx.pxPerMeter - table.cz;
    for (const dx of [-0.35, 0.35]) {
      members.push(discreteMember('clamp', localToWorld(table, [x + dx, table.planeYAt(z) + 0.03, z]), localToWorld(table, [x + dx + 0.08, table.planeYAt(z) + 0.03, z]), 0.04, 0.025, 'stainless'));
    }
  }
}

function addFoundationLine(members: StructuralMember[], foundations: FoundationDescriptor[], table: ReturnType<typeof buildTables>[number], ctx: ReturnType<typeof makeContext>, type: StructuralMemberType, width: number) {
  for (const x of supportXs(table, ctx.config.legSpacingM)) {
    for (const z of [-table.height / 2 + 0.2, table.height / 2 - 0.2]) {
      const pos = localToWorld(table, [x, ctx.baseY + 0.03, z]);
      members.push(discreteMember(type, [pos[0] - width / 2, pos[1], pos[2]], [pos[0] + width / 2, pos[1], pos[2]], width, 0.06, 'aluminum'));
      addFoundation(foundations, pos, ctx, 0.22);
    }
  }
}

function supportXs(table: ReturnType<typeof buildTables>[number], spacing: number): number[] {
  const count = Math.max(2, Math.ceil(table.width / Math.max(spacing, 0.5)) + 1);
  const inset = Math.min(0.35, table.width * 0.12);
  const span = Math.max(0.2, table.width - inset * 2);
  return Array.from({ length: count }, (_, i) => -span / 2 + (span * i) / (count - 1));
}

function supportEdgeZ(table: ReturnType<typeof buildTables>[number], direction: -1 | 1): number {
  const inset = Math.min(0.35, table.height * 0.16);
  return direction * (table.height / 2 - inset);
}

function addFoundation(foundations: FoundationDescriptor[], pos: Vec3, ctx: ReturnType<typeof makeContext>, widthM: number, overrideType = ctx.config.foundationType) {
  foundations.push({
    type: overrideType,
    positionX: pos[0],
    positionZ: pos[2],
    elevationM: pos[1],
    depthM: ctx.config.foundationDepthM,
    widthM,
  });
}

function localToWorld(table: { cx: number; cz: number; azimuthRad?: number }, p: Vec3): Vec3 {
  const a = table.azimuthRad || 0;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const x = p[0] * cos - p[2] * sin;
  const z = p[0] * sin + p[2] * cos;
  return [table.cx + x, p[1], table.cz + z];
}

function member(
  type: StructuralMemberType,
  start: Vec3,
  end: Vec3,
  profileConf: ProfileConfig,
  metadata?: Record<string, unknown>
): StructuralMember {
  const { widthMm, heightMm } = getProfileWidthHeight(profileConf);
  return {
    type, start, end,
    sectionW: widthMm / 1000,
    sectionH: heightMm / 1000,
    material: profileConf.material,
    profile: profileConf.profile,
    thicknessMm: profileConf.thicknessMm,
    manufacturerKgPerM: profileConf.manufacturerKgPerM,
    metadata
  };
}

function discreteMember(type: StructuralMemberType, start: Vec3, end: Vec3, sectionW: number, sectionH: number, material: StructuralMaterial, metadata?: Record<string, unknown>): StructuralMember {
  return { type, start, end, sectionW, sectionH, material, metadata };
}


function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

function materialLabel(material: StructuralMaterial | string | undefined): string {
  if (!material) return 'Unknown';
  return material.replace('_', ' ');
}

function foundationLabel(type: string | undefined): string {
  if (!type) return 'Unknown';
  return type.replace('_', ' ');
}

function structureTypeFromTemplate(templateType: DesignSubArray['templateType']): MountingStructureType {
  if (templateType === 'ew_tracking') return 'east_west';
  if (templateType === 'roof_mount') return 'flush_roof';
  if (templateType === 'ground_mount') return 'fixed_tilt_double';
  return 'fixed_tilt_double';
}
