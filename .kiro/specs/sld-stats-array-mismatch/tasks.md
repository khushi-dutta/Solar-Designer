# Implementation Plan

- [x] 1. Write bug-condition exploration property tests (BEFORE any fix)
  - **Property 1: Bug Condition** - SLD Stats / Array Mismatch Counterexamples
  - **CRITICAL**: These tests MUST FAIL on the current unfixed `SLDView.tsx` derivation - the failures confirm the bugs exist
  - **DO NOT attempt to fix the tests or the code when they fail** in this task
  - **NOTE**: These tests encode the expected correct behavior - they will validate the fix once they pass after implementation (tasks 8-9)
  - **GOAL**: Surface concrete counterexamples that demonstrate each of Bug 1, Bug 2, and Bug 3
  - **Scoped PBT Approach**: The listed defects are deterministic, so scope each property to the concrete failing case(s) from the design's "Examples" and "Exploratory Bug Condition Checking" sections for reproducibility, then widen with `fast-check` generators where noted
  - Add `fast-check` as a dev dependency first (see task 2) OR write the initial exploration cases as plain vitest assertions if isolating dependency install; property generalization can follow once `fast-check` is present
  - Create `src/components/solar-studio/views/__tests__/sldModel.exploration.test.ts` and drive the CURRENT `data` useMemo derivation logic (extract-and-import, or replicate the exact current formulas: `modulesPerString = round(sum/totalStrings)`, `stringVoc = modSpec.voc * modulesPerString`, `arr.stringSizes[0]`, `maxShown = 16`) so the tests exercise today's behavior
  - Write the following exploration cases (each expected to FAIL on unfixed code):
    - **Multi-inverter scope mismatch**: two inverters (66 and 60 modules). Assert the drawn sheet's scope `modules === 66` (inverter-1's own total), NOT the project total `126`. Unfixed prints `126` in SUMMARY with no scope label → FAILS
    - **Non-uniform summary [22, 22, 18]**: one inverter, strings `[22, 22, 18]`. Assert the array summary reports per-string counts `[22, 22, 18]`. Unfixed uses `arr.stringSizes[0]` → "3 STRINGS X 22" → FAILS for string 3
    - **Truncated drawing**: one string of `22`. Assert drawn rectangle count `=== 22`. Unfixed draws `min(22, 16) = 16` rectangles + "+6" label → FAILS
    - **Averaged electrical values (871.5 V vs actual [913, 913, 747])**: one inverter, strings `[22, 22, 18]`, `voc = 41.5`, `vmpp = 34.5`. Assert per-string derived `voc === [913, 913, 747]` and `vmpp === [759, 759, 621]`, and that a per-string + range display would show `Range: 747–913 V`. Unfixed computes `modulesPerString = round(62/3) = 21` → single `stringVoc = 871.5`, `stringVmpp = 724.5` → FAILS
    - **Export page count (1 vs N)**: a 66-inverter project. Assert "Export All" would yield `66` PDF pages (page count === number of inverters with strings). Unfixed `handleExport` serializes only one `#sld-svg` → 1 page → FAILS
    - **Edge — string of exactly 16 (boundary)**: assert drawn count `=== 16` (may PASS on unfixed; documents the 16/17 boundary)
  - Run tests on UNFIXED code: `npm run test -- sldModel.exploration`
  - **EXPECTED OUTCOME**: The five bug cases FAIL (proving the bugs exist); the boundary case may pass
  - Document the observed counterexamples in the test file as comments: scope modules `126 ≠ 66`; written per-string count `22 ≠ 18` for string 3; drawn rects `16 ≠ 22`; per-string Voc `871.5 ≠ [913, 913, 747]`; exported pages `1 ≠ 66`
  - Mark this task complete once the tests are written, run, and the failures are documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8_

- [x] 2. Add dependencies
  - Add `fast-check` as a **dev** dependency: `npm install --save-dev fast-check`
  - Add `jspdf` and `svg2pdf.js` as **runtime** dependencies for multi-page PDF export: `npm install jspdf svg2pdf.js`
  - Pin to explicit versions; verify install with `npm run test` (existing suite still green) and that `vite` build resolves the new imports
  - _Design: Testing Strategy (fast-check), Fix Implementation §11 (jspdf + svg2pdf.js)_
  - _Requirements: 2.8_

- [x] 3. Extract pure, testable derivation helpers into `sldModel.ts`
  - Create `src/components/solar-studio/views/sldModel.ts` and move/extract the pure derivation logic out of `SLDView.tsx`'s `data` useMemo so correctness is assertable on plain descriptors (not SVG pixels)
  - _Design: Fix Implementation §1 (Extract pure derivation helpers), §2_

  - [x] 3.1 Define source-data types and `isBugCondition`
    - Define `StringSource = { id: string; moduleCount: number; mpptId: number }`, `InverterScope`, `ProjectTotals`, `ArraySummary`, `StringElectrical` types (per Glossary)
    - Implement `isBugCondition(X)`: `multiInverter = count(inverters with strings) > 1`; `nonUniformOrTruncated = some inverter has non-equal `moduleIds.length` across strings OR some string `> 16`; return `multiInverter || nonUniformOrTruncated`
    - _Design: Bug Condition (Formal Specification)_
    - _Requirements: 1.1, 1.3, 1.4_

  - [x] 3.2 Implement `toStringSources` (source data only, no voltages)
    - `toStringSources(inv): StringSource[]` maps store `DesignString[]` → `{ id: s.id, moduleCount: s.moduleIds.length, mpptId: s.mpptIndex }` (from `store/types.ts` `DesignString.id` / `moduleIds` / `mpptIndex`)
    - Store NO `voc`/`vmpp` on the source shape - this is the only per-string state carried on `InverterCalc.strings`
    - _Design: Fix Implementation §1, §2; Glossary (String Source Data)_
    - _Requirements: 2.10, 2.12_

  - [x] 3.3 Implement `calculateElectrical` (derive-on-demand) and `buildStringElectricals`
    - `calculateElectrical(string, modSpec): StringElectrical` → `{ voc: modSpec.voc * string.moduleCount, vmpp: modSpec.vmpp * string.moduleCount, isc: modSpec.isc, impp: modSpec.impp }` (isc/impp module-level, NOT multiplied)
    - `buildStringElectricals(inv, modSpec)` → `toStringSources(inv).map(s => calculateElectrical(s, modSpec))`; NOT a persisted field — recomputed on demand
    - _Design: Fix Implementation §1, §2; Glossary (calculateElectrical, buildStringElectricals)_
    - _Requirements: 2.10, 2.11, 2.12_

  - [x] 3.4 Implement scope / totals / summary descriptor builders
    - `buildInverterScope(calc, index): InverterScope` → `{ inverterLabel: "INVERTER-" + pad(index+1), modules: calc.totalModules, strings: calc.totalStrings, arrayKwp: calc.arrayKwp }`
    - `buildProjectTotals(calcs): ProjectTotals` → `{ systemKwp, totalModules, totalStrings, totalInverterKw }` (same sums, now an explicit distinct object)
    - `buildArraySummary(inv): ArraySummary` → split the selected inverter's strings into display groups; per group return `{ stringId, stringNo, actualPanelCount }[]` where `actualPanelCount = moduleIds.length` (NO `stringSizes[0]`, NO `round(panels/count)`)
    - _Design: Fix Implementation §1, §5, §6, §7; Correctness Properties 1, 2_
    - _Requirements: 2.1, 2.2, 2.3, 2.7_

  - [x] 3.5 Implement the countable panel-layout helper
    - Add a pure layout helper (e.g. `layoutPanels(count, colsPerRow)`) that wraps `count` panels into rows of a fixed columns-per-row grid and returns positions whose total drawn count `=== count` for all counts (no `maxShown` cap, no "+N")
    - Return enough info for `ArrayGroupBlock` to recompute box height from the wrapped row count
    - _Design: Fix Implementation §8; Correctness Property 2_
    - _Requirements: 2.4, 2.5_

- [x] 4. Wire per-inverter sheet model into the `data` useMemo and `SLDView`
  - _Design: Fix Implementation §2, §4, §5, §6; Correctness Properties 1, 4_

  - [x] 4.1 Remove averaging from the `data` useMemo; carry source list
    - In `SLDView.tsx` `data` useMemo: DELETE `modulesPerString = round(sum/totalStrings)`, `stringVoc = modSpec.voc * modulesPerString`, `stringVmpp = modSpec.vmpp * modulesPerString` and remove them from the `InverterCalc` interface/push
    - Add `strings: StringSource[]` to `InverterCalc` sourced from `toStringSources(inv)`; keep `totalStrings`, `totalModules`, `arrayKwp` and all rating fields unchanged
    - Compute `arrayKwp = modSpec.wattage * totalModules / 1000` per inverter
    - _Bug_Condition: isBugCondition(X) — non-uniform strings OR multi-inverter_
    - _Expected_Behavior: derive electricals on demand from actual per-string counts; no averaged/first-string values_
    - _Preservation: uniform strings ⇒ derived Voc/Vmpp equal legacy averaged values (Req 3.6)_
    - _Requirements: 2.10, 2.12_

  - [x] 4.2 Add `selectedInverter` state and replace `primary`
    - Add `selectedInverter` state (index into `calcs`) to `SLDView`; replace every use of `primary = calcs[0]` with `calcs[selectedInverter]` in the diagram body, DCDB label, DC/AC cable tags, and inverter photo
    - `data` memo still computes ALL `calcs` and project totals via `buildProjectTotals`
    - _Bug_Condition: isBugCondition(X) — multiInverter_
    - _Expected_Behavior: each inverter is a first-class sheet driven by selection_
    - _Requirements: 2.1, 2.6_

  - [x] 4.3 Add the inverter selector UI (outside the SVG)
    - Render a selector/pagination near the Export controls (e.g. "◀ INVERTER 3 of 66 ▶" plus a dropdown) that sets `selectedInverter`; only list inverters with strings
    - _Requirements: 2.1, 2.6_

  - [x] 4.4 Draw the per-inverter scope header
    - In `MainDiagram`, draw a clearly labeled scope line sourced from `buildInverterScope(selectedCalc, selectedInverter)`: `SLD FOR {inverterLabel} — PV Modules: {modules}, Strings: {strings}, DC Capacity: {arrayKwp} kWp`
    - _Bug_Condition: isBugCondition(X)_
    - _Expected_Behavior: per-inverter scope figures equal the selected inverter's own totals_
    - _Requirements: 2.1_

  - [x] 4.5 Add a separate, clearly labeled PROJECT TOTALS block
    - In `TitleStrip` (SUMMARY) and/or `BottomTitleBar`, move whole-project figures under an explicit "PROJECT TOTALS (ALL INVERTERS)" heading, visually distinct from the per-inverter scope; relabel "TOTAL NO. OF PV MODULES" to make clear it is a project total
    - _Bug_Condition: isBugCondition(X) — multiInverter_
    - _Expected_Behavior: project totals shown in a distinct labeled section, never conflated with a single inverter_
    - _Requirements: 2.2, 2.7_

- [x] 5. Non-uniform summary text and countable drawing
  - _Design: Fix Implementation §7, §8; Correctness Property 2_

  - [x] 5.1 Rewrite the array summary text to enumerate actual per-string counts
    - In `MainDiagram` replace the `ARRAY k = N STRINGS X {arr.stringSizes[0]} PANEL EACH STRING` text with per-string enumeration from `buildArraySummary` (e.g. "STRING n (S0n): m PANELS" or "ARRAY k = [22, 22, 18]"); remove `arr.stringSizes[0]`
    - _Bug_Condition: isBugCondition(X) — non-uniform strings_
    - _Expected_Behavior: written per-string count equals each string's actual moduleIds.length_
    - _Requirements: 2.3, 2.5_

  - [x] 5.2 Make `PanelString` draw a countable number of rectangles
    - Remove the `maxShown = 16` cap and the "+N" label; use the layout helper (task 3.5) to wrap panels into rows so drawn rectangle count `=== count`; keep a small "= 22" numeric label for quick verification
    - _Bug_Condition: isBugCondition(X) — string > 16 OR non-uniform_
    - _Expected_Behavior: drawn rectangle count equals actual panel count, countable_
    - _Requirements: 2.4, 2.5_

  - [x] 5.3 Recompute `ArrayGroupBlock` (and `MainDiagram` box heights) from actual counts
    - Remove `perString = round(panels / stringCount)`; drive per-string rows and box height (`boxH`, `box1H`/`box2H`) from actual `moduleIds.length` and the wrapped row layout
    - _Bug_Condition: isBugCondition(X) — non-uniform / truncated_
    - _Expected_Behavior: no averaged/first-string figure used in the drawing or box sizing_
    - _Requirements: 2.4, 2.5, 2.12_

- [x] 6. Per-string electrical display and per-string MPPT / cold-Voc validation
  - _Design: Fix Implementation §3, §9; Correctness Property 3_

  - [x] 6.1 Render per-string electrical values AND the min–max range
    - Where the sheet showed one representative Voc/Vmpp, call `buildStringElectricals(selectedCalc.inv, modSpec)` at render time and render BOTH per-string values (labeled by string ID, e.g. "S01: 913 V, S02: 913 V, S03: 747 V") AND the range ("Range: 747–913 V"); analogous Vmpp line
    - For uniform strings all values are equal and the range collapses to the single legacy value
    - _Bug_Condition: isBugCondition(X) — non-uniform strings_
    - _Expected_Behavior: per-string variation made explicit; voltages = modSpec × actual count_
    - _Preservation: uniform ⇒ range collapses to the identical legacy single value (Req 3.6)_
    - _Requirements: 2.10, 2.11_

  - [x] 6.2 Per-string cold-Voc / MPPT-window validation with specific string flagging
    - For each string in the selected inverter: compute Voc via `calculateElectrical`, apply the cold correction `vocAtMinTemp = modSpec.voc * (1 + modSpec.tempCoeffVoc * (ambientTempMin - 25))` scaled by the string's actual `moduleCount` (reuse the approach in `src/utils/sld-calculator.ts`), then check corrected cold Voc against `maxInputVoltage * 0.95` and the MPPT window (`minMpptVoltage`/`maxMpptVoltage`)
    - Flag the specific violating string ID(s) individually — no single averaged verdict
    - _Bug_Condition: isBugCondition(X) — non-uniform strings_
    - _Expected_Behavior: validation runs per actual string, flags specific string IDs_
    - _Requirements: 2.10, 2.12_

  - [x] 6.3 DCDB label from the selected inverter's actual totalStrings
    - Change the DCDB photo label from `primary.totalStrings` to the selected inverter's actual `totalStrings` ("DCDB {n} IN {n} OUT"), consistent with the strings drawn on that sheet
    - _Bug_Condition: isBugCondition(X)_
    - _Expected_Behavior: DCDB count matches drawn strings, no averaging_
    - _Requirements: 2.5, 2.12_

- [x] 7. Export: preserve single-sheet SVG, add constant-memory multi-page PDF
  - _Design: Fix Implementation §10, §11; Correctness Property 4_

  - [x] 7.1 Preserve single current-sheet SVG export
    - Keep `handleExport` serializing `#sld-svg`; because the SVG now reflects `selectedInverter`, the exported file matches the viewed sheet. Do not change this convenience path's behavior
    - _Preservation: single-sheet SVG export unchanged (Req 3.4)_
    - _Requirements: 2.9, 3.4_

  - [x] 7.2 Implement `handleExportAll` — constant-memory multi-page PDF
    - Add `handleExportAll` that produces one PDF page per inverter with strings using `jspdf` + `svg2pdf.js`
    - Render each inverter's sheet to a serializable SVG (prefer `renderToStaticMarkup` offscreen so export does not depend on the visible selection), embed via `svg2pdf` then `doc.addPage()`
    - Use a strict **render → add-page → discard** loop holding at most ONE SVG in memory at a time (do not retain an array of all SVGs); `await` a microtask/`requestAnimationFrame` between pages
    - Show a progress indicator ("Generating sheet 12 of 66…"); place "Export All PDF" (primary) next to "Export SVG" (convenience)
    - **Security/robustness note**: guard against empty `calcs`; ensure the loop yields so the UI stays responsive for hundreds of pages
    - _Bug_Condition: isBugCondition(X) — multiInverter_
    - _Expected_Behavior: page count equals number of inverters with strings; constant peak memory_
    - _Requirements: 2.6, 2.8_

- [x] 8. Verify bug-condition exploration tests now pass
  - **Property 1: Expected Behavior** - SLD Stats / Array Mismatch Fixed
  - **IMPORTANT**: Re-run the SAME tests from task 1 (adapted to import the extracted `sldModel.ts` helpers) - do NOT write new assertions for the same cases
  - Run `npm run test -- sldModel.exploration`
  - **EXPECTED OUTCOME**: All bug cases now PASS — scope modules `= 66`, per-string counts `= [22, 22, 18]`, drawn count `= 22`, per-string Voc `= [913, 913, 747]`, export page count `= 66`
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.10, 2.11, 2.12_

- [x] 9. Write full property-based and unit test suite for all design properties
  - Create `src/components/solar-studio/views/__tests__/sldModel.test.ts` using `fast-check`; generators produce random inverter/string configurations and module specs
  - _Design: Testing Strategy (Unit Tests, Property-Based Tests, Preservation Checking)_

  - [x] 9.1 **Property 1: Bug Condition** - Per-inverter scope labeled and self-consistent
    - For random multi-inverter configs, `buildInverterScope(selectedCalc, i)` figures equal that inverter's own totals and NEVER the project sums; `buildProjectTotals` is a distinct object
    - Include `isBugCondition` truth-table unit tests (single-uniform-≤16 → false; multi-inverter → true; non-uniform → true; any string >16 → true)
    - _Requirements: 2.1, 2.2_

  - [x] 9.2 **Property 2: Bug Condition** - Written and drawn counts match actual per-string counts
    - For random non-uniform / long-string configs, `buildArraySummary` written counts and the layout-helper drawn counts both equal each string's `moduleIds.length`; layout helper drawn count equals input count for counts 1..40 (including 16/17 boundary)
    - _Requirements: 2.3, 2.4, 2.5_

  - [x] 9.3 **Property 3: Bug Condition** - Electricals derived on demand, no averaging, no stored voltages
    - For random configs and module specs, every `calculateElectrical(s, modSpec)` satisfies `voc = modSpec.voc * moduleCount`, `vmpp = modSpec.vmpp * moduleCount`, `isc = modSpec.isc`, `impp = modSpec.impp`
    - Assert the persisted per-string shape exposes only `{ id, moduleCount, mpptId }` (no voltage fields); `buildStringElectricals` for `[22, 22, 18]` gives `voc = [913, 913, 747]`, `vmpp = [759, 759, 621]`
    - Per-string MPPT validation unit test: a string whose cold-corrected Voc exceeds `maxInputVoltage * 0.95` has its `id` flagged; a within-window string is not
    - _Requirements: 2.10, 2.11, 2.12_

  - [x] 9.4 **Property 3b: Bug Condition** - No drift under edits
    - For a random string source, mutating `moduleCount` and re-calling `calculateElectrical` yields `voc = modSpec.voc * newModuleCount` with no stale value (electricals track counts because they are never stored)
    - _Requirements: 2.10, 2.12_

  - [x] 9.5 **Property 4: Bug Condition** - One sheet per inverter and multi-page export
    - For random multi-inverter configs, the number of built sheets and the "Export All" page count both equal the number of inverters with strings
    - _Requirements: 2.6, 2.7, 2.8, 2.9_

  - [x] 9.6 **Property 7: Conservation** - Inverter module conservation
    - For every generated inverter, `sum(string.moduleCount for string in inverter.strings) === inverter.totalModules`
    - _Requirements: 2.1, 2.12_

  - [x] 9.7 **Property 8: Conservation** - Project module conservation
    - For every generated project, `sum(inverter.totalModules for inverter in project.inverters) === project.totalModules`
    - _Requirements: 2.2, 2.7_

- [x] 10. **Property 2: Preservation** - Single uniform inverter and empty state unchanged
  - **IMPORTANT**: These are the preservation/regression tests. Verify they PASS after the fix (and, for the observed-behavior cases, that they capture legacy behavior)
  - In `sldModel.test.ts`, add preservation property tests over inputs where `isBugCondition(X)` is false (≤1 inverter with strings, all strings equal length and ≤16):
    - **Property 4/6 (fast-check) — uniform ⇒ legacy Voc/Vmpp**: derived `calculateElectrical` values equal the legacy averaged `stringVoc = modSpec.voc * round(totalModules/stringCount)` / `stringVmpp` (Req 3.6)
    - **Scope == totals**: fixed scope `modules/strings/arrayKwp` equal the project totals and equal legacy values
    - **Ratings identical**: fuse/breaker/isolator/DC & AC cable outputs byte-identical to the original standards-based helpers for the same inputs (Req 3.3)
    - **Drawn == length**: drawn rectangle count equals string length for ≤16 strings; no "+N" ever appears
    - **Empty state preserved**: no inverter with strings → empty-state model / null `data` (Req 3.2)
  - Add an integration assertion that "Export SVG" still serializes an `#sld-svg` element (Req 3.4) and equipment photos / cable runs / title strip / bottom bar keep their layout except for the labeling/counting corrections (Req 3.5)
  - Run on the FIXED code — **EXPECTED OUTCOME**: all preservation tests PASS
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 11. Checkpoint - Ensure all tests pass
  - Run the full suite: `npm run test`
  - Confirm exploration tests (task 1/8), all property + unit tests (task 9), and preservation tests (task 10) pass, with no regressions in the existing `__tests__` suites
  - Run the type check / build (`npm run build` or `tsc`) to confirm the new `sldModel.ts` types and `SLDView.tsx` wiring compile
  - Ensure all tests pass; ask the user if questions arise
