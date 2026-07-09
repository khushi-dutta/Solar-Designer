# Solar Designer Studio

A browser-based solar PV **design + engineering** studio for rooftop, ground-mount, carport, and tracker projects. It goes well beyond layout: physics-based energy yield, structural design to Indian Standards (IS 800 / IS 875 / IS 1893), electrical analysis (load flow, protection, arc flash), fabrication drawing sets, DXF CAD export/import, BOM, and bankable financial modelling — all client-side in the browser.

Built with React, TypeScript, Vite, Konva (2D), and three.js (3D). Fully responsive on desktop, tablet, and mobile (Android + iOS) with touch gestures including pinch-to-zoom on the design canvas.

---

## Table of contents

- [Feature overview](#feature-overview)
  - [Design & modelling](#design--modelling)
  - [Solar resource & energy yield](#solar-resource--energy-yield)
  - [Shading & solar access](#shading--solar-access)
  - [Electrical engineering](#electrical-engineering)
  - [Structural engineering](#structural-engineering)
  - [Geotech, terrain & civil](#geotech-terrain--civil)
  - [Fabrication drawings & CAD](#fabrication-drawings--cad)
  - [BOM, costing & financials](#bom-costing--financials)
  - [Component libraries & data import](#component-libraries--data-import)
  - [Quality, DRC & productization](#quality-drc--productization)
  - [UI / UX](#ui--ux)
- [Standards referenced](#standards-referenced)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Testing](#testing)
- [Documentation](#documentation)
- [Known issues & limitations](#known-issues--limitations)
- [Future scope (roadmap)](#future-scope-roadmap)
- [Good to have](#good-to-have)
- [Engineering disclaimer](#engineering-disclaimer)
- [Security note](#security-note)
- [License](#license)

---

## Feature overview

### Design & modelling

- **2D design canvas** (Konva) — draw roof faces, obstructions, and site objects; place modules with drag, tap, and pinch-to-zoom (`canvas/DesignCanvas.tsx`).
- **3D view** (three.js / react-three-fiber) — visualize the array on the building with a full-day sun/shading simulation, BVH-accelerated ray casting (`views/ThreeJSView.tsx`).
- **Project setup wizard** — guided location → roof → module → system flow (`ProjectSetupWizard.tsx`).
- **Location & maps** — Google Maps / satellite imagery site selection with geocoding (`LocationSelector.tsx`); Mapbox/Leaflet tooling available.
- **Module placement engine** — automatic fill of roof faces / ground areas with orientation, setback, and row-spacing rules, plus re-layout on parameter change (`engine/PlacementEngine.ts`).
- **Procedural trees & obstructions** — parametric tree meshes (trunk/crown, seeded) used as shading occluders (`engine/TreeEngine.ts`).
- **Terrain modelling** — DEM-backed terrain surface, per-pile ground elevation schedule, ground relief, and cut/fill grading estimate (`engine/TerrainModel.ts`, `engine/TerrainSurface.ts`, GeoTIFF utilities).
- **Project persistence** — serialization of the full design store, per-project routes (`/studio/:projectId`).

### Solar resource & energy yield

- **Resource-driven irradiance model** — monthly GHI → clearness index → hourly tilted (POA) irradiance from first principles (Duffie & Beckman formulation, Klein representative days, G_sc = 1361 W/m²) (`engine/EnergyYield.ts`).
- **Weather data sources** — NASA POWER climatology (global, no key) by default; NREL NSRDB PSM3 TMY with an API key (Americas) (`engine/WeatherData.ts`).
- **TMY / hourly weather import** — parse 8760-row TMY files (NSRDB PSM3, PVGIS TMY, Meteonorm CSV, SolarGIS export) to drive yield with a measured/bankable resource dataset (`engine/TMYImport.ts`).
- **Full hourly (8760) yield simulation** — solar geometry, transposition, air-mass spectral modifier, NOCT cell temperature, DC power, part-load inverter efficiency, and AC clipping per hour (`engine/HourlyYield.ts`).
- **System yield aggregation** — single source of truth for annual kWh, monthly breakdown, specific yield, performance ratio, and energy offset across sub-arrays (`engine/SystemYield.ts`).
- **Bifacial view-factor model** — rear-side irradiance from ground view factors: albedo, row pitch, clearance height, and structural rear shading (`engine/AdvancedYieldEffects.ts`).
- **Soiling time-series** — daily dust accumulation with rain wash-off events, returning daily/monthly soiling profiles (`engine/AdvancedYieldEffects.ts`).
- **Lifecycle degradation & exceedance** — LID + compound annual degradation over 25–30 years with **P50 / P75 / P90** lifetime yield bands (`engine/AdvancedYieldEffects.ts`, `engine/YieldUncertainty.ts`).
- **Yield uncertainty model** — component-wise uncertainty stack (resource, model, availability…) combined into σ and arbitrary exceedance levels (`engine/YieldUncertainty.ts`).
- **Far-horizon profile from DEM** — 360° horizon elevation profile from digital elevation models and obstacles; blocks beam irradiance in the hourly engine (`engine/HorizonProfileEngine.ts`).
- **Single-axis tracker backtracking** — GCR-aware backtracking geometry in the transposition/yield chain to minimise row-to-row shading (`engine/EnergyYield.ts`, `engine/HourlyYield.ts`).
- **8760 hourly CSV export** — download the full hourly yield profile for bankability review (`engine/HourlyYield.ts → export8760HourlyCsv`).

### Shading & solar access

- **Web-Worker shading engine** — energy-weighted ray casting per module, off the UI thread (`engine/ShadingEngine.ts`, `ShadingEngine.worker.ts`, `shadingGeometry.ts`).
- **Sun-path engine** — solar position, sun-path diagrams, clear-sky weighting for solar access (`engine/SunPathEngine.ts`, `panels/SunPathPanel.tsx`).
- **Solar access & irradiance heatmaps** — per-module solar access with a calibrated colour scale (`engine/SolarAccessEngine.ts`, irradiance colour utils).
- **String/cell-level near-shading electrical mismatch** — series-string current limiting with bypass-diode activation and stepped I-V behaviour, instead of naive linear shading loss (`engine/NearShadingMismatch.ts`).

### Electrical engineering

- **Auto-generated single-line diagram (SLD)** — full hierarchy Strings → Combiners → Inverters → AC Switchboards → Transformer → Grid PCC, rendered as an AutoCAD-reference-style CAD sheet with equipment photo blocks, panel schedule tables, and a full title strip (`views/SLDView.tsx`, `views/sldModel.ts`, `views/sldPhotoAssets.ts`, `engine/DeliverablesExportEngine.ts`).
- **String sizing with temperature correction** — panels-per-string from cold-temperature Voc vs. inverter max DC input (with 5% margin), hot-temperature Vmp vs. MPPT window (`utils/sld-calculator.ts`).
- **Auto-stringing** — automatic inverter/MPPT string assignment (`panels/AutoStringModal.tsx`).
- **Wire sizing** — conductor sizing for both ampacity and voltage drop (DC 3% / AC 1% targets), 1.25×Isc factors, IEC 60269-6 gPV string fuses, SPD/isolator/MCB ratings (`engine/WireSizeCalc.ts`, `utils/sld-calculator.ts`, `panels/WireSizeCalculatorModal.tsx`).
- **Three-phase AC analysis** — balanced three-phase voltage drop with R and X (r·cosφ + x·sinφ), NEC/IEC drop-limit compliance (`engine/ThreePhaseElectrical.ts`).
- **Radial load flow** — backward-forward sweep solver for bus voltages, branch currents, and I²R/I²X losses across radial PV collector/distribution networks; flags ANSI C84.1 under/overvoltage (`engine/LoadFlowEngine.ts`).
- **Earthing / grounding design (IS 3043 / IEEE 80)** — fault-current conductor sizing (IEEE 80 Eq. 37), single-electrode and grid resistance (Dwight / Laurent-Nieman), combined system resistance, tolerable vs. calculated touch/step (mesh) potentials with surface-layer derating, compliance verdicts against the 1 Ω (MV yard) / 5 Ω target, printable earthing design report and DXF sheet (`engine/EarthingDesignEngine.ts`).
- **Lightning protection (IS/IEC 62305)** — IEC 62305-2 risk assessment (ground flash density, collection area, annual flashes, R1 risk), rolling-sphere shield sizing per LPS class, protection radius, printable risk-assessment report and DXF sheet (`engine/LightningProtectionEngine.ts`).
- **MV/HV design** — inverter-duty transformer sizing to standard ratings (kW / cosφ with overload margin), MV full-load current, grid + transformer short-circuit fault levels, IDMT overcurrent/earth-fault relay trip times, CEA compliance flag (`engine/MvHvDesignEngine.ts`).
- **Cable schedule & drum allocation** — numbered cable tags (DC strings → inverters → ACDB → transformer → PCC), type/voltage grade/size/cores, route lengths, laying method, 500 m drum allocation, lug and gland sizing; CSV export (`engine/CableScheduleEngine.ts`).
- **Auxiliary power & UPS sizing** — plant auxiliary loads, aux transformer, and UPS/battery backup sizing, feeding the unified BOM (`engine/AuxPowerUpsEngine.ts`).
- **Protection coordination** — time-current characteristic (TCC) curve generation and upstream/downstream selectivity checks (`engine/ProtectionCoordination.ts`).
- **Arc flash analysis** — IEEE 1584 incident energy and arc-flash boundary calculations (`engine/ArcFlashEngine.ts`).
- **Cable auto-routing & trenching** — Manhattan/Euclidean routing around exclusion zones with sag/riser/termination allowances; NEC Chapter 9 conduit fill sizing; excavation and sand-bedding volumes with a trenching BOM (`engine/CableRoutingEngine.ts`).
- **3D wire routing** — routed DC/AC cable paths in the 3D scene (`engine/WireRoutingEngine.ts`).
- **BESS sizing & dispatch** — LFP/NMC rack sizing for backup, peak-shaving, or arbitrage with DoD, round-trip efficiency, HVAC parasitics, and EOL retention buffers; hourly dispatch simulation and BESS BOM (`engine/BESSEngine.ts`).
- **Thermal enclosure sizing** — heat dissipation of inverter/transformer/BESS enclosures (electrical losses + solar gain), natural convection vs. required forced-air cooling (`engine/ThermalEnclosureEngine.ts`).

### Structural engineering

- **India wind zones (IS 875 Part 3)** — basic wind speed map, terrain category, k-factors, and design wind pressure (`engine/IndiaWindZones.ts`).
- **India seismic zones (IS 1893)** — zone map, zone factors, and seismic load derivation (`engine/IndiaSeismicZones.ts`).
- **Structural design engine (IS 800 / IS 875 / IS 1893 / IS 2062)** — member design and utilization checks for the mounting structure under dead, wind, and seismic load combinations (`engine/StructuralDesignEngine.ts`).
- **2D & 3D frame finite-element solvers** — stiffness-matrix frame analysis for member forces and deflections (`engine/FrameSolver.ts`, `engine/Frame3DSolver.ts`).
- **Connection design (IS 800:2007 cl. 10)** — bolted and welded joint design, bearing/shear checks, base anchorage; drives **real hole positions on members** at joint intersections (`engine/ConnectionDesign.ts`).
- **Mounting structure engine** — parametric MMS geometry (rafters, purlins, columns, bracing) with standard profile presets (C-channel, etc., IS-standard sections) and a structure BOM (`engine/MountingStructureEngine.ts`, `engine/StandardPresets.ts`).
- **Tracker dynamics** — single-axis tracker natural-frequency extraction (generalized eigenvalue on FE stiffness/mass matrices) and fatigue screening (`engine/TrackerDynamics.ts`).
- **Structural calculation report** — printable calc report covering IS 875 wind, IS 1893 seismic, and IS 800 member checks, with each check labelled with its IS 800:2007 clause (e.g. buckling Cl. 7.5, bending Cl. 8.2, deflection Cl. 5.6.1, connections Cl. 10) (`engine/StructuralCalcReport.ts`).

### Geotech, terrain & civil

- **Geotechnical foundation model** — layered soil profile with effective stress, pile skin-friction/end-bearing capacity, pad (spread footing) bearing capacity, and required pile embedment depth (`engine/GeotechModel.ts`).
- **Pile schedule from terrain** — per-pile ground elevations and lengths from the DEM surface (`engine/TerrainModel.ts`).
- **Cut/fill estimate** — grading volume estimate to mean grade, feeding the BOM (`engine/TerrainModel.ts`).
- **Civil site & drainage design** — rational-method stormwater peak runoff and drain adequacy check, access road length/width, fencing length, and control-room foundation sizing, with a printable civil works report and DXF sheet (`engine/CivilSiteEngine.ts`).

### Fabrication drawings & CAD

- **Fabrication drawing set** — manufacturer-style multi-sheet A3 MMS package (HTML + inline SVG → print → PDF) modelled on a Tata-Power-type package: general arrangement, connection details, part sheets split by length, materials per IS 2062/IS 2102/IS 4759 galvanizing notes (`engine/FabricationDrawingSet.ts`, `fabricationParts.ts`, `fabricationGeometry.ts`).
- **Fabrication DXF export** — the same drawing set as native DXF in mm units with revision-history title blocks (`engine/FabricationDrawingSetDxf.ts`, `engine/DxfWriter.ts`).
- **Project-wide fabrication batch** — generates fabrication sets for every sub-array in a Web Worker so the UI stays responsive (`engine/FabricationBatch.ts`, `FabricationBatch.worker.ts`).
- **Built-in 2D CAD editor** — open, edit, and export AutoCAD DXF: LINE/CIRCLE/POLYLINE/TEXT on layers, select/move/delete, pan/zoom, pull the live solar design in as an editable drawing, overwrite guard (`views/CADEditorView.tsx`, `engine/DxfReader.ts`, `engine/CadDxfSerialize.ts`).
- **Layout & drawing-set DXF exports** — site layout DXF and a composed multi-sheet engineering drawing set opening with a **Drawing Register, General Notes & Legend sheet**, document-control (designed/checked/approved) fields, and dedicated earthing, lightning, and civil sheets (`engine/LayoutDxfExport.ts`, `engine/DrawingSetDxf.ts`).
- **GeoJSON export** — array tables, inverter pads, trench corridors, exclusion zones as CAD/GIS layers (`engine/DeliverablesExportEngine.ts`).
- **SVG drawing toolkit** — shared primitives for all sheet rendering (`engine/SvgDraw.ts`).

### BOM, costing & financials

- **Unified BOM engine** — aggregates modules, structure, electrical BoS (cables per IS 8130/IEC 60228, earthing per IS 3043, conduits per IS 9537, junction boxes per IEC 61439/IS 16242, connectors per IEC 62852…) into a spreadsheet-ready export (`engine/UnifiedBOMEngine.ts`).
- **Financial engine (India-first, fully configurable)** — CapEx → PM Surya Ghar subsidy → net metering year-1 savings → 25-year escalating cashflow → simple & discounted payback, ROI, IRR, NPV, LCOE, lifetime savings, CO₂ offset (CEA grid emission factor). Every assumption is an input, so any market works (`engine/FinancialEngine.ts`, `panels/FinancialPanel.tsx`).
- **Proposal document** — client-facing proposal PDF (`panels/ProposalDocument.tsx`).
- **Engineering report** — compiled engineering/executive report deliverable (`engine/DeliverablesExportEngine.ts`).
- **Design Basis Report (DBR)** — consolidated printable DBR with site data, applicable standards list (IS/IEC/IEEE editions), load assumptions, and electrical design criteria (`engine/DeliverablesExportEngine.ts`, `panels/RightPanel.tsx`).

### Component libraries & data import

- **PVsyst `.PAN` parser** — cell technology, STC ratings, temperature coefficients, diode model parameters, physical dimensions (`engine/ComponentLibraryEngine.ts`).
- **PVsyst `.OND` and CEC inverter data parsing/storage** (`engine/ComponentLibraryEngine.ts`).
- **Module selector** — searchable module database modal (`panels/ModuleSelectorModal.tsx`).

### Quality, DRC & productization

- **Design Rules Check (DRC) inspector** — evaluates the complete plant against NEC/IEC electrical rules, MPPT voltage windows, DC/AC ratio, voltage-drop limits, and arc-flash boundaries, plus **cross-discipline interface checks**: inverter AC output vs. transformer LV winding voltage, cable short-circuit withstand vs. prospective grid fault level, and spacing checks; findings categorized Error / Warning / Info (`engine/ProductizationEngine.ts`).
- **Undo/redo & presets** (`engine/ProductizationEngine.ts`, design store).

### UI / UX

- **Mobile-first responsive UI** — slide-in tool/properties drawers, bottom navigation, touch-friendly controls (`hooks/useIsMobile.ts`).
- **Keyboard shortcuts** (`hooks/useKeyboardShortcuts.ts`).
- **Panels** — energy calculation, sun path, financials, wire sizing, auto-stringing, fill-face settings, module selector, right-panel property editors.
- **Landing page** with product tour (`pages/LandingPage.tsx`).

---

## Standards referenced

| Domain | Standards |
| --- | --- |
| Structural steel design | IS 800:2007 (members, cl. 10 connections), IS 2062 (steel grades) |
| Wind loads | IS 875 Part 3 (India wind zones, terrain categories) |
| Seismic loads | IS 1893 (zone factors, response) |
| Fabrication / materials | IS 2102 (tolerances), IS 4759 (hot-dip galvanizing) |
| Electrical installation | NEC (Chapter 9 conduit fill, ampacity factors), IEC 60364 |
| Cables & conductors | IS 8130, IS 732, IS 2309, IEC 60228 |
| Earthing design | IS 3043, IEEE 80-2013 (conductor sizing, grid resistance, touch/step), IS 2629, IS 8309 |
| Lightning protection | IS/IEC 62305 (risk assessment, rolling sphere), IS 2309:1989 |
| Switchgear / enclosures | IEC 61439, IS 16242, IEC 60947 |
| PV connectors / fuses | IEC 62852, IEC 60269-6 (gPV) |
| Arc flash | IEEE 1584 |
| Voltage limits | ANSI C84.1 |
| Financial / grid | MNRE PM Surya Ghar subsidy slabs (2024), CEA CO₂ Baseline Database |

> Note: standards are referenced at the edition noted in each engine's source. Always verify against the current edition and local amendments before construction issue.

---

## Tech stack

- React 18 + TypeScript 5, Vite 4
- Zustand (state), Zod (schemas), React Router 6
- react-konva / Konva (2D canvas + CAD editor)
- three.js / @react-three/fiber / @react-three/drei / three-mesh-bvh (3D + ray casting)
- Web Workers + Comlink (shading, fabrication batch)
- Google Maps, Mapbox GL, Leaflet (mapping); GeoTIFF DEM utilities
- Recharts (charts), MUI + Ant Design + Tailwind CSS (UI)
- jsPDF / svg2pdf / @react-pdf/renderer (PDF deliverables)
- i18next (internationalization scaffolding)
- Vitest + fast-check (unit + property-based tests)

## Getting started

### Prerequisites

- Node.js 18+ and npm

### Install

```bash
npm install
```

### Configure environment

Copy the example env file and fill in your own keys:

```bash
cp .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `GOOGLE_MAPS_API_KEY` | Yes (for maps/satellite) | Google Maps Platform key. Restrict it by HTTP referrer. |
| `VITE_NREL_API_KEY` | Optional | NREL developer key for higher-resolution US irradiance (NSRDB). Falls back to NASA POWER if unset. |
| `ARKA360_API_KEY` / `ARKA360_BASE_URL` | Optional | External integration. |

### Run

```bash
npm run dev
```

Open the URL printed in the terminal (default http://localhost:5173).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Type-check and build for production |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run the test suite once (Vitest) |
| `npm run test:watch` | Run tests in watch mode |

## Project structure

```
src/
  components/
    solar-designer/      # Legacy/standalone designer components (SLD diagram, 3D viewer, roof mapper)
    solar-studio/        # Main studio app
      canvas/            # 2D Konva design canvas
      engine/            # 50+ calculation engines (+ 40+ test suites)
      panels/            # Right-panel property editors & modals (energy, financial, proposal…)
      store/             # Zustand store + types
      toolbar/           # Top bar, left toolbar, settings
      views/             # 2D / 3D / SLD / CAD-editor views
      hooks/             # Shared hooks (keyboard shortcuts, useIsMobile)
      utils/             # Geometry & serialization helpers
  pages/                 # Route pages (landing, studio)
  shared/                # Shared types, schemas, constants
  utils/                 # Cross-cutting utilities (SLD calculator, shadow engine, GeoTIFF, polygons)
docs/                    # CalculationEngine.md — traceable physics documentation
```

## Testing

- 51 Vitest suites (370 tests) covering the engines: energy yield, hourly simulation, shading geometry, structural design, connection design, frame solvers (2D/3D), seismic, geotech, tracker dynamics, protection coordination, arc flash, load flow, earthing, lightning, MV/HV, cable schedule, civil site, aux power/UPS, BESS, cable routing, DXF export, fabrication drawing sets, financials, uncertainty, and more.
- Property-based testing via fast-check.
- Run with `npm test`.

## Documentation

- [`docs/CalculationEngine.md`](docs/CalculationEngine.md) — every implemented physics/engineering formula (irradiance, transposition, diffuse, cell temperature, shading) with the exact source file it lives in, plus global assumptions, known limitations, and expected accuracy.

---

## Known issues & limitations

Honest list of what the current implementation approximates or does *not* yet do, so downstream users don't over-trust outputs:

- **Earthing mesh/step potentials use fixed grid assumptions.** Grid burial depth 0.5 m, mesh spacing 6 m, 60% of fault current dissipated to earth, and the grid conductor diameter taken as the electrode diameter. These assumptions are printed on the report/DXF sheet; verify against the final grid layout.
- **Cable schedule uses typical route lengths.** String runs (~45 m), inverter feeders, and PCC distance are representative defaults, not measured routes — reconcile with the cable-routing engine's actual lengths before procurement.
- **MV/HV design is single-transformer.** Transformer sizing, fault levels, and IDMT relay times cover one step-up transformer to the PCC; multi-transformer plants, switchgear/bay physical design, ABT metering panels, and a drawn MV SLD are not modelled.
- **Lightning assessment is simplified.** IEC 62305-2 risk uses a reduced parameter set (structure dimensions, flash density, LPS class); a full R1–R4 risk breakdown with loss factors is not implemented.
- **Tracker dynamics is screening-level.** Natural frequency and fatigue checks are for screening; project-specific wind-tunnel coefficients and OEM bearing/drive S-N data are still required for tracker certification (noted in `TrackerDynamics.ts`).
- **Connection design uses conservative placeholders.** Bearing coefficient kb = 0.5 pending final pitch/edge-distance detailing; site welds assume γ_mw = 1.5 (noted in `ConnectionDesign.ts`).
- **Cut/fill is an estimate.** Grading volume is grade-to-mean, not an optimized grading plan.
- **NREL NSRDB coverage is US/Americas only**; other regions fall back to NASA POWER monthly climatology (coarser than a bankable TMY unless a TMY file is imported).
- **Client-side only.** No backend: no multi-user collaboration, server-side persistence, or access control (auth/role types exist in `shared/` but are not enforced by a server).
- **Yield model not yet formally benchmarked** against PVsyst/SAM reference cases (accuracy notes exist in `docs/CalculationEngine.md`).
- **New-engine test depth varies.** The earthing and cable-schedule engines have value-asserting tests; the lightning, MV/HV, civil, and aux-power suites are still smoke-level and should grow reference-value assertions.

## Future scope (roadmap)

Prioritized items to reach a complete professional EPC design package:

1. **Yield validation suite** — documented benchmark against PVsyst/SAM for 2–3 reference sites (the 8760 CSV export needed for comparison already exists).
2. **Measured cable routes in the cable schedule** — feed `CableRoutingEngine` route lengths into `CableScheduleEngine` instead of typical defaults; add a termination schedule and trench cross-section details.
3. **Deeper MV/HV** — multi-transformer collector layouts, MV switchgear/bay arrangement drawing, ABT metering, plant-level MV SLD sheet, CEA connectivity checks (ride-through, reactive capability).
4. **Full IEC 62305-2 risk assessment** — complete R1–R4 loss-factor model, protection-angle method alongside rolling sphere, and LA placement on the layout plan.
5. **Earthing grid layout on the plan** — draw the actual grid/electrode layout on the site plan and derive grid length/mesh spacing from it instead of perimeter heuristics.
6. **Grading optimization** — replace the grade-to-mean cut/fill estimate with an optimized grading plan.
7. **Clause references in electrical reports** — the structural report prints IS 800 clauses; extend the same treatment to the electrical/earthing reports (IS 3043, IEEE 80, IEC 60364 clauses).
8. **Structure-vs-module interface DRC** — bolt-pattern/clamp-zone compatibility check between the mounting structure and the selected module.

## Good to have

Lower-priority ideas worth capturing:

- Complete PVsyst round-trip (finish `.OND` coverage, export comparison runs).
- SCADA / communication architecture drawing.
- Module-cleaning water demand estimate; safety signage schedule in the BOM.
- IFC/BIM export of the mounting structure.
- Backend persistence, multi-user collaboration, and role-based access (types already scaffolded in `shared/`).
- i18n content beyond the scaffolding (i18next is wired in).
- Report theming / white-labelling for EPC branding.
- Monte-Carlo financial sensitivity (tariff, degradation, CapEx bands).
- Horizon import from PVGIS/SRTM services in one click.
- DXF reader coverage beyond the common ASCII entity set (splines, hatches, blocks-in-blocks).

## Engineering disclaimer

All engines are implemented to the referenced standards and documented formulas, and are covered by unit tests — but outputs are **design aids, not certified engineering**. Structural, electrical, and geotechnical results must be reviewed and stamped by a licensed professional engineer before fabrication or construction. Screening-level modules (tracker dynamics, cut/fill, connection detailing placeholders) are explicitly flagged in [Known issues & limitations](#known-issues--limitations).

## Security note

Client-side map keys are shipped to the browser by design. Always restrict your Google Maps key by HTTP referrer (and API) in the Google Cloud Console. Never commit private/server secrets to the repository.

## License

See [LICENSE](LICENSE).
