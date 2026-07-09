# Solar Studio — Calculation Engine

This document describes the physics and engineering models behind Solar Studio's
energy-yield and shading calculations: the irradiance model, transposition to the
plane of array, the diffuse model, the cell-temperature model, and the shading /
solar-access model — followed by the global assumptions, known limitations, and
expected accuracy.

All formulas below are the ones actually implemented in the source. File
references are given so each equation can be traced to code.

| Model | Primary source file |
|-------|---------------------|
| Solar position | `utils/solar-calculations.ts` (SunCalc), `engine/SunPathEngine.ts` |
| Extraterrestrial / clearness / diffuse / transposition / temperature / yield | `engine/EnergyYield.ts` |
| Weather (clearness, ambient T, albedo) | `engine/WeatherData.ts` |
| System aggregation (PR, clipping, options) | `engine/SystemYield.ts` |
| Shading geometry (ray/occluder math) | `engine/shadingGeometry.ts` |
| Shading orchestration (Web Worker) | `engine/ShadingEngine.ts`, `engine/ShadingEngine.worker.ts` |
| Clear-sky weighting for solar access | `engine/SunPathEngine.ts` |

Notation: φ = latitude, δ = solar declination, ω = hour angle, ωₛ = sunset hour
angle, θ_z = solar zenith, θ = angle of incidence on the array, β = array tilt,
γ = surface azimuth, n = day-of-year, K_t = clearness index, G_sc = solar constant.

---

## 1. Irradiance model

The engine is **resource-driven**: it starts from measured/climatological
monthly global horizontal irradiation (GHI) and reconstructs the hourly, tilted
irradiance from first principles. When no site weather is available it falls back
to a built-in clearness profile.

### 1.1 Solar constant

```
G_sc = 1361 W/m²        (CODATA/WMO modern value)
```
(`EnergyYield.ts`, `SunPathEngine.ts`). Replaces the older 1367 W/m².

### 1.2 Solar declination (Cooper, 1969)

```
δ = 23.45° · sin( 360° · (284 + n) / 365 )
```
(`EnergyYield.ts → declination`).

### 1.3 Eccentricity (Earth–Sun distance) correction

```
E₀ = 1 + 0.033 · cos( 360° · n / 365 )
```
(`EnergyYield.ts → eccentricity`).

### 1.4 Sunset hour angle

```
ωₛ = acos( −tan φ · tan δ )          (clamped to [−1,1] for polar day/night)
```
(`EnergyYield.ts → sunsetHourAngle`).

### 1.5 Daily extraterrestrial irradiation on a horizontal surface

```
H₀ = (24/π) · G_sc · E₀ · [ cos φ · cos δ · sin ωₛ + ωₛ · sin φ · sin δ ]   (Wh/m²/day)
```
(ωₛ in radians; result divided by 1000 → kWh/m²/day). This is the standard
Duffie & Beckman expression for monthly-average daily extraterrestrial radiation
(`EnergyYield.ts → extraterrestrialDaily`).

### 1.6 Clearness index

The monthly clearness index links ground GHI to H₀:

```
K_t(month) = GHI(month) / H₀(rep. day of month)        clamped to [0.05, 0.80]
```
(`WeatherData.ts → ghiToClearness`). GHI is taken from:

- **NASA POWER** climatology (`ALLSKY_SFC_SW_DWN`), no API key, global — default.
- **NREL NSRDB** PSM3 (TMY) when an API key is supplied (US/Americas), aggregated
  to monthly-average daily values client-side.

When no location/weather is set, a built-in subtropical monthly profile is used:

```
K_t default = [0.60, 0.62, 0.63, 0.62, 0.60, 0.50, 0.45, 0.46, 0.54, 0.60, 0.61, 0.59]
```
(annual ≈ 0.57, with a monsoon dip) (`EnergyYield.ts → DEFAULT_MONTHLY_KT`).

### 1.7 Representative days (Klein)

Each month is represented by one "average" day-of-year (Klein):

```
[17, 47, 75, 105, 135, 162, 198, 228, 258, 288, 318, 344]
```
(`EnergyYield.ts → REP_DAY_OF_YEAR`). All monthly geometry is evaluated on these
days and scaled by the number of days in the month.

### 1.8 Hourly decomposition of daily totals

Daily GHI is distributed into the day using the **Collares-Pereira & Rabl (1979)**
total-radiation ratio and the **Liu & Jordan (1960)** diffuse ratio:

```
a = 0.409 + 0.5016 · sin(ωₛ − 60°)
b = 0.6609 − 0.4767 · sin(ωₛ − 60°)

r_t = (π/24) · (a + b·cos ω) · (cos ω − cos ωₛ) / (sin ωₛ − ωₛ·cos ωₛ)     (total)
r_d = (π/24) ·            (cos ω − cos ωₛ) / (sin ωₛ − ωₛ·cos ωₛ)          (diffuse)
```
so hourly GHI = r_t · H and hourly diffuse = r_d · H_d
(`EnergyYield.ts → poaSubHourlySamples`). The day is integrated in 30-minute
steps (`STEP_HOURS = 0.5`).

---

## 2. Transposition model (GHI → plane of array)

For each sub-hourly step the global horizontal is split into beam and diffuse,
each transposed to the tilted plane using the **anisotropic Perez (1990) sky
model** with **Martin–Ruiz (2001) incidence-angle modifiers** applied to the
beam, sky-diffuse and ground-reflected components (`Transposition.ts`).

### 2.1 Solar zenith and angle of incidence

```
cos θ_z = sin φ·sin δ + cos φ·cos δ·cos ω

cos θ =  sin δ·sin φ·cos β
       − sin δ·cos φ·sin β·cos γ
       + cos δ·cos φ·cos β·cos ω
       + cos δ·sin φ·sin β·cos γ·cos ω
       + cos δ·sin β·sin γ·sin ω
```
(`EnergyYield.ts → poaSubHourlySamples`). The second equation is the
Duffie & Beckman angle-of-incidence relation; it is **hemisphere-independent**
(handled by the signed latitude), and the app azimuth (0 = N, clockwise) is
converted to the Duffie–Beckman surface azimuth γ via `γ = azimuth − 180°`
(0 = equator-facing, east negative, west positive).

### 2.2 Beam ratio

```
R_b = cos θ / cos θ_z          (R_b = 0 when cos θ ≤ 0, i.e. sun behind the plane)
```

### 2.3 Plane-of-array components (Perez anisotropic sky + IAM)

```
POA_beam      = I_beam · R_b · IAM_b(θ)
POA_diffuse   = I_dif · [ (1−F₁)·(1+cos β)/2 + F₁·a/b + F₂·sin β ] · IAM_d(β)
POA_reflected = I_GHI · ρ · (1 − cos β) / 2 · IAM_g(β)
POA           = POA_beam + POA_diffuse + POA_reflected
```
where ρ is the ground albedo (default 0.2, or monthly `ALLSKY_SRF_ALB` from NASA
POWER) (`EnergyYield.ts → poaSubHourlySamples`, `Transposition.ts`). Monthly POA
irradiation is Σ(step) POA · STEP_HOURS × days-in-month (`monthlyPoaIrradiation`).

**Perez terms** (`Transposition.ts → perezDiffusePoa`): F₁ (circumsolar) and F₂
(horizon band) come from the Perez et al. (1990) all-sites composite coefficient
table, binned by sky clearness ε and scaled by sky brightness Δ = DHI·AM/E₀ₙ,
with a = max(0, cos θ), b = max(cos 85°, cos θ_z). Under overcast skies
(ε → 1, F₁ → 0) the model collapses to the isotropic dome; when the sun is down
it falls back to isotropic explicitly.

**Incidence-angle modifiers** (`Transposition.ts`, Martin & Ruiz 2001,
ar = 0.16 glass/AR-coated c-Si default):

```
IAM_b(θ) = (1 − e^(−cos θ / ar)) / (1 − e^(−1/ar))       (beam)
IAM_d, IAM_g : analytic hemispheric forms in tilt β        (sky / ground diffuse)
```

These model the reflection losses at grazing incidence that a bare cos θ
projection ignores (≈ −1% annually on equator-facing fixed tilts, more for
east/west or low-tilt arrays).

---

## 3. Diffuse model

### 3.1 Monthly diffuse fraction (Erbs et al., 1982)

The diffuse fraction of monthly GHI is the Erbs correlation in K_t, with two
branches on the sunset hour angle:

```
ωₛ ≤ 81.4° :  H_d/H = 1.391 − 3.560·K_t + 4.189·K_t² − 2.137·K_t³
ωₛ > 81.4° :  H_d/H = 1.311 − 3.022·K_t + 3.427·K_t² − 1.821·K_t³
```
clamped to [0, 1] (`EnergyYield.ts → erbsDiffuseFraction`). Daily diffuse =
(H_d/H)·GHI, then distributed hourly via r_d (§1.8) and transposed with the
Perez model (§2.3).

### 3.2 Diffuse in the shading model

For solar access (§5) the diffuse is handled separately from beam: beam is blocked
when the sun ray is occluded, but diffuse — arriving from the whole sky dome — is
only partially removed via the **sky-view factor** (§5.5).

---

## 4. Cell-temperature model

Temperature derating uses the datasheet **NOCT** model, evaluated sub-hourly and
energy-weighted, rather than folding temperature into a flat loss.

### 4.1 Cell temperature (NOCT)

```
T_cell = T_amb + (NOCT − 20) / 800 · G_poa          [°C, G_poa in W/m²]
```
where G_poa is the instantaneous plane-of-array irradiance (= POA rate × 1000).
NOCT defaults to 44 °C (`EnergyYield.ts → thermalFactorForMonth`).

### 4.2 Power temperature derate

```
f(t) = max( 0.4 , 1 + γ_Pmax · (T_cell − 25) )
```
where γ_Pmax is the datasheet maximum-power temperature coefficient (fraction
per °C, default −0.0035 = −0.35 %/°C). The 0.4 floor guards against unphysical
values at extreme temperatures.

### 4.3 Monthly energy-weighted thermal factor

```
f_month = Σ (E_step · f_step) / Σ E_step
```
weighted by the POA energy of each step, so hot, high-output midday hours
dominate (`thermalFactorForMonth`). The explicit model is applied **only when
monthly ambient temperature is available** (NASA POWER `T2M`); otherwise the
thermal factor is 1 and a bundled ~4 % temperature loss is restored via the loss
factor (§6.1) to avoid optimistic estimates. When ambient temperature *is* used,
`systemLosses` must exclude temperature to avoid double counting.

---

## 5. Shading / solar-access model

Solar access (a.k.a. TSRF — Total Solar Resource Fraction) is the **energy-weighted
fraction of the annual sun resource that reaches a point**, computed by ray
casting in a Web Worker. World frame: **x = east, y = south, z = up**.

### 5.1 Sun-path sampling

Sun positions are sampled on the 15th of each month, every 30 minutes from local
04:00–20:00, using the single canonical **SunCalc**-based position function
(`utils/solar-calculations.ts`, shared with the Sun-Path panel and the 3-D view).
Only daylight samples (elevation > 0) are kept (`SunPathEngine.ts`).

### 5.2 Clear-sky weighting

Each sun sample is weighted by its clear-sky horizontal irradiance so low-sun
hours count less than midday. Air mass uses **Kasten & Young (1989)**:

```
AM = 1 / ( cos z + 0.50572 · (96.07995 − z)^(−1.6364) )         z = zenith in degrees
```
and the clear-sky beam uses the **Meinel** transmission law:

```
DNI       = G_sc · 0.7^(AM^0.678)
beam      = DNI · sin(elevation)
diffuse   = 0.10 · DNI · sin(elevation)        (DIFFUSE_SHARE = 0.10)
```
(`SunPathEngine.ts → clearSkyComponents`). The beam and diffuse weights are
stored separately on each sample.

### 5.3 Occluders

Three occluder types are ray-tested (`shadingGeometry.ts`):

- **Cylinder** — trees / round objects: analytic ray–cylinder intersection over
  `[baseZ, baseZ+height]`, radius = footprint radius.
- **Prism** — buildings / walls: the **true polygon footprint** extruded
  vertically. The ray's z-slab interval `[baseZ, topZ]` is intersected, and the
  XY projection of that segment is tested against the actual polygon
  (`rayIntersectsPrism`). This replaces an earlier axis-aligned-bounding-box test
  that over-shaded angled footprints.
- **Quad** — a tilted PV module rectangle, for **inter-row self-shading**. Each
  module is a 3-D quad (Möller–Trumbore ray–triangle ×2); a module excludes its
  own quad via an owner id so it never shades itself.

A per-occluder axis-aligned bounding box provides a cheap broad-phase reject
before the precise test (`rayHitsAABB3`).

### 5.4 Far-horizon (terrain) shading

An optional horizon profile (obstruction elevation per azimuth bin, interpolated)
blocks the **beam** when the sun is below the skyline for its azimuth; diffuse and
ground-reflected components are retained (`EnergyYield.ts → poaSubHourlySamples`,
`horizonElevationAt`).

### 5.5 Solar-access combination (beam vs diffuse)

Beam is blocked per sun position (binary — correct for direct light); diffuse is
only partially removed, scaled by a configurable **sky-view factor** (SVF):

```
access = ( Σ visibleBeam + SVF · Σ diffuse ) / ( Σ beam + Σ diffuse )
```
(`shadingGeometry.ts → combineAccess`). SVF defaults to 1 (open sky); lower it for
dense/urban sites. Consequences:

- Unshaded point → 100 %.
- Fully beam-blocked point → floors at the diffuse fraction (≈ 10 % at SVF = 1),
  **not** 0 % as in the previous all-or-nothing model.
- Each ray cast is unchanged in count, so this adds no measurable cost.

### 5.6 Coupling to yield

Per-module solar access (0–100 %) is averaged per sub-array and applied as the
shading factor in the yield calculation (`SystemYield.ts → subArrayShadingFactor`),
so shading directly scales generation.

---

## 6. Yield assembly

### 6.1 Monthly energy

```
E_month = POA_month · kWp · L_eff · f_thermal,month · S · C_month · (1 − soiling_month) · (1 + g_bifacial)
```
(`EnergyYield.ts → calculateEnergyYield`), where:

- **kWp** = panel count × module wattage / 1000 (DC, at STC 1 kW/m²).
- **L_eff** (non-thermal system losses):
  ```
  L_eff = (1 − systemLosses)              when monthly ambient T is available
        = (1 − systemLosses) · 0.96       otherwise (restores ~4% bundled temp loss)
  ```
  `systemLosses` default 0.10 covers soiling*, DC/AC ohmic, inverter conversion,
  mismatch, LID and availability. (*Use the explicit soiling term instead when a
  soiling profile is supplied.)
- **f_thermal** — §4.3.
- **S** — shading factor (solar access, §5.6), 0–1.
- **C** — inverter clipping factor (§6.2).
- **soiling** — optional monthly soiling loss (e.g. `indiaMonthlySoilingLossPct`).
- **g_bifacial** — bifacial rear-gain (§6.3).

### 6.2 Inverter clipping

Instantaneous AC output is capped at the inverter rating, modelled sub-hourly:

```
P(t)        = kWp · L_eff · f_thermal,month · S · (1 + g_bifacial) · POA(t)
C_month     = Σ min( P(t), P_ac,max ) / Σ P(t)
```
(`EnergyYield.ts → clippingFactorForMonth`). The system-wide inverter AC limit is
allocated to each sub-array in proportion to its DC capacity
(`SystemYield.ts`). With no inverter limit supplied, C = 1 (DC-side estimate).

### 6.3 Bifacial rear-gain (first-order)

```
heightTerm   = clearance / (clearance + 0.5)
openness     = 1 − min(GCR, 0.9)
rearFraction = albedo · (0.35 + 0.45·heightTerm) · (0.5 + 0.5·openness)
g_bifacial   = bifaciality · rearFraction
```
(`EnergyYield.ts → bifacialGainFraction`). Calibrated to ≈ 5 % (rooftop) … ≈ 11 %
(elevated/ground). This is an engineering estimate, **not** a ray-traced rear-
irradiance model. Default bifaciality 0 (monofacial → no gain).

### 6.4 Degradation, lifetime, and headline metrics

```
E_year1        = Σ E_month
E_lifetime     = Σ_{y=0..Y−1} E_year1 · (1 − d/100)^y        (d = degradation %/yr, default 0.5; Y = 25)
specific yield = E_year1 / kWp                                (kWh/kWp/yr)
PR             = E_year1 / Σ_subarray (POA_annual · kWp)      (performance ratio; POA in kWh/m² = reference yield)
```
(`EnergyYield.ts`, `SystemYield.ts`). Year 1 is taken at nameplate (no separate
first-year LID by default — see §7).

---

## 7. Assumptions

1. **Climatological resource.** Monthly GHI/temperature/albedo are multi-year
   averages (NASA POWER) or TMY (NSRDB), bucketed to ~0.1° (~11 km) and cached 30
   days. Results represent a *typical* year, not a specific calendar year.
2. **Representative-day method.** Each month is modelled on one Klein average day
   and scaled by days-in-month, rather than 8760-hour simulation.
3. **Perez (1990) anisotropic sky** for diffuse transposition, including
   circumsolar and horizon-brightening terms, with Martin–Ruiz IAM on all three
   POA components (`Transposition.ts`).
4. **Linear datasheet temperature model** (NOCT + γ_Pmax). No two-diode / IV-curve
   model and no wind-speed-dependent module temperature.
5. **Solar access is geometric and beam-weighted.** Diffuse is retained via a
   single sky-view factor; ground-reflected light is handled in the POA model, not
   in the access metric.
6. **Occluders are vertical extrusions** (prisms/cylinders) plus tilted module
   quads. Sloped roof surfaces themselves are not occluders.
7. **Inverter clipping** uses the representative-day POA shape scaled by kWp and
   losses; AC limit allocated by DC share across sub-arrays.
8. **Default coefficients** (overridable per project): albedo 0.2, system losses
   10 %, γ_Pmax −0.35 %/°C, NOCT 44 °C, degradation 0.5 %/yr, analysis 25 yr,
   diffuse share (access weighting) 0.10, sky-view factor 1.0.

---

## 8. Limitations

1. **No validation benchmark yet.** Outputs have not been formally compared to
   PVsyst / SAM / measured plant data; accuracy figures in §9 are engineering
   expectations, not measured error bars.
2. **Perez coefficients are the all-sites composite** — site-specific fits can
   differ by ~1 % POA; the model is also applied to synthetic (Collares-Pereira)
   sub-hourly profiles in the representative-day path, where it is formally
   defined for measured hourly data.
3. **Solar access beam/diffuse split is clear-sky** (Meinel, 10 % diffuse share),
   whereas the *yield* uses NASA all-sky clearness. The access ratio is fairly
   insensitive to this, but the two irradiance bases are not perfectly
   self-consistent.
4. **Self-shading is approximate** — modules are flat tilted quads tested for full
   occlusion of the sample point; electrical mismatch under partial shading
   (cell/sub-string bypass behaviour) is not modelled.
5. **Far-shading horizon is a uniform/azimuth-binned elevation**, not an imported
   terrain/skyline survey.
6. **First-year light-induced degradation (LID)** is off by default (year 1 =
   nameplate), which is marginally optimistic vs. manufacturer warranty curves;
   it is available as an input but not defaulted.
7. **Cable ampacity** (electrical engine, separate from this document) uses a
   single reference install-method column with temperature/grouping derates, not
   the full IS 3961 / IEC 60364-5-52 method tables.
8. **No snow losses** are modelled explicitly; they are subsumed into the flat
   system-loss term. (Spectral response is modelled in the 8760 path via an
   air-mass modifier; IAM is modelled in both paths via Martin–Ruiz — see §2.3.)

---

## 9. Expected accuracy

These are engineering expectations for a **well-characterised site with real
weather supplied** (NASA POWER or NSRDB), pending formal validation:

| Quantity | Expected agreement |
|----------|--------------------|
| Annual specific yield vs. a full hourly tool (PVsyst/SAM) | ~ ±5–10 % |
| Monthly energy shape | good (resource-driven), worst around the monsoon transition |
| Performance ratio | realistic band ~ 0.75–0.85 (unit-tested) |
| Solar access (near-object shading) | directionally correct; geometric estimate, slightly conservative when beam is blocked |
| Inverter clipping loss | reasonable for typical DC/AC ratios; representative-day (not 8760-hr) |
| Bifacial gain | order-of-magnitude / first-order only |

Drivers of error, in rough order: (1) resource data vs. the actual year
(±5–10 % alone), (2) the flat system-loss assumption, (3) representative-day
vs. 8760-hour integration (import a TMY file for true hourly). For **bankable**
accuracy, run a validation pass against PVGIS/NSRDB/PVsyst for several known sites
and tune `systemLosses` and the clearness inputs to match.

The internal consistency of the models is covered by the unit-test suite
(`engine/__tests__`, `utils/__tests__`): irradiance recovers GHI on a flat plane,
specific yield lands in a plausible band, shading is directionally correct, the
beam/diffuse split behaves as specified, and the financial metrics
(IRR/NPV/payback) are self-consistent.

---

## 10. References

- Duffie, J. A., & Beckman, W. A. *Solar Engineering of Thermal Processes* (Wiley)
  — extraterrestrial radiation, angle of incidence, isotropic transposition.
- Cooper, P. I. (1969). The absorption of solar radiation in solar stills.
  *Solar Energy* — declination.
- Liu, B. Y. H., & Jordan, R. C. (1960). The interrelationship and characteristic
  distribution of direct, diffuse and total solar radiation. *Solar Energy* —
  isotropic diffuse and hourly diffuse ratio.
- Collares-Pereira, M., & Rabl, A. (1979). The average distribution of solar
  radiation. *Solar Energy* — hourly-to-daily total ratio (a, b coefficients).
- Erbs, D. G., Klein, S. A., & Duffie, J. A. (1982). Estimation of the diffuse
  radiation fraction. *Solar Energy* — monthly diffuse fraction correlation.
- Kasten, F., & Young, A. T. (1989). Revised optical air mass tables.
  *Applied Optics* — relative air mass.
- Perez, R., Ineichen, P., Seals, R., Michalsky, J., & Stewart, R. (1990).
  Modeling daylight availability and irradiance components from direct and
  global irradiance. *Solar Energy* 44(5) — anisotropic diffuse transposition
  (all-sites composite coefficients).
- Martin, N., & Ruiz, J. M. (2001). Calculation of the PV modules angular losses
  under field conditions by means of an analytical model. *Solar Energy
  Materials and Solar Cells* 70(1) — incidence-angle modifier (beam and
  hemispheric diffuse forms).
- Meinel, A. B., & Meinel, M. P. (1976). *Applied Solar Energy* — clear-sky beam
  transmission `0.7^(AM^0.678)`.
- IEC 61215 / module datasheets — NOCT cell-temperature model and temperature
  coefficients.
- NASA POWER (power.larc.nasa.gov) — climatological GHI, T2M, albedo, wind.
- NREL NSRDB / PSM3 (nsrdb.nrel.gov) — TMY irradiance and temperature.
- Möller, T., & Trumbore, B. (1997). Fast, minimum-storage ray/triangle
  intersection. *Journal of Graphics Tools* — module-quad ray test.

> Financial assumptions (PM Surya Ghar subsidy, tariff/net-metering, IRR/NPV/LCOE,
> CEA CO₂ factor) are documented alongside `engine/FinancialEngine.ts`, which is
> outside the scope of this calculation-engine reference.
