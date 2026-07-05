// =============================================================================
// Solar Design Studio — Type Definitions
// =============================================================================

// ─── Geometry ────────────────────────────────────────────────────────────────

export interface Point2D { x: number; y: number; }

// ─── Tool Types ──────────────────────────────────────────────────────────────

export type ToolType =
  | 'select'
  | 'model_flat' | 'model_pitch' | 'model_draw' | 'model_ground' | 'model_carport' | 'model_bike_shelter'
  | 'obstruction_cylinder' | 'obstruction_polygon' | 'obstruction_rectangle'
  | 'obstruction_safety_line' | 'obstruction_property_line'
  | 'obstruction_handrail' | 'obstruction_walkway' | 'obstruction_tree'
  | 'obstruction_tank' | 'obstruction_dish' | 'obstruction_chimney'
  | 'obstruction_elevated' | 'obstruction_building' | 'obstruction_solar_wh'
  | 'obstruction_ladder' | 'obstruction_windmill' | 'obstruction_other'
  | 'obstruction_car' | 'obstruction_motorcycle'
  | 'obstruction_road' | 'obstruction_gate' | 'obstruction_window' | 'obstruction_door' | 'obstruction_light'
  | 'module_add' | 'module_delete' | 'module_toggle'
  | 'component_inverter'
  | 'dimension'
  | 'elevation_marker'
  | 'lasso'
  | 'text_block'
  | 'irradiance_map' | 'solar_access'
  | 'add_table'
  | 'wire_size';

export type ViewMode = '2d' | '3d' | 'sld';
export type TemplateType = 'tilted_mount' | 'roof_mount' | 'ew_tracking' | 'ground_mount';
export type StructureType = 'default' | 'pergola' | 'tata_power' | 'relay_rack' | 'textile_2500' | 'carport' | 'bike_shelter';
export type Orientation = 'portrait' | 'landscape';
export type TreeModelType = 'ficus' | 'pine' | 'acacia' | 'oak' | 'cherry';

// ─── Elevation Markers ───────────────────────────────────────────────────────

export interface DesignElevationMarker {
  id: string;
  x: number;
  y: number;
  elevationM: number;
}

// ─── Mounting Structure System ────────────────────────────────────────────────

export type MountingStructureType =
  | 'flush_roof'
  | 'elevated_roof'
  | 'ballasted_roof'
  | 'fixed_tilt_single'
  | 'fixed_tilt_double'
  | 'east_west'
  | 'sat_single_axis';

export type FoundationType =
  | 'rcc_footing' | 'pile' | 'screw_pile' | 'ballast'
  | 'rock_anchor' | 'l_foot' | 'roof_hook';

export type StructuralMaterial = 'steel_galv' | 'aluminum' | 'stainless' | 'concrete';

export type StructuralProfileType = 'c_channel' | 'hat_channel' | 'shs' | 'chs' | 'l_angle';
export type ConfigSource = 'preset' | 'custom' | 'manufacturer_override';

export interface ProfileConfig {
  profile: StructuralProfileType;
  dimensionsMm: Record<string, number>;
  thicknessMm: number;
  material: StructuralMaterial;
  source: ConfigSource;
  manufacturerKgPerM?: number;
}

export interface MountingConfig {
  structureType: MountingStructureType;
  tilt: number;
  azimuth: number;
  groundClearanceM: number;
  legSpacingM: number;
  tableWidthM: number;
  tableHeightM: number;
  foundationType: FoundationType;
  foundationDepthM: number;
  columnSectionMm: number;
  railSectionW: number;
  railSectionH: number;
  bracingEnabled: boolean;
  material: StructuralMaterial;
  components?: Record<string, Partial<ProfileConfig>>;
  /** IS 875 (Part 3) wind zone. Zones V/VI cover cyclone-prone coastal India. */
  windZone: 'I' | 'II' | 'III' | 'IV' | 'V' | 'VI';
  /** IS 875 basic wind speed Vb (m/s). Drives wind-load sizing when present. */
  basicWindSpeedMs?: number;
  snowLoadKPa: number;
  ewTiltDeg?: number;
  trackerRotationDeg?: number;
  driveAisleWidthM?: number;
}

export const DEFAULT_MOUNTING_CONFIGS: Record<MountingStructureType, Partial<MountingConfig>> = {
  flush_roof:        { groundClearanceM: 0.05, columnSectionMm: 40,  railSectionW: 40, railSectionH: 25, foundationType: 'l_foot',    foundationDepthM: 0,   legSpacingM: 1.2, bracingEnabled: false },
  elevated_roof:     { groundClearanceM: 0.20, columnSectionMm: 50,  railSectionW: 40, railSectionH: 25, foundationType: 'roof_hook', foundationDepthM: 0,   legSpacingM: 1.2, bracingEnabled: false },
  ballasted_roof:    { groundClearanceM: 0.10, columnSectionMm: 50,  railSectionW: 40, railSectionH: 30, foundationType: 'ballast',   foundationDepthM: 0,   legSpacingM: 1.5, bracingEnabled: false },
  fixed_tilt_single: { groundClearanceM: 0.80, columnSectionMm: 100, railSectionW: 60, railSectionH: 40, foundationType: 'pile',      foundationDepthM: 1.5, legSpacingM: 4.0, bracingEnabled: true  },
  fixed_tilt_double: { groundClearanceM: 0.60, columnSectionMm: 100, railSectionW: 60, railSectionH: 40, foundationType: 'pile',      foundationDepthM: 1.5, legSpacingM: 4.0, bracingEnabled: true  },
  east_west:         { groundClearanceM: 0.50, columnSectionMm: 80,  railSectionW: 50, railSectionH: 35, foundationType: 'pile',      foundationDepthM: 1.2, legSpacingM: 3.0, bracingEnabled: false },
  sat_single_axis:   { groundClearanceM: 1.20, columnSectionMm: 150, railSectionW: 80, railSectionH: 60, foundationType: 'screw_pile',foundationDepthM: 2.0, legSpacingM: 5.0, bracingEnabled: false, trackerRotationDeg: 0 },
};

// ─── BOM ─────────────────────────────────────────────────────────────────────

export interface BOMItem {
  category: 'structural' | 'rails' | 'fasteners' | 'foundation' | 'electrical' | string;
  description: string;
  unit: 'kg' | 'm' | 'pcs' | 'm²' | 'm³' | string;
  quantity: number;
  unitWeightKg?: number;
  totalWeightKg?: number;
  notes?: string;
  make?: string;
}

// ─── Structural Member Descriptor (output of MountingStructureEngine) ────────

export type StructuralMemberType =
  | 'column' | 'rail' | 'rafter' | 'purlin' | 'brace'
  | 'torque_tube' | 'clamp' | 'foundation' | 'ballast'
  | 'l_foot' | 'bearing' | 'drive_unit' | 'crossbeam';

export interface StructuralMember {
  type: StructuralMemberType;
  start: [number, number, number]; // [East m, Up m, North m]
  end:   [number, number, number];
  sectionW: number; // meters
  sectionH: number; // meters
  material: StructuralMaterial;
  profile?: StructuralProfileType;
  thicknessMm?: number;
  manufacturerKgPerM?: number;
  metadata?: Record<string, any>;
}

export interface FoundationDescriptor {
  type: FoundationType;
  positionX: number; // East m
  positionZ: number; // North m
  elevationM?: number; // Up m
  depthM: number;
  widthM: number;
}

export interface StructuralAssembly {
  members: StructuralMember[];
  foundations: FoundationDescriptor[];
  bom: BOMItem[];
}

// ─── Roof ────────────────────────────────────────────────────────────────────

export interface DesignRoof {
  id: string;
  name: string;
  vertices: Point2D[];
  height: number;
  topHeight?: number;
  parapetHeight: number;
  parapetThickness?: number;
  tilt: number;
  azimuth: number;
  setbacks: { n: number; e: number; s: number; w: number };
  setbackInside?: number;
  setbackOutside?: number;
  flashType: boolean;
  baseHeight: number;
  templateType: TemplateType;
  structureType: StructureType;
  color: string;
  irradianceMap?: boolean;
  ignored?: boolean;
  // Pitched/gable roof
  roofShape?: 'flat' | 'gable';  // 'gable' = automatically computed ridge
  ridgePoints?: Point2D[];        // [ridgeWest, ridgeEast] in canvas px
}

// ─── Obstructions ────────────────────────────────────────────────────────────

export type ObstructionType =
  | 'cylinder' | 'polygon' | 'rectangle'
  | 'safety_line' | 'property_line'
  | 'handrail' | 'walkway' | 'tree'
  | 'tank' | 'dish' | 'chimney'
  | 'elevated' | 'building' | 'solar_wh'
  | 'ladder' | 'windmill' | 'other'
  | 'car' | 'motorcycle'
  | 'road' | 'gate' | 'window' | 'door' | 'light';

export interface DesignObstruction {
  id: string;
  type: ObstructionType;
  roofId: string;
  vertices: Point2D[];
  center?: Point2D;
  radius?: number;
  height: number;
  width?: number;
  length?: number;
  azimuth?: number;
  elevation?: number;
  gateType?: string;
  lightType?: string;
  lightOn?: boolean;
  roadLanes?: number;
  trunkHeight?: number;
  crownHeight?: number;
  crownRadius?: number;
  treeModel?: TreeModelType;
}

// ─── Modules / Sub-Arrays ────────────────────────────────────────────────────

export interface DesignModule {
  id: string;
  subArrayId: string;
  x: number;
  y: number;
  row: number;
  col: number;
  solarAccess?: number;
  /** Whether the module is electrically active. Undefined is treated as active. */
  active?: boolean;
}

export interface ModuleSpec {
  id: string;
  brand: string;
  model: string;
  wattage: number;
  lengthMm: number;
  widthMm: number;
  voc: number;
  isc: number;
  vmpp: number;
  impp: number;
  efficiency: number;
  tempCoeffVoc: number;        // fraction per °C (e.g. -0.0025 = -0.25%/°C)
  /**
   * Power (Pmax) temperature coefficient — fraction per °C (e.g. -0.0035 =
   * -0.35%/°C). This is the single most important datasheet parameter for
   * annual energy yield in hot climates. Defaults applied per cell technology
   * if a module omits it.
   */
  tempCoeffPmax?: number;
  /**
   * Nominal Operating Cell Temperature (°C) from the datasheet (typ. 41–45 °C).
   * Used with ambient temperature to estimate operating cell temperature.
   */
  noct?: number;
  /**
   * Bifaciality factor (0–1): rear-side efficiency relative to the front, from
   * the datasheet (e.g. ~0.70 for a TOPCon bifacial module). Omit / 0 for
   * monofacial modules — no rear-side gain is then modelled.
   */
  bifacialityFactor?: number;
  /**
   * Maximum series (string) fuse rating (A) from the module datasheet. The DC
   * string fuse must never exceed this or it cannot protect the module against
   * reverse/fault current. Optional — no cap is applied when absent.
   */
  maxSeriesFuse?: number;
  weightKg: number;
  category?: 'residential' | 'commercial' | 'utility';
  /** Project types this module is suited to. Takes precedence over `category`. */
  categories?: ('residential' | 'commercial' | 'utility')[];
  cellType?: string;           // e.g. 'Mono PERC', 'TOPCon Bifacial', 'Poly'
  datasheetUrl?: string;       // link to manufacturer datasheet
}

export interface DesignSubArray {
  id: string;
  roofId: string;
  moduleSpecId: string;
  modules: DesignModule[];
  tilt: number;
  azimuth: number;
  mountHeight: number;
  rowSpacing: number;
  rowSpacingMode: 'auto' | 'manual';
  orientation: Orientation;
  tableRows: number;
  tableCols: number;
  vSpacing: number;
  hSpacing: number;
  tableSpacing: number;
  templateType: TemplateType;
  structureType: StructureType;
  mountingConfig?: MountingConfig; // NEW — optional for backward compat
}

// ─── Inverters & Strings ─────────────────────────────────────────────────────

export interface InverterSpec {
  id: string;
  brand: string;
  model: string;
  capacityKw: number;
  maxInputVoltage: number;
  /**
   * MPPT operating window (V) from the datasheet. Drives the min/max string
   * length: hot-weather string Vmpp must stay ≥ minMpptVoltage for the
   * inverter to track, and STC Vmpp should stay ≤ maxMpptVoltage. Optional —
   * sizing falls back to count-based minString/maxString when absent.
   */
  minMpptVoltage?: number;
  maxMpptVoltage?: number;
  /** Max usable DC input current per MPPT (A) from the datasheet. */
  maxCurrentPerMppt?: number;
  mpptCount: number;
  minString: number;
  maxString: number;
  efficiency: number;
  phase: string;
  category?: 'residential' | 'commercial' | 'utility';
  categories?: ('residential' | 'commercial' | 'utility')[];
  datasheetUrl?: string;
}

export interface DesignString {
  id: string;
  inverterPlacementId: string;
  mpptIndex: number;
  moduleIds: string[];
  wireSize?: number;
}

export interface DesignInverter {
  id: string;
  inverterSpecId: string;
  x: number;
  y: number;
  quantity: number;
  strings: DesignString[];
  elevation?: number;
  rotation?: number;
  /** How the inverter is mounted in 3D. Defaults to surface (ground/roof). */
  mountType?: 'surface' | 'wall';
  /** When wall mounted: the roof/building whose wall it is attached to. */
  roofId?: string;
  /** When wall mounted: index of the wall edge (vertex i -> i+1) of the roof polygon. */
  wallIndex?: number;
}

// ─── Dimension Lines ─────────────────────────────────────────────────────────

export interface DesignDimension {
  id: string;
  p1: Point2D;
  p2: Point2D;
}

// ─── Text Blocks ─────────────────────────────────────────────────────────────

export interface DesignTextBlock {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  text: string;
  fontSize: number;
  color: string;
  font?: string;
  isBold?: boolean;
  isItalic?: boolean;
  shapeWidth?: number;
  shapeColor?: string;
}

// ─── Layer Settings ──────────────────────────────────────────────────────────

export interface LayerVisibility {
  arc: boolean;
  stringing: boolean;
  hCenter: boolean;
  setbackLines: boolean;
  obstructionLabels: boolean;
}

// ─── Design Defaults ─────────────────────────────────────────────────────────

export interface DesignDefaults {
  id: string;
  name: string;
  isActive: boolean;
  moduleSpecId: string;
  templateType: TemplateType;
  structureType: StructureType;
  tilt: number;
  azimuth: number;
  mountHeight: number;
  rowSpacingMode: 'auto' | 'manual';
  rowSpacing: number;
  vSpacing: number;
  hSpacing: number;
  tableRows: number;
  tableCols: number;
  orientation: Orientation;
  cylinderDefaultHeight: number;
  handrailDefaultHeight: number;
  setbackDefault: number;
  degradationRate: number;
  systemLosses: number;
  monofacialMode: boolean;
}

// ─── Solar Access ────────────────────────────────────────────────────────────

export type SolarAccessErrorType = 'timeout' | 'authentication_failure' | 'backend_unavailable' | 'invalid_response';

export interface SolarAccessError {
  type: SolarAccessErrorType;
  message: string;
  statusCode?: number;
}

export type SolarAccessData = Record<string, number>;

export type SolarAccessResult = 
  | { success: true; data: SolarAccessData }
  | { success: false; error: SolarAccessError };

// ─── Full Design State ──────────────────────────────────────────────────────

export interface DesignData {
  roofs: DesignRoof[];
  obstructions: DesignObstruction[];
  subArrays: DesignSubArray[];
  inverters: DesignInverter[];
  dimensions: DesignDimension[];
  textBlocks: DesignTextBlock[];
  solarAccess: SolarAccessData;
  elevationMarkers: DesignElevationMarker[];
}

// ─── Clipboard ───────────────────────────────────────────────────────────────

export interface ClipboardItem {
  type: 'module' | 'obstruction' | 'textBlock' | 'subArray';
  data: any;
  originalPosition: Point2D;
}
