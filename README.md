# SER Madrid Parking Map

Interactive web map for browsing **Madrid's Regulated Parking Service (SER)** — blue zones, green zones, high-turnover zones, parking spaces per street, and coin-meter locations.

Designed for drivers who need to quickly find street parking near their destination and plan a driving cruise route through nearby streets.

## Features

| Feature | Description |
|---|---|
| **Map browsing** | Drag, zoom, and click any parking point to see street details |
| **Zone visualization** | Color-coded points: blue (Zona Azul), green (Zona Verde), orange (Alta Rotación) |
| **Parking meters** | Yellow dots showing active coin-meter locations |
| **Fuzzy search** | Type a street name or landmark — autocomplete combines local SER data with Photon geocoding |
| **GPS location** | One-tap geolocation via the browser API |
| **Draggable pin** | Place and drag a pin to plan ahead without being on-site |
| **Walking radius** | 5-min (400 m) or 10-min (800 m) circle highlighting reachable parking |
| **Cruise route** | OSRM-optimized driving tour through the top 10 parking streets (nearest-first), with numbered map markers |
| **Multi-select stops** | Toggle individual stops on/off; Google Maps exports all selected, Waze navigates to the first |
| **Filters** | Toggle blue / green / high-turnover zones and meters on or off |
| **Responsive** | Desktop sidebar + floating controls; mobile bottom bar |

## Tech Stack

| Layer | Technology | Role |
|---|---|---|
| UI framework | [React 18](https://react.dev) + TypeScript | Component architecture |
| Build tool | [Vite](https://vite.dev) | Dev server, production bundling, CSV asset handling |
| Map engine | [MapLibre GL JS](https://maplibre.org) | WebGL map rendering (vector/raster) |
| Base tiles | [OpenStreetMap](https://www.openstreetmap.org) | Free raster tile layer |
| Styling | [TailwindCSS 3](https://tailwindcss.com) | Utility-first CSS |
| Fuzzy search | [Fuse.js](https://www.fusejs.io) | Client-side fuzzy matching on street names |
| Geocoding | [Photon](https://photon.komoot.io) (Komoot) | Place/landmark search via free geocoding API |
| CSV parsing | [PapaParse](https://www.papaparse.com) | Client-side CSV → JSON |
| Coordinate projection | [Proj4js](http://proj4js.org) | EPSG:25830 (UTM zone 30N) → WGS 84 |
| Route optimization | [OSRM](https://project-osrm.org) | Traveling-salesman trip solver (considers one-way streets, road network) |
| Geospatial utils | Custom `geo.ts` | Haversine distance, circle polygon, point-in-polygon |
| Navigation export | Google Maps & Waze URL schemes | One-tap driving navigation |

## Data Sources

All data comes from **Madrid Open Data** (datos.madrid.es):

| Dataset | Portal ID | Contents |
|---|---|---|
| SER Calles y plazas | `218228` | Street addresses, zone type, parking spaces per address, UTM coordinates |
| SER Parquímetros | `300481` | Coin-meter locations (lat/lng), status, decommission dates |
| Zonas SER | `200077` | Zone boundary definitions (currently bundled but not used for geometry) |

CSV files are stored in `src/data/` and parsed client-side. To update, download fresh CSVs from the portal and replace the files.

## Project Structure

```
madrid-ser/
├── src/
│   ├── components/
│   │   ├── Map.tsx            # MapLibre map, layers, interactions
│   │   ├── Search.tsx         # Autocomplete search bar
│   │   ├── Filters.tsx        # Zone/meter toggle panel
│   │   ├── Popup.tsx          # Street detail card on click
│   │   ├── CruisePanel.tsx    # Cruise route list + nav export
│   │   └── BottomBar.tsx      # Mobile controls
│   ├── utils/
│   │   ├── dataLoader.ts      # CSV parsing, projection, GeoJSON assembly
│   │   ├── search.ts          # Fuse.js + Photon combined search
│   │   ├── cruise.ts          # OSRM trip optimization + URL builders
│   │   └── geo.ts             # Haversine, circle polygon, PIP
│   ├── data/                  # Raw CSV files from Madrid Open Data
│   ├── App.tsx                # Root component, state orchestration
│   ├── main.tsx               # Entry point
│   └── index.css              # Tailwind directives
├── index.html
├── package.json
├── vite.config.ts
├── tsconfig.json
├── tailwind.config.js
└── postcss.config.js
```

## Getting Started

### Prerequisites

- **Node.js** ≥ 18
- **npm** (or pnpm / yarn)

### Install & Run

```bash
# Clone the repo
git clone <repo-url>
cd madrid-ser

# Install dependencies
npm install

# Start dev server
npm run dev
# → http://localhost:5173
```

### Build for Production

```bash
npm run build
# Output in dist/
```

## Deployment

### GitHub Pages

A workflow is included at `.github/workflows/deploy.yml`. Push to `main` to trigger automatic build and deploy.

### Cloudflare Pages

1. Connect the GitHub repo in the Cloudflare dashboard
2. Build command: `npm run build`
3. Output directory: `dist`
4. Done — automatic deploys on push

### Any Static Host

The `dist/` folder is fully static. Upload it to Netlify, Vercel, S3 + CloudFront, or any static file server.

## Updating Data

1. Download updated CSVs from [datos.madrid.es](https://datos.madrid.es)
2. Replace the files in `src/data/`:
   - `218228-1-ser-calles-csv.csv`
   - `300481-1-ser-parquimetros-csv.csv`
3. Rebuild and deploy

Data is typically updated quarterly by the Ayuntamiento de Madrid.

## License

This project is provided as-is for personal and educational use. See individual dependency licenses for commercial considerations.

## Acknowledgments

- **[Ayuntamiento de Madrid](https://datos.madrid.es)** — Open data portal providing SER parking datasets
- **[OpenStreetMap](https://www.openstreetmap.org)** — Base map tiles and road data (© OpenStreetMap contributors, ODbL)
- **[OSRM](https://project-osrm.org)** — Open Source Routing Machine for driving route optimization (public demo server)
- **[Photon](https://photon.komoot.io)** — Free geocoding API powered by OpenStreetMap data (by Komoot)
- **[MapLibre](https://maplibre.org)** — Open-source fork of Mapbox GL JS
- **[Fuse.js](https://www.fusejs.io)** — Lightweight fuzzy-search library
- **[PapaParse](https://www.papaparse.com)** — Fast CSV parser for the browser
- **[Proj4js](http://proj4js.org)** — JavaScript coordinate transformation library

---

Built with React, Vite, MapLibre, and data from Madrid Open Data.
