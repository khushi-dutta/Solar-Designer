# Bugfix Requirements Document

## Introduction

The Single-Line Diagram (SLD) generator (`src/components/solar-studio/views/SLDView.tsx`) draws a diagram whose numbers do not agree with what the user sees on screen, causing confusion and eroding trust in the tool. On a screenshot-confirmed project the header reports 2394 panels / 957.6 kWp, while the drawn sheet's diagram summary shows TOTAL STRING = 3 (ARRAY 1 = 2 strings × 12, ARRAY 2 = 1 string × 12) — i.e. 36 modules / 14.4 kWp for a single ~15 kW inverter. A ~957 kWp plant is therefore roughly 66 inverters, none of which are reachable from the current single-sheet output. Three related defects are addressed:

- **Bug 1 (highest priority) — Project statistics conflated with per-inverter SLD scope.** The SLD's SUMMARY block and capacity lines display project-wide totals (e.g. 3286 modules / 1314.4 kWp aggregated across every inverter), while the diagram body only draws a single inverter's scope (Array-1, Array-2, Total Strings = 3). Users cannot reconcile "2394 modules" with a diagram showing 3 strings. The intended document model is **one SLD sheet per inverter** (each inverter is its own sheet, labeled with that inverter's own module count / string count / DC capacity), with whole-project totals shown in a separate, clearly labeled block.

- **Bug 2 — Drawn module tables do not match the written string/panel summary.** The green array summary box states each array as "N strings × M panels each" using only the first string's size (`arr.stringSizes[0]`), assuming uniform string length. The drawn module rectangles (`PanelString`) additionally cap visible panels at `maxShown = 16` and append a "+N" label, so a user cannot count the drawn panels and verify they match the summary.

- **Bug 3 — String electrical values computed from an averaged module count.** The data `useMemo` computes `modulesPerString = round(sum(moduleIds.length) / totalStrings)` and derives `stringVoc = modSpec.voc * modulesPerString` and `stringVmpp = modSpec.vmpp * modulesPerString` from that single average. For non-uniform strings (e.g. 22/22/18) an 18-module string has a genuinely different Voc/Vmpp than a 22-module string, so the printed string voltages — and any MPPT-window validity derived from them — are inaccurate. This is scope beyond display: both the graphics and the electrical calculations must be derived from the actual per-string module counts.

The fix must make the SLD internally consistent: produce one clearly-labeled sheet per inverter, keep whole-project totals separately and clearly labeled, support exporting every inverter's sheet as a multi-page PDF while retaining single-sheet export, ensure the drawn arrays visually and countably match the written string/panel summary, derive all string electrical figures from actual per-string module counts, and eliminate every averaged / first-string-assumed value from rendering and electrical calculations — while preserving all correct behavior for existing designs.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a project has multiple inverters and the SLD is rendered THEN the system draws only the primary inverter's strings in the diagram body while the SUMMARY block reports project-wide totals (`systemKwp`, `totalModules`, `totalStrings` summed across all inverters), so the header/summary figures do not match the scope actually drawn.

1.2 WHEN the SUMMARY block renders "TOTAL NO. OF PV MODULES" as `{totalModules} [{totalStrings} STRINGS]` THEN the system presents project-wide module and string counts adjacent to a single-inverter diagram without indicating that the diagram depicts only one inverter, conflating the two scopes.

1.3 WHEN an inverter's strings have differing panel counts (non-uniform string lengths) THEN the array summary box computes "N STRINGS X {arr.stringSizes[0]} PANEL EACH STRING" using only the first string's size, so the stated per-string panel count is wrong for the other strings.

1.4 WHEN a string contains more than `maxShown` (16) panels THEN `PanelString` draws only 16 module rectangles and appends a "+N" label, so the number of drawn rectangles does not equal the string's actual panel count and cannot be counted to verify the summary.

1.5 WHEN a user attempts to count the drawn module rectangles and compare them to the written array/string/panel summary THEN the counts do not reliably match, making the drawing appear random relative to the summary.

1.6 WHEN an inverter has non-uniform strings THEN the system computes string electrical parameters (Voc, Vmpp) from an averaged modules-per-string value (`modulesPerString = round(totalModules / totalStrings)`, then `stringVoc = modSpec.voc * modulesPerString`, `stringVmpp = modSpec.vmpp * modulesPerString`), so the per-string voltages printed on the sheet — and any MPPT-window checks derived from them — are inaccurate for strings whose actual module count differs from the average.

1.7 WHEN the SLD renders any figure that depends on per-string size (the array summary box, the module drawing, DCDB string counts, and the string electrical values) THEN the system relies on averaged or first-string-assumed values (`round(totalModules / stringCount)` for electrical figures and `arr.stringSizes[0]` for the summary), so those figures are wrong whenever strings are non-uniform.

1.8 WHEN the user exports the SLD for a multi-inverter project THEN the system serializes only the single visible SVG (`document.getElementById('sld-svg')`), so the sheets for the remaining inverters cannot be exported and a large plant (e.g. ~66 inverters) produces only one inverter's sheet.

### Expected Behavior (Correct)

2.1 WHEN a project has one or more inverters and the SLD is rendered THEN the system SHALL clearly label the diagram with the per-inverter scope it is drawing (e.g. "SLD FOR INVERTER-01 — PV Modules: 66, Strings: 3, DC Capacity: 26.4 kWp") using that inverter's own `totalModules`, `totalStrings`, and `arrayKwp`.

2.2 WHEN the SLD displays whole-project totals (proposed capacity, total modules, total strings) THEN the system SHALL keep them in a clearly labeled, separate section so they are not conflated with the single-inverter diagram body.

2.3 WHEN an inverter's strings have differing panel counts THEN the array summary box SHALL describe each string's actual panel count (rather than assuming every string equals the first string's size), so the written summary is accurate for every string drawn.

2.4 WHEN a string is drawn THEN the system SHALL render module rectangles that countably represent the string's actual panel count so a user can count the drawn panels and confirm they match the written per-string summary.

2.5 WHEN a user counts the drawn module rectangles for each array and string THEN the counts SHALL match the written array/string/panel summary for that same inverter scope.

2.6 WHEN a project has multiple inverters THEN the system SHALL produce one SLD sheet per inverter, each sheet labeled with that inverter's own module count, string count, and DC capacity, so each inverter's scope is documented on its own sheet.

2.7 WHEN whole-project totals are shown THEN the system SHALL present them in a separate, clearly labeled block distinct from any single inverter's sheet, so per-inverter figures are never conflated with project totals.

2.8 WHEN the user chooses "Export All" THEN the system SHALL export a multi-page PDF containing every inverter's sheet (one page per inverter), and this SHALL be the primary export workflow for large plants.

2.9 WHEN the user chooses to export the current sheet THEN the system SHALL CONTINUE TO export the single currently-visible inverter sheet as a convenience alongside the multi-page "Export All" workflow.

2.10 WHEN string electrical values are shown (Voc, Vmpp, and any per-string-derived quantity on the sheet) THEN the system SHALL derive them from each string's actual module count rather than an averaged modules-per-string, so each string's voltages reflect its real length.

2.11 WHEN an inverter has non-uniform strings and a single representative electrical value would otherwise be shown THEN the system SHALL make the per-string variation explicit (e.g. show the range or the per-string values) rather than presenting a single misleading averaged number.

2.12 WHEN any figure on the sheet is computed (array summary, module drawing, DCDB counts, and electrical figures) THEN the system SHALL NOT use any averaged (`round(totalModules / stringCount)`) or first-string-assumed (`arr.stringSizes[0]`) value; every such figure SHALL be derived from the actual per-string module counts.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN a project has exactly one inverter whose strings are all the same length THEN the system SHALL CONTINUE TO produce a diagram whose per-inverter figures equal the project totals (single-inverter case remains consistent).

3.2 WHEN no inverters or strings are placed THEN the system SHALL CONTINUE TO show the "No inverters/strings placed…" empty-state message instead of an SLD.

3.3 WHEN the SLD is rendered THEN the system SHALL CONTINUE TO compute and display all engineering ratings (fuse, breaker, isolator, cable sizes, AC/DC currents) using the same standards-based calculations as before.

3.4 WHEN the user exports the currently-visible sheet THEN the system SHALL CONTINUE TO export that single rendered diagram (the existing single-sheet export path) as before.

3.5 WHEN the diagram is drawn THEN the system SHALL CONTINUE TO render the equipment photos, cable runs, earthing runs, title strip, and bottom title bar in their existing layout and styling, except for the labeling/counting corrections required by the fix.

3.6 WHEN an inverter's strings are all the same length THEN the system SHALL CONTINUE TO show string electrical values (Voc, Vmpp) identical to those produced before the fix, because deriving from each string's actual count and averaging yield the same result when all strings are equal.

## Bug Condition and Properties

**Key Definitions:**
- **F**: The original (unfixed) SLD render/computation as it exists today.
- **F'**: The fixed SLD render/computation after applying the fix.
- **X**: A design input — the set of inverters, their strings (each with a panel/module count), and the associated module spec.

### Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type DesignInput   // inverters with strings, module specs
  OUTPUT: boolean

  // Bug 1: project totals differ from the single (primary) inverter's scope
  invertersWithStrings ← [inv IN X.inverters WHERE inv.strings.length > 0]
  multiInverter ← COUNT(invertersWithStrings) > 1

  // Bug 2 & Bug 3: at least one inverter has non-uniform string sizes
  //   (drives both the wrong per-string panel-count summary AND the
  //    averaged per-string electrical values), or at least one string
  //    is longer than the drawable cap (16)
  nonUniformOrTruncated ← EXISTS inv IN invertersWithStrings SUCH THAT
      (NOT allEqual(inv.strings.map(s => s.moduleIds.length)))
      OR (EXISTS s IN inv.strings WHERE s.moduleIds.length > 16)

  RETURN multiInverter OR nonUniformOrTruncated
END FUNCTION
```

Note: non-uniform strings satisfy `isBugCondition`, so the same condition that flags the summary/drawing mismatch (Bug 2) also flags the inaccurate averaged electrical values (Bug 3).

### Property — Fix Checking (behavior for buggy inputs)

```pascal
// Property A: Per-inverter scope is clearly labeled and self-consistent (Bug 1)
FOR ALL X WHERE isBugCondition(X) DO
  result ← renderSLD'(X)
  ASSERT result.diagramScopeLabel refers to a single inverter
     AND result.diagramScopeLabel.modules = primaryInverter(X).totalModules
     AND result.diagramScopeLabel.strings = primaryInverter(X).totalStrings
     AND result.projectTotals ARE displayed in a distinct, clearly labeled section
END FOR

// Property B: Written summary matches actual per-string panel counts (Bug 2)
FOR ALL X WHERE isBugCondition(X) DO
  result ← renderSLD'(X)
  FOR EACH array IN result.arrays DO
    FOR EACH string IN array DO
      ASSERT string.writtenPanelCount = string.actualPanelCount
      ASSERT string.drawnPanelCount is countably consistent with string.actualPanelCount
    END FOR
  END FOR
END FOR

// Property C: Per-string electrical values are derived from actual counts,
//             with no averaged / first-string-assumed value used anywhere (Bug 3)
FOR ALL X WHERE isBugCondition(X) DO
  result ← renderSLD'(X)
  FOR EACH string IN result.allStrings DO
    ASSERT string.voc  = X.modSpec.voc  * string.actualPanelCount
    ASSERT string.vmpp = X.modSpec.vmpp * string.actualPanelCount
  END FOR
  // No figure on the sheet may depend on an averaged or first-string value
  ASSERT NOT usesAveraged(result, round(totalModules / stringCount))
  ASSERT NOT usesFirstStringAssumption(result, arr.stringSizes[0])
  // Where a single representative electrical value would be shown for
  // non-uniform strings, the per-string variation is made explicit.
  FOR EACH inverter IN result.inverters WHERE hasNonUniformStrings(inverter) DO
    ASSERT inverter.electricalDisplay makesPerStringVariationExplicit
  END FOR
END FOR

// Property D: One clearly-labeled sheet per inverter, and every sheet is
//             exportable via the multi-page "Export All" PDF workflow (Bug 1)
FOR ALL X WHERE isBugCondition(X) DO
  result ← renderSLD'(X)
  ASSERT COUNT(result.sheets) = COUNT(invertersWithStrings(X))
  FOR EACH sheet IN result.sheets DO
    ASSERT sheet.label.modules  = sheet.inverter.totalModules
    ASSERT sheet.label.strings  = sheet.inverter.totalStrings
    ASSERT sheet.label.dcKwp    = sheet.inverter.arrayKwp
  END FOR
  ASSERT exportAll'(X).pageCount = COUNT(invertersWithStrings(X))
END FOR
```

### Property — Preservation Checking (behavior for non-buggy inputs)

```pascal
// For a single inverter with uniform, non-truncated strings, the fixed
// render must be equivalent to the original. When all strings are equal,
// each string's actual module count equals round(totalModules / stringCount),
// so the new per-string electrical derivation produces the same Voc/Vmpp as
// the old averaged computation — uniform designs are unaffected by the fix.
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT renderSLD(X) = renderSLD'(X)
END FOR
```
