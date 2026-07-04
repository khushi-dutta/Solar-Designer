# SLD Stats / Array Mismatch Bugfix Design

## Overview

The Single-Line Diagram generator (`src/components/solar-studio/views/SLDView.tsx`) currently produces a sheet whose written numbers contradict what it draws, and whose electrical figures are computed from an averaged string length. On a screenshot-confirmed ~957.6 kWp / 2394-panel plant (roughly 66 inverters of ~15 kW each), the header reports the whole-project totals while the body draws a single inverter's 3 strings, and the other ~65 inverters are unreachable and unexportable. Three defects cause this:

- **Bug 1 — Project totals conflated with a single inverter's scope.** The `data` useMemo computes per-inverter `calcs` plus whole-project `systemKwp` / `totalModules` / `totalStrings`, then draws **only** `primary = calcs[0]` in the diagram body while the SUMMARY block and the bottom title bar print the whole-project totals. A user sees "3286 modules / 1314.4 kWp" beside a diagram containing 3 strings and cannot reconcile them.
- **Bug 2 — Drawn tables do not match the written string/panel summary.** The green array summary box states each array as "N STRINGS X `arr.stringSizes[0]` PANEL EACH STRING" (assumes every string equals the first string's length), and `PanelString` caps drawn rectangles at `maxShown = 16` with a "+N" label. Neither the written per-string count nor the drawn rectangle count reflects the real per-string module counts for non-uniform strings.
- **Bug 3 — String electrical values computed from an averaged module count.** The `data` useMemo computes `modulesPerString = round(sum(moduleIds.length) / totalStrings)` and derives `stringVoc = modSpec.voc * modulesPerString` and `stringVmpp = modSpec.vmpp * modulesPerString` — a single averaged voltage per inverter. For non-uniform strings (e.g. 22/22/18) an 18-module string genuinely has a different Voc/Vmpp than a 22-module string, so the printed voltages and any MPPT-window validity derived from them are inaccurate. Both the graphics **and** the electrical calculations must derive from the actual per-string module counts.

The fix has four decisive parts, matching the user's confirmed design decisions:

1. **One SLD sheet per inverter is THE document model (Bug 1, Req 2.6/2.7).** Every inverter that has strings gets its own full sheet — this is the committed model, not a "primary shown" fallback. Each sheet's scope label and summary reflect *that inverter's* PV module count, string count, and DC capacity (`arrayKwp`). Whole-project totals are still shown, but in a clearly labeled, visually distinct "PROJECT TOTALS" block so the two scopes are never conflated. A UI inverter selector lets the user navigate sheets.
2. **"Export All" as a multi-page PDF is the primary export workflow (Bug 1, Req 2.8/2.9).** For a large plant (~66 sheets in the real example), the user exports every inverter's sheet as a single multi-page PDF (one page per inverter). Single current-sheet SVG export is retained as a convenience path.
3. **Model strings as SOURCE DATA and derive electrical values ON DEMAND (Bug 3, Req 2.10/2.11).** The persisted per-string model stores **only source data** — `{ id, moduleCount, mpptId }` — never voltages. The hierarchy is modeled explicitly: **Project → Inverter → MPPT → String → moduleCount**. Electrical values are **computed on demand** by a pure function `calculateElectrical(string, moduleSpec): { voc, vmpp, isc, impp }` where `voc = moduleSpec.voc * string.moduleCount`, `vmpp = moduleSpec.vmpp * string.moduleCount`, `isc = moduleSpec.isc`, and `impp = moduleSpec.impp`. Nothing stores `voc`/`vmpp` alongside `moduleCount`, so the two can never drift: if a module count is edited, the derived voltages update automatically at the next render/validation. Where the sheet previously showed one representative Voc/Vmpp, the fix shows **both** the per-string values **and** the min–max range (e.g. "String 1: 913 V, String 2: 913 V, String 3: 747 V — Range: 747–913 V"); field engineers troubleshoot individual strings, so per-string values matter, while the range is the honest summary.
4. **Eliminate all averaging and first-string assumptions everywhere (Bug 2 + Bug 3, Req 2.12).** `modulesPerString = round(totalModules / stringCount)`, `perString = round(panels / stringCount)`, and `arr.stringSizes[0]` are removed from rendering, the summary, DCDB counts, MPPT checks, and electrical figures. Every figure derives from the actual per-string module counts (`string.moduleIds.length`), and drawn rectangles are countable (no `maxShown` truncation). **MPPT/max-input-voltage validation runs per string** (not on an average): for each string, `calculateElectrical` gives its Voc, cold-temperature correction is applied (the same `vocAtMinTemp` approach already in `src/utils/sld-calculator.ts`, applied to the string's actual length), and the corrected Voc is checked against the inverter's max DC input voltage and the MPPT voltage window; the specific violating string(s) are flagged.

The core structural change is to **extract the data derivation into pure, testable helper functions** that map design input to per-inverter *scope descriptors*, *array/string summary descriptors*, and — for electrical figures — a pure **derive-on-demand** function (`calculateElectrical`) mapped over the string source list. The React SVG components then render from those descriptors, calling `calculateElectrical` at render time. This makes the correctness properties assertable on plain data (descriptors) rather than on rendered SVG pixels, and guarantees electrical values are always consistent with the current module counts because they are never stored. For uniform strings, the per-string derivation reduces to the same single value as the legacy averaged computation, so uniform designs are unaffected (preservation, Req 3.6).

**String identity (data model).** Each string carries a stable **string ID** (the store's `DesignString.id`, surfaced for display as e.g. "S01", "S02", "S03"). This matters because future features — fault reports, commissioning reports, IV-curve testing, maintenance records, and MPPT assignments — all reference strings by ID. Summary rows and per-string labels can display this ID. The store model already provides both the string `id` and the MPPT assignment (`DesignString.mpptIndex` under a given `inverterPlacementId`), so the `{ id, moduleCount, mpptId }` source shape is a thin mapping layer over existing store data (see Fix Implementation), not a new persisted field — `id` maps to `DesignString.id`, `moduleCount` to `moduleIds.length`, and `mpptId` to `mpptIndex`.

## Glossary

- **Bug_Condition (C)**: The condition that triggers a mismatch — either more than one inverter has strings (project totals differ from the primary inverter's scope), or at least one inverter has non-uniform string sizes / a string longer than the old drawable cap (16). Non-uniform strings drive both the wrong per-string panel-count summary (Bug 2) and the inaccurate averaged electrical values (Bug 3). Formalized in `isBugCondition`.
- **Property (P)**: The desired behavior — each inverter gets its own labeled, self-consistent sheet; project totals live in a separate labeled block; the written + drawn per-string panel counts equal the actual per-string module counts; per-string electrical values equal `modSpec × actual count`; and "Export All" produces one PDF page per inverter.
- **Preservation**: For a single inverter whose strings are all equal length (and none longer than 16), the fixed render must be equivalent to the original render — same scope figures, same ratings, same layout/styling, and (Req 3.6) the same string Voc/Vmpp, because deriving from each string's actual count and averaging yield the same result when all strings are equal.
- **DesignInverter**: Store type (`store/types.ts`) with `strings: DesignString[]`; each `DesignString` has a stable `id: string`, an `mpptIndex: number`, an `inverterPlacementId: string`, and `moduleIds: string[]` whose length is the string's actual panel count. The store therefore **already** provides string identity and MPPT assignment — the fix does not need to add new persisted fields.
- **String Source Data (`StringSource`)**: The minimal persisted-shape model per string — `{ id, moduleCount, mpptId }` — mapped from the store (`id ← DesignString.id`, `moduleCount ← moduleIds.length`, `mpptId ← mpptIndex`). This is the **only** per-string state; it stores **no** voltages, so `moduleCount` and any electrical figure can never drift out of sync. The explicit hierarchy is Project → Inverter → MPPT → String → moduleCount.
- **String ID**: The stable identifier of a string (`DesignString.id`), surfaced for display as e.g. "S01"/"S02"/"S03". Future features (fault reports, commissioning reports, IV-curve testing, maintenance, MPPT assignments) reference strings by this ID; summary rows and per-string labels can display it.
- **`calculateElectrical(string, moduleSpec)`**: The pure **derive-on-demand** function that computes a string's electrical values from source data: returns `{ voc = moduleSpec.voc * string.moduleCount, vmpp = moduleSpec.vmpp * string.moduleCount, isc = moduleSpec.isc, impp = moduleSpec.impp }`. It is called at render/validation time; its result is a **transient computed value, never stored**. This is the single source of truth for all string electrical figures and per-string MPPT/cold-Voc checks.
- **InverterCalc**: Per-inverter computed record in `SLDView.tsx` (`totalStrings`, `totalModules`, `arrayKwp`, plus electrical/protection/cable fields). After the fix, the scalar `modulesPerString`, `stringVoc`, and `stringVmpp` are removed and the model carries the per-string **source** list `strings: StringSource[]` (`{ id, moduleCount, mpptId }[]`). It stores no per-string voltages; any consumer that needs voltages calls `calculateElectrical` over this list at render/validation time.
- **primary**: `calcs[0]` — currently the only inverter drawn. After the fix, "primary" is replaced by an explicitly *selected* inverter index driving one full sheet; every inverter is its own sheet.
- **Scope Descriptor (`InverterScope`)**: A pure data object describing what a single sheet draws — `{ inverterLabel, modules, strings, arrayKwp }` — used for the per-inverter header/label (new helper `buildInverterScope`).
- **Array/String Summary Descriptor (`ArraySummary`)**: A pure data object listing, per displayed array group, each string's `stringNo` and `actualPanelCount` (new helper `buildArraySummary`); the single source of truth for both the written summary and the drawn rectangles.
- **Per-String Electrical Descriptor (`StringElectrical`)**: The **RETURN TYPE** of `calculateElectrical` — a transient computed value `{ voc, vmpp, isc, impp }` (optionally carrying the source `id`/`moduleCount` for labeling). It is **not stored state**; it is produced on demand from `StringSource` + `ModuleSpec` at render/validation time and discarded. Deriving on demand rather than persisting a `StringElectrical` alongside `moduleCount` is what prevents state duplication and drift. `isc`/`impp` are module-level (not multiplied by count).
- **`buildStringElectricals(inv, modSpec)`**: A pure **derive-on-demand mapping** — `inv.strings.map(s => calculateElectrical(s, modSpec))` — that produces the transient `StringElectrical[]` for a sheet at render/validation time. It is **not** a persisted field on `InverterCalc`; it is recomputed whenever voltages are needed.
- **Electrical Display (per-string AND range)**: The sheet shows **both** the per-string values **and** the range — e.g. "String 1: 913 V, String 2: 913 V, String 3: 747 V — Range: 747–913 V". Per-string values let field engineers troubleshoot an individual string; the range is the honest one-line summary. For uniform strings every per-string value is equal and the range collapses to that single value, identical to the legacy number.
- **Per-String MPPT Validation**: Validation runs **per string**, never on an average. For each string: compute Voc via `calculateElectrical`, apply cold-temperature correction (the `vocAtMinTemp` approach in `src/utils/sld-calculator.ts`, using the string's actual length), then check the corrected cold Voc against the inverter's max DC input voltage and the MPPT voltage window (`minMpptVoltage`/`maxMpptVoltage`). The specific string(s) that violate a limit are flagged individually.
- **Export All (multi-page PDF)**: The primary export workflow — iterates every inverter's sheet, renders each to SVG, and assembles a one-page-per-inverter PDF. Contrasted with the single-sheet SVG export (convenience path).
- **arrayKwp**: A single inverter's DC capacity (kWp) = `modSpec.wattage * that inverter's totalModules / 1000`.

## Bug Details

### Bug Condition

The bug manifests when either (a) a project has more than one inverter with strings, so whole-project totals no longer equal the drawn (primary) inverter's scope and only the one visible SVG is exportable; or (b) an inverter has strings of differing module counts, or a string longer than the old draw cap of 16, so the written `stringSizes[0]`-based summary and the truncated `PanelString` rectangles no longer match the strings' actual panel counts, **and** the averaged `modulesPerString`-based `stringVoc` / `stringVmpp` no longer reflect any real string's voltage. The same non-uniform condition drives both the summary/drawing mismatch (Bug 2) and the inaccurate averaged electrical values (Bug 3).

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type DesignInput   // inverters with strings, module specs
  OUTPUT: boolean

  invertersWithStrings ← [inv IN X.inverters WHERE inv.strings.length > 0]
  multiInverter ← COUNT(invertersWithStrings) > 1

  nonUniformOrTruncated ← EXISTS inv IN invertersWithStrings SUCH THAT
      (NOT allEqual(inv.strings.map(s => s.moduleIds.length)))
      OR (EXISTS s IN inv.strings WHERE s.moduleIds.length > 16)

  RETURN multiInverter OR nonUniformOrTruncated
END FUNCTION
```

### Examples

- **Large multi-inverter plant (Bug 1, real example).** Project is 957.6 kWp / 2394 panels ≈ 66 inverters of ~15 kW. Expected: 66 selectable sheets, each labeled with *its* modules/strings/kWp, plus a separate "PROJECT TOTALS" block showing 2394 / 957.6 kWp; and an "Export All" that produces a 66-page PDF (one page per inverter). Actual today: one sheet drawing only inverter 1's 3 strings (36 modules / 14.4 kWp), SUMMARY prints the project total with no scope label, and "Export SVG" serializes only that one visible sheet — the other ~65 inverters are unreachable and unexportable.
- **Non-uniform strings (Bug 2).** Array-1: String-1=22, String-2=22, String-3=18; Array-2: String-4=20, String-5=20. Expected: summary enumerates "STRING 1: 22, STRING 2: 22, STRING 3: 18, STRING 4: 20, STRING 5: 20"; each drawn string has exactly that many rectangles. Actual today: "ARRAY 1 = 3 STRINGS X 22 PANEL EACH STRING" (wrong for String-3) and String-1/String-2 draw only 16 rectangles + "+6".
- **Non-uniform electrical values (Bug 3).** Same inverter with strings [22, 22, 18] and a module of `voc = 41.5 V`, `vmpp = 34.5 V`. Expected: String-1/String-2 show `voc = 22 × 41.5 = 913 V`, `vmpp = 22 × 34.5 = 759 V`; String-3 shows `voc = 18 × 41.5 = 747 V`, `vmpp = 18 × 34.5 = 621 V`; the sheet presents the range (747–913 V Voc) or per-string values, and MPPT-window / cold-Voc checks are evaluated per string. Actual today: `modulesPerString = round((22+22+18)/3) = 21`, so a single `stringVoc = 21 × 41.5 = 871.5 V` and `stringVmpp = 21 × 34.5 = 724.5 V` are printed for every string — matching no actual string.
- **Long uniform string.** A string of 24 modules. Expected: 24 countable rectangles (or a clearly labeled compact block stating "24"). Actual today: 16 rectangles + "+8".
- **Edge case — single inverter, uniform strings, ≤16 each.** `isBugCondition` is false; behavior must be unchanged. Because all strings are equal, `round(totalModules / stringCount)` equals each string's actual count, so the per-string electrical derivation yields the same Voc/Vmpp as the legacy averaged computation (Req 3.6).

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- All engineering ratings (string fuse, DC main breaker, DC isolator, AC breaker, DC/AC cable sizing, currents) are computed by the same standards-based helpers (`standardFuse`, `standardBreaker`, `selectDcCable`, `selectAcCable`) and yield identical values (Req 3.3).
- The empty state ("No inverters/strings placed…") still renders when no inverter has strings (Req 3.2).
- "Export SVG" (single currently-visible sheet) still serializes the rendered `#sld-svg` element to a download; the new "Export All" multi-page PDF is additive and does not replace it (Req 3.4).
- Equipment photos, cable runs, earthing runs, title strip, bottom title bar, compass, and legends keep their existing layout and styling, except for the labeling/counting corrections required by the fix (Req 3.5).
- For a single inverter whose strings are uniform and ≤16 modules, the per-inverter figures equal the project totals, so the sheet looks the same as before (aside from the added, separately labeled scope/project-totals text, which restates already-correct numbers) (Req 3.1).
- **String electrical values for uniform strings are identical to before the fix (Req 3.6).** When all of an inverter's strings are the same length, each string's actual module count equals `round(totalModules / stringCount)`, so the new per-string `voc = modSpec.voc * moduleCount` / `vmpp = modSpec.vmpp * moduleCount` produce exactly the same Voc/Vmpp the legacy averaged computation produced. The range display collapses to that single value.

**Scope:**
All inputs where `isBugCondition` is false must be completely unaffected in their computed scope numbers, ratings, drawn rectangle counts, and string electrical values (Voc/Vmpp). This includes single-inverter uniform designs and the empty state. The single-sheet SVG export path is unchanged for these inputs.

## Hypothesized Root Cause

Based on the bug description and source review, the most likely issues are:

1. **Single-sheet rendering of a multi-inverter project (Bug 1 core).** `data` computes `primary = calcs[0]` and `MainDiagram` draws only `primary`, while `TitleStrip` and `BottomTitleBar` print project-wide `systemKwp` / `totalModules` / `totalStrings` / `totalInverterKw`. The scope drawn and the scope printed diverge whenever `calcs.length > 1`.

2. **Uniform-string assumption in the summary (Bug 2 core).** The array summary box uses `arr.stringSizes[0]` for "PANEL EACH STRING", and `ArrayGroupBlock` computes `perString = round(panels / stringCount)`. Both are wrong when strings differ.

3. **Draw truncation (Bug 2 core).** `PanelString` caps at `maxShown = 16` and appends "+N", so drawn rectangles ≠ actual panel count for long strings.

4. **DCDB label derived from a single scope.** The DCDB photo label uses `primary.totalStrings` ("DCDB N IN N OUT"); it must reflect the *selected* inverter's actual string count. The "N IN / N OUT" and MPPT checks must use actual per-string counts, not averages.

5. **Missing per-inverter navigation + scope labeling.** There is no inverter selector and no explicit "this sheet is for inverter X" label, so even a correct single-scope drawing is unlabeled and ambiguous.

6. **Averaged per-string voltage, and voltage treated as stored/derived-from-an-average (Bug 3 core).** The `data` useMemo computes `modulesPerString = round(sum(moduleIds.length) / totalStrings)` and derives `stringVoc = modSpec.voc * modulesPerString` and `stringVmpp = modSpec.vmpp * modulesPerString`, giving a single averaged voltage per inverter. For non-uniform strings this matches no real string, and any MPPT-window / cold-Voc validity check built on it is wrong. There are two coupled problems: (a) the voltage is computed from an *average* module count rather than each string's actual count, and (b) it is computed once and carried as a scalar, which — if a `StringElectrical` were persisted alongside `moduleCount` — would let the two drift apart on later edits. The fix addresses both: store **only** source data per string (`{ id, moduleCount, mpptId }`) and **derive** voltages on demand via `calculateElectrical(s, modSpec)` (`voc = modSpec.voc * s.moduleCount`, `vmpp = modSpec.vmpp * s.moduleCount`), so voltages are always consistent with the current counts and are computed per actual string, never from an average. Per-string cold-Voc/MPPT validation replaces the single averaged verdict.

7. **Single-SVG export of a multi-inverter plant (Bug 1 export core).** `handleExport` serializes only `document.getElementById('sld-svg')` — the one visible sheet. For a ~66-inverter plant this exports one inverter's sheet and silently drops the rest; there is no mechanism to render and assemble the other inverters' sheets into a deliverable document.

## Correctness Properties

Property 1: Bug Condition - Per-Inverter Scope Is Labeled and Self-Consistent

_For any_ design input where the bug condition holds (`isBugCondition` returns true), the fixed SLD SHALL, for the selected inverter, produce a scope descriptor whose `modules`, `strings`, and `arrayKwp` equal that inverter's own computed `totalModules`, `totalStrings`, and `arrayKwp`, and SHALL expose the whole-project totals as a separate, clearly labeled descriptor distinct from the per-inverter scope. The per-inverter scope figures SHALL be derived only from the selected inverter's strings, never from project-wide sums.

**Validates: Requirements 2.1, 2.2**

Property 2: Bug Condition - Written and Drawn Panel Counts Match Actual Per-String Counts

_For any_ design input where the bug condition holds (`isBugCondition` returns true), the fixed SLD SHALL, for each displayed array group and each string within it, report a written panel count and a drawn rectangle count that both equal the string's actual `moduleIds.length`, with no `stringSizes[0]` assumption and no silent truncation of drawn panels.

**Validates: Requirements 2.3, 2.4, 2.5**

Property 3: Bug Condition - Per-String Electrical Values Derived On Demand From Actual Counts, No Averaging, No Stored Voltages (aligns with bugfix Property C)

_For any_ design input where the bug condition holds (`isBugCondition` returns true), the fixed SLD SHALL, for every string, produce electrical values by **deriving them on demand** from source data via `calculateElectrical(string, modSpec)` — `voc = modSpec.voc * string.moduleCount` and `vmpp = modSpec.vmpp * string.moduleCount` (with `isc = modSpec.isc`, `impp = modSpec.impp`) — computed from that string's actual module count and **never stored** alongside `moduleCount`. The fixed SLD SHALL NOT use any averaged value (`round(totalModules / stringCount)`) or first-string-assumed value (`arr.stringSizes[0]`) anywhere in the summary, module drawing, DCDB counts, MPPT/cold-Voc checks, or electrical figures. Because voltages are derived rather than persisted, editing a string's module count SHALL cause its derived voltages to update automatically with no separate write. Where an inverter has non-uniform strings, the fixed SLD SHALL show **both** the per-string values **and** the min–max range.

**Validates: Requirements 2.10, 2.11, 2.12**

Property 4: Bug Condition - One Sheet Per Inverter and Multi-Page Export (aligns with bugfix Property D)

_For any_ design input where the bug condition holds (`isBugCondition` returns true), the fixed SLD SHALL produce exactly one sheet per inverter that has strings, each sheet labeled with that inverter's own `totalModules`, `totalStrings`, and `arrayKwp`, and SHALL keep whole-project totals in a separate, clearly labeled block. The "Export All" workflow SHALL produce a multi-page PDF whose page count equals the number of inverters with strings (one page per inverter), while single current-sheet export remains available as a convenience.

**Validates: Requirements 2.6, 2.7, 2.8, 2.9**

Property 5: Preservation - Single Uniform Inverter Is Unchanged

_For any_ design input where the bug condition does NOT hold (`isBugCondition` returns false: at most one inverter with strings, all strings equal length and ≤16), the fixed derivation SHALL produce the same scope figures, the same engineering ratings, the same per-string drawn counts, and the same string Voc/Vmpp as the original render, and the per-inverter scope SHALL equal the project totals. In particular, deriving each string's Voc/Vmpp from its actual count yields the same value the legacy averaged computation produced when all strings are equal.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

## Fix Implementation

### Changes Required

Assuming our root cause analysis is correct:

**File**: `src/components/solar-studio/views/SLDView.tsx` (with pure helpers optionally extracted to a sibling `sldModel.ts` for direct unit/property testing).

**Target functions**: the `data` useMemo, `SLDView` component (selector state + export), `MainDiagram`, `ArrayGroupBlock`, `PanelString`, `TitleStrip`, `BottomTitleBar`.

**Specific Changes**:

1. **Extract pure derivation helpers (testability + single source of truth).** Add exported pure functions that take plain inputs and return descriptors, so properties can be asserted on data rather than SVG:
   - `buildInverterScope(calc, index): InverterScope` → `{ inverterLabel: "INVERTER-" + pad(index+1), modules: calc.totalModules, strings: calc.totalStrings, arrayKwp: calc.arrayKwp }`.
   - `buildProjectTotals(calcs): ProjectTotals` → `{ systemKwp, totalModules, totalStrings, totalInverterKw }` (unchanged sums, now explicitly a distinct object).
   - `buildArraySummary(inv): ArraySummary` → splits the *selected* inverter's strings into display groups and returns, per group, an array of `{ stringId, stringNo, actualPanelCount }` where `stringId` is the stable `DesignString.id` (displayed as e.g. "S01") and `actualPanelCount` is taken from `moduleIds.length` (no `stringSizes[0]`, no `round(panels/count)`).
   - `toStringSources(inv): StringSource[]` → maps the store's strings to the minimal **source** shape `{ id: s.id, moduleCount: s.moduleIds.length, mpptId: s.mpptIndex }`. This thin mapping layer is the only per-string state carried on `InverterCalc.strings`; it stores **no** voltages. (The store already provides `id` and `mpptIndex`, so no new persisted field is required; if a future store lacked ids, `id` could be derived from the string index, but here it is a direct passthrough.)
   - `calculateElectrical(string, modSpec): StringElectrical` → the pure **derive-on-demand** function returning `{ voc: modSpec.voc * string.moduleCount, vmpp: modSpec.vmpp * string.moduleCount, isc: modSpec.isc, impp: modSpec.impp }`. Its result is transient and never stored. The single source of truth for all string electrical figures and per-string MPPT/cold-Voc checks.
   - `buildStringElectricals(inv, modSpec): StringElectrical[]` → reframed as a pure derive-on-demand mapping `toStringSources(inv).map(s => calculateElectrical(s, modSpec))`, called at render/validation time. It is **not** a persisted field; it recomputes whenever voltages are needed, so voltages always track the current module counts.

2. **Store source data only; derive voltages on demand; remove averaging (Bug 3 / Req 2.10, 2.12).** In the `data` useMemo, **delete** `modulesPerString = round(sum / totalStrings)` and the scalar `stringVoc = modSpec.voc * modulesPerString` / `stringVmpp = modSpec.vmpp * modulesPerString`. **Do not** persist a `StringElectrical` (voltages) on `InverterCalc`; that would duplicate state and let `moduleCount` and `voc` drift. Instead carry the per-string **source** list `strings: StringSource[]` (`{ id, moduleCount, mpptId }[]`) from `toStringSources(inv)`. Every consumer that needs voltages calls `calculateElectrical` (via `buildStringElectricals`) at render/validation time. `isc`/`impp` are module-level (returned directly by `calculateElectrical`, not multiplied by count). Any figure previously derived from `arr.stringSizes[0]` or `round(panels / stringCount)` (the `ArrayGroupBlock` `perString`) is likewise removed and sourced from actual counts.

3. **Present non-uniform electrical values per-string AND as a range (Bug 3 / Req 2.11).** Where the sheet showed one representative Voc/Vmpp, compute `buildStringElectricals(inv, modSpec)` at render time and render **both** the per-string values **and** the min–max range — e.g. "String 1 (S01): 913 V, String 2 (S02): 913 V, String 3 (S03): 747 V — Range: 747–913 V" (and the analogous Vmpp line). Per-string values support individual-string troubleshooting by field engineers; the range is the honest summary. For uniform strings every per-string value is equal and the range collapses to the single legacy value (Req 3.6). Per-string cold-Voc and MPPT-window checks are evaluated against each string's `calculateElectrical` result, and any violation is flagged for the specific string ID(s) rather than a single averaged verdict.

4. **One sheet per inverter is THE model (Bug 1 / Req 2.6).** In `SLDView`, add `selectedInverter` state (index into `calcs`). Replace `primary` with `calcs[selectedInverter]` everywhere in the diagram body, DCDB label, DC/AC cable tags, and inverter photo. Every inverter with strings is a first-class sheet (not a "primary shown" fallback). Render a UI inverter selector/pagination (e.g. "◀ INVERTER 3 of 66 ▶" plus a dropdown) outside the SVG, near the Export controls. The `data` memo continues to compute all `calcs` and project totals.

5. **Per-inverter scope header (Bug 1 / Req 2.1).** Draw a clearly labeled scope line/box on the sheet: `SLD FOR {inverterLabel} — PV Modules: {modules}, Strings: {strings}, DC Capacity: {arrayKwp} kWp`, sourced from `buildInverterScope(selectedCalc)`.

6. **Separate, labeled PROJECT TOTALS block (Bug 1 / Req 2.2, 2.7).** Keep whole-project figures but move them under an explicit "PROJECT TOTALS (ALL INVERTERS)" heading in the SUMMARY area and/or bottom title bar, visually distinct from the per-inverter scope so the two are never read as the same scope. The SUMMARY "TOTAL NO. OF PV MODULES" line is relabeled to make clear it is a project total.

7. **Non-uniform summary text (Bug 2 / Req 2.3).** Rewrite the green array summary box and `ArrayGroupBlock` header to enumerate each string's actual panel count from `buildArraySummary` (e.g. per-string rows "STRING n: m PANELS", or "ARRAY k = [22, 22, 18]"), removing `arr.stringSizes[0]` and `perString = round(...)`.

8. **Countable drawn panels (Bug 2 / Req 2.4, 2.5).** Change `PanelString` so drawn rectangles equal the actual count. Recommended approach that stays readable and verifiable: remove the hard `maxShown` cap and instead **wrap long strings into multiple rows of a fixed columns-per-row grid** (e.g. up to N panels per row, wrapping to a new row), so all panels are drawn and countable while the block stays compact. Keep a small numeric count label ("= 22") adjacent for quick verification. (If wrapping proves too tall for very long strings, fall back to a clearly labeled compact block that draws a representative row and states the exact count — but the count text must equal `moduleIds.length`, never a truncated "+N".) Recompute `ArrayGroupBlock` box height from the wrapped layout.

9. **DCDB label and per-string MPPT validation from actual counts (Bug 2 / Bug 3 / Req 2.5, 2.12).** Change the DCDB photo label from `primary.totalStrings` to the selected inverter's actual `totalStrings` ("DCDB {n} IN {n} OUT"), consistent with the strings drawn on that sheet. Replace any "average → one validation" verdict with **per-string** validation: for each string in the selected inverter, compute its Voc via `calculateElectrical`, apply the cold-temperature correction from `src/utils/sld-calculator.ts` (`vocAtMinTemp = modSpec.voc * (1 + modSpec.tempCoeffVoc * (ambientTempMin - 25))`, scaled by the string's actual `moduleCount`), then check the corrected cold Voc against the inverter's max DC input voltage (reusing the existing `maxInputVoltage * 0.95` margin) and the MPPT window (`minMpptVoltage`/`maxMpptVoltage`). Flag the specific violating string ID(s). This reuses the temperature-correction approach already in `sld-calculator.ts`, applied per actual string length rather than to an averaged length.

10. **Single current-sheet SVG export (convenience path, Req 3.4/2.9).** `handleExport` continues to serialize `#sld-svg`; because the SVG now reflects the selected inverter, the exported file matches the viewed sheet. This path is preserved unchanged as a convenience.

11. **"Export All" multi-page PDF (primary workflow, Bug 1 / Req 2.8).** Add an `handleExportAll` that produces a single multi-page PDF with one page per inverter:
    - **Rendering each sheet to SVG.** Because the diagram body is driven by `selectedInverter`, iterate `calcs` and, for each index, render that inverter's sheet to a serializable SVG string. Two viable approaches: (a) drive `selectedInverter` and read `#sld-svg` per inverter, or preferably (b) render the sheet component to an offscreen SVG string with `renderToStaticMarkup` (react-dom/server) for each inverter, decoupling export from the visible DOM. Approach (b) is recommended so export does not depend on the on-screen selection or force visible re-renders.
    - **Assembling the PDF.** Add a new dependency to embed each SVG as one PDF page. Recommended for this Vite/React app: **`jspdf` + `svg2pdf.js`** (`svg2pdf` renders an SVG element into a jsPDF document; `doc.addPage()` starts each new inverter page). This must be added to `package.json` (`npm install jspdf svg2pdf.js`). An alternative is rasterizing each SVG to a canvas/PNG (`canvg`) and embedding via `doc.addImage`, but vector embedding via `svg2pdf.js` keeps text crisp and file size lower.
    - **Constant-memory generation for ~66 (or hundreds of) pages.** Generate pages in a **strict render → add-page → discard** loop that holds **at most one** SVG in memory at a time: render INV-01 to markup → embed it as a PDF page (`svg2pdf` / `addPage`) → **discard** that SVG/markup (drop all references so it can be garbage-collected) → render INV-02 → add page → discard → … Do **not** build or retain an array of all inverter SVGs simultaneously. Peak memory stays roughly **flat** regardless of page count because only the growing `jsPDF` document plus the single in-flight SVG are resident. Show a **progress indicator** ("Generating sheet 12 of 66…") and yield to the event loop between pages (e.g. `await` a microtask / `requestAnimationFrame`) so the UI stays responsive and each discarded SVG can be collected before the next is built.
    - Both export controls ("Export All PDF" primary, "Export SVG" convenience) sit near the inverter selector.

## Testing Strategy

### Validation Approach

The testing strategy follows a two-phase approach: first, surface counterexamples that demonstrate the bug on the unfixed derivation, then verify the fix works correctly and preserves existing behavior for non-buggy inputs.

Because the defects live in SVG-generating React code, correctness is made testable by asserting on the **pure descriptor helpers** (`isBugCondition`, `buildInverterScope`, `buildProjectTotals`, `buildArraySummary`, `buildStringElectricals`, and the panel-layout helper), not on rendered SVG pixels. Tests use vitest (already configured). Property-based tests use `fast-check` (to be added as a dev dependency); generators produce random inverter/string configurations. The multi-page PDF assembly (`jspdf` + `svg2pdf.js`) is validated at the page-count/structure level rather than by pixel comparison.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bug BEFORE implementing the fix. Confirm or refute the root cause analysis. If refuted, re-hypothesize.

**Test Plan**: Write tests that compute the current derivation values for representative inputs and assert the *expected correct* behavior; run them against the UNFIXED logic to observe failures.

**Test Cases**:
1. **Multi-inverter scope mismatch**: Two inverters (66 and 60 modules). Assert the drawn sheet's scope modules == inverter-1's 66, not the project total 126 (will fail on unfixed code, which prints 126 in SUMMARY with no scope label).
2. **Non-uniform summary**: One inverter, strings [22, 22, 18]. Assert the summary reports per-string [22, 22, 18] (will fail — unfixed uses `stringSizes[0]` → "3 × 22").
3. **Truncated drawing**: One string of 22. Assert drawn rectangle count == 22 (will fail — unfixed draws 16 + "+6").
4. **Averaged electrical values**: One inverter, strings [22, 22, 18], `voc = 41.5`, `vmpp = 34.5`. Assert per-string derived `voc` == [913, 913, 747] and `vmpp` == [759, 759, 621], and that the display shows both per-string values and the range 747–913 V (will fail — unfixed computes `modulesPerString = 21` → single `stringVoc = 871.5`, `stringVmpp = 724.5`).
5. **Multi-page export**: A 66-inverter project. Assert "Export All" yields 66 PDF pages (will fail — unfixed serializes one `#sld-svg` only).
6. **Edge — string of exactly 16**: Assert drawn count == 16 (may pass on unfixed; boundary check).

**Expected Counterexamples**:
- Scope label modules (126) ≠ selected inverter modules (66).
- Written per-string count for String-3 (22) ≠ actual (18).
- Drawn rectangle count (16) ≠ actual panel count (22).
- Per-string Voc (871.5 for all) ≠ actual per-string Voc ([913, 913, 747]).
- Exported page count (1) ≠ inverter count (66).
- Possible causes: `primary = calcs[0]` + project-total printing, `stringSizes[0]` assumption, `round(totalModules / stringCount)` averaging, `maxShown = 16` cap, single `#sld-svg` serialization.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed derivation produces the expected behavior.

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  scope   := buildInverterScope(selectedCalc(X), index)
  totals  := buildProjectTotals(calcs(X))
  ASSERT scope.modules  = selectedCalc(X).totalModules
     AND scope.strings  = selectedCalc(X).totalStrings
     AND scope.arrayKwp = selectedCalc(X).arrayKwp
     AND totals IS a distinct object (project sums), scope IS single-inverter

  summary := buildArraySummary(selectedInverter(X))
  FOR EACH group IN summary DO
    FOR EACH str IN group DO
      ASSERT str.writtenPanelCount = str.actualPanelCount
      ASSERT drawnRectCount(str)   = str.actualPanelCount
    END FOR
  END FOR

  // Per-string electricals DERIVED ON DEMAND from source data; no averaging, no stored voltages (Property 3)
  sources := toStringSources(selectedInverter(X))   // { id, moduleCount, mpptId }[]; no voltages stored
  FOR EACH s IN sources DO
    e := calculateElectrical(s, modSpec(X))          // transient, recomputed here
    ASSERT e.voc  = modSpec(X).voc  * s.moduleCount
    ASSERT e.vmpp = modSpec(X).vmpp * s.moduleCount
    ASSERT e.isc  = modSpec(X).isc
    ASSERT e.impp = modSpec(X).impp
  END FOR
  ASSERT NOT usesAveraged(result, round(totalModules / stringCount))
  ASSERT NOT usesFirstStringAssumption(result, arr.stringSizes[0])
  ASSERT NOT storesVoltageAlongsideModuleCount(model)   // only { id, moduleCount, mpptId } persisted
  IF hasNonUniformStrings(selectedInverter(X)) THEN
    ASSERT electricalDisplay(result) showsPerStringValues        // e.g. "S01: 913 V, S02: 913 V, S03: 747 V"
    ASSERT electricalDisplay(result) showsRange                  // e.g. "Range: 747–913 V"
  END IF

  // Per-string MPPT / max-input-voltage validation (no averaging)
  FOR EACH s IN sources DO
    coldVoc := modSpec(X).voc * (1 + modSpec(X).tempCoeffVoc * (ambientTempMin - 25)) * s.moduleCount
    ASSERT validation(result, s.id).checkedAgainst = { inverter.maxInputVoltage, MPPT window }
    ASSERT flaggedStrings(result) = { s.id : coldVoc violates a limit }
  END FOR

  // One sheet per inverter + multi-page export (Property 4)
  ASSERT COUNT(sheets(X)) = COUNT(invertersWithStrings(X))
  ASSERT exportAll(X).pageCount = COUNT(invertersWithStrings(X))
END FOR
```

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed derivation produces the same result as the original.

**Pseudocode:**
```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT renderModel_original(X) = renderModel_fixed(X)
  // i.e. same scope figures, same ratings, same per-string drawn counts,
  // and scope figures == project totals (single inverter case)

  // Derived-on-demand electricals identical to legacy averaged values (Req 3.6):
  // uniform strings ⇒ moduleCount == round(totalModules / stringCount)
  FOR EACH s IN toStringSources(inverter(X)) DO
    e := calculateElectrical(s, modSpec(X))
    ASSERT e.voc  = legacy_stringVoc(X)   // modSpec.voc  * round(totalModules/stringCount)
    ASSERT e.vmpp = legacy_stringVmpp(X)  // modSpec.vmpp * round(totalModules/stringCount)
  END FOR
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many inverter/string configurations automatically across the input domain.
- It catches edge cases (single string, exactly-16-module strings) manual tests might miss.
- It provides strong guarantees that behavior is unchanged for all non-buggy inputs.

**Test Plan**: For a generated single inverter with uniform strings of length ≤16, assert the fixed scope figures equal the project totals and equal the legacy computation, ratings are byte-identical, and each drawn count equals the string length.

**Test Cases**:
1. **Single uniform inverter equivalence**: scope.modules/strings/arrayKwp == project totals == legacy values.
2. **Ratings unchanged**: fuse/breaker/isolator/cable outputs identical to original helpers for the same inputs.
3. **Drawn count preserved for ≤16 strings**: drawn rectangle count == string length (no "+N" ever appears when count ≤16).
4. **Empty state preserved**: no inverter with strings → empty-state model / null data.

### Unit Tests

- `isBugCondition` truth table: single-uniform-≤16 → false; multi-inverter → true; non-uniform → true; any string >16 → true.
- `buildInverterScope` returns the selected inverter's own totals and label.
- `buildProjectTotals` returns unchanged whole-project sums.
- `buildArraySummary` enumerates actual per-string counts for [22,22,18] and [20,20].
- `toStringSources` maps store strings to `{ id, moduleCount, mpptId }` (e.g. `id` = `DesignString.id` → "S01", `moduleCount` = `moduleIds.length`, `mpptId` = `mpptIndex`) and carries **no** voltage fields.
- `calculateElectrical` returns, for a string of 22 with `voc=41.5`/`vmpp=34.5`, `{ voc: 913, vmpp: 759, isc: modSpec.isc, impp: modSpec.impp }`, i.e. exactly `modSpec × moduleCount` for voltages and module-level `isc`/`impp`.
- `buildStringElectricals` (derive-on-demand mapping) returns, for strings [22,22,18] with `voc=41.5`/`vmpp=34.5`, `voc` == [913,913,747] and `vmpp` == [759,759,621], with no averaging.
- `buildStringElectricals` for uniform strings [20,20,20] equals the legacy `modSpec.voc * round(totalModules/stringCount)` value (Req 3.6 equivalence).
- **No stored voltages**: `InverterCalc.strings` entries expose only `{ id, moduleCount, mpptId }`; there is no persisted `voc`/`vmpp`, and mutating a source `moduleCount` then re-calling `calculateElectrical` yields the updated voltage with no stale value.
- Per-string MPPT validation: for a string whose cold-corrected Voc exceeds `inverter.maxInputVoltage * 0.95`, that string's `id` is flagged; a within-window string is not flagged.
- Panel-layout helper returns a drawn-count equal to the input count for counts spanning 1..40 (including 16 and 17 boundaries).

### Property-Based Tests

- **Property 1 (fast-check)**: for random multi-inverter configs, selected scope figures equal that inverter's totals and never the project sums.
- **Property 2 (fast-check)**: for random configs with non-uniform / long strings, `buildArraySummary` written counts and the layout helper drawn counts both equal each string's `moduleIds.length`.
- **Property 3 (fast-check) — per-string electricals derived on demand, no averaging, no stored voltages**: for random inverter/string configs and random module specs, every `calculateElectrical(s, modSpec)` result satisfies `voc == modSpec.voc * s.moduleCount`, `vmpp == modSpec.vmpp * s.moduleCount`, `isc == modSpec.isc`, `impp == modSpec.impp`; no output depends on `round(totalModules/stringCount)` or `stringSizes[0]`; and the persisted per-string shape exposes only `{ id, moduleCount, mpptId }` (no voltage fields).
- **Property 3b (fast-check) — no drift under edits**: for a random string source, mutating `moduleCount` and re-deriving yields `voc == modSpec.voc * newModuleCount` with no stale value (electricals track counts because they are never stored).
- **Property 4 (fast-check) — uniform ⇒ legacy Voc/Vmpp**: for random single-inverter configs whose strings are all equal length, derived `calculateElectrical` values equal the legacy averaged `stringVoc`/`stringVmpp` (Req 3.6 preservation).
- **Property 5 (fast-check) — one sheet per inverter / page count**: for random multi-inverter configs, the number of built sheets and the "Export All" page count both equal the number of inverters with strings.
- **Property 6 (fast-check)**: for random single-inverter uniform-≤16 configs, fixed model equals legacy model (scope == totals, ratings identical, drawn == length, Voc/Vmpp identical).
- **Property 7 (fast-check) — inverter module conservation**: for every generated inverter, `sum(string.moduleCount for string in inverter.strings) == inverter.totalModules`. The per-string source counts must always add up to the inverter total.
- **Property 8 (fast-check) — project module conservation**: for every generated project, `sum(inverter.totalModules for inverter in project.inverters) == project.totalModules`. The per-inverter totals must always add up to the project total.

> **Note:** The conservation invariants (Properties 7 and 8) are cheap to assert yet catch a wide class of regressions — any future change that miscounts, drops, double-counts, or misroutes strings/modules (e.g. an off-by-one in string grouping, a summary that re-averages, or a scope descriptor that leaks project totals into a single inverter) will break one of these sums. They act as a structural safety net over the whole derivation, independent of the specific display logic.

### Integration Tests

- Render `SLDView` with a multi-inverter store; assert the scope header text names one inverter and a separate PROJECT TOTALS block shows the aggregate; switching the selector re-renders with the next inverter's figures.
- Render with a non-uniform single inverter; assert the summary text enumerates each string's ID and count, the count of drawn panel `rect`s for a string equals its module count, and the electrical block shows **both** per-string Voc/Vmpp values (labeled by string ID, e.g. "S01: 913 V, S02: 913 V, S03: 747 V") **and** the min–max range ("Range: 747–913 V") rather than a single averaged number. Assert an over-limit string is flagged individually by its ID after per-string cold-Voc/MPPT validation.
- Trigger "Export SVG" and assert an `#sld-svg` element is serialized (single-sheet convenience path unchanged, Req 3.4).
- Trigger "Export All" on a multi-inverter store and assert the resulting PDF has one page per inverter (Req 2.8) and that a progress indicator is shown during the constant-memory (render → add-page → discard) sequential generation; where observable, assert at most one inverter SVG is held in memory at a time (no array of all SVGs is retained); assert the single-sheet SVG export still works alongside it (Req 2.9).
