# Solar Designer Studio

A browser-based solar PV design studio for laying out rooftop and ground-mount systems, running shading/solar-access analysis, sizing wires, and generating financial and energy yield estimates. Built with React, TypeScript, Vite, Konva (2D), and three.js (3D).

The interface is fully responsive and works on desktop, tablet, and mobile (Android + iOS) with touch gestures including pinch-to-zoom on the design canvas.

## Features

- **2D design canvas** (Konva) — draw roofs, obstructions, site objects, and place modules with drag, tap, and pinch-to-zoom.
- **3D view** (three.js / react-three-fiber) — visualize the array on the building with a full-day sun/shading simulation.
- **Single-line diagram (SLD)** — auto-generated electrical schematic.
- **Engines** — placement, energy yield, shading geometry, solar access, mounting structure/BOM, wire sizing, and financial modeling.
- **Solar access & irradiance maps** — per-module shading analysis.
- **Auto-stringing** — automatic inverter/MPPT string assignment.
- **Mobile-first responsive UI** — slide-in tool/properties drawers, bottom navigation, and touch-friendly controls.

## Tech stack

- React 18 + TypeScript
- Vite 4
- Zustand (state)
- react-konva / Konva (2D rendering)
- three.js / @react-three/fiber / @react-three/drei (3D)
- Tailwind CSS + custom CSS
- Vitest (tests)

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
    solar-designer/      # Legacy/standalone designer components
    solar-studio/        # Main studio app
      canvas/            # 2D Konva canvas
      engine/            # Calculation engines (+ tests)
      panels/            # Right-panel property editors & modals
      store/             # Zustand store + types
      toolbar/           # Top bar, left toolbar, settings
      views/             # 2D / 3D / SLD view wrappers
      hooks/             # Shared hooks (keyboard shortcuts, useIsMobile)
      utils/             # Geometry & serialization helpers
  pages/                 # Route pages
  shared/                # Shared types, schemas, constants
  utils/                 # Cross-cutting utilities
docs/                    # Design notes
```

## Security note

Client-side map keys are shipped to the browser by design. Always restrict your Google Maps key by HTTP referrer (and API) in the Google Cloud Console. Never commit private/server secrets to the repository.

## License

See [LICENSE](LICENSE).
