# Solar Destroyer

A 3D Solar System destruction and cybersecurity CTF browser game built with **Three.js** and **Vite** (vanilla JS, 100% client-side static site).

## Features
- **Hyper-Realistic 3D Solar System**: Real 2K Solar System Scope surface, night-light, cloud, specular, normal, and Saturn ring alpha maps in `public/textures/`, plus Milky Way skybox, UnrealBloom post-processing, Fresnel atmospheric scattering, axial tilts, Kepler orbital period ratios, and an `InstancedMesh` asteroid belt.
- **4 Tactical Weapons**:
  1. **Thermonuclear Warhead (`1`)** — High burst damage, long recharge.
  2. **Particle Laser Beam (`2`)** — Continuous beam requiring sustained aim on the orbiting planet.
  3. **Homing Missile Salvo (`3`)** — 6 tracking warheads with fading smoke trails.
  4. **Gravity Influence Device (`4`)** — Deploys a gravitational well that captures passing belt meteors and redirects them into the targeted planet for massive kinetic impact damage.
- **Regenerating Planetary Shields**: Planets regenerate HP if you pause your assault, scaling from Mercury (lowest) up to Jupiter (highest).
- **8-Stage Cybersecurity CTF (`ISFCR{...}`)**: Destroying each planet locks its tool fragment behind a unique reverse-engineering / browser-forensics challenge. Verification uses **SHA-256 hashes only** (`src/ctf/flagHashes.js`).
- **Endgame**: Recovering all 8 fragments unlocks the **Solar Breaker** to breach the Sun's shield, trigger a supernova, and crown you on `victory.html`.

---

## Customizing the CTF Flags
Edit **`flags.config.mjs`** in the project root and replace the placeholder `ISFCR{...}` values (and optional `xorKey` for Neptune):

```bash
npm run sync-flags
```

`sync-flags` automatically runs before `npm run dev` and `npm run build`:
- Writes **only SHA-256 hashes + hints** to `src/ctf/flagHashes.js`.
- Injects each planet's encoded/hidden artifact into its designated location:
  - **Mercury**: HTML comment in `index.html`
  - **Venus**: `console.log` telemetry on load
  - **Mars**: Base64 payload in `src/ctf/marsTelemetry.js`
  - **Earth**: Hex-encoded CSS custom property (`--earth-uplink-hex`) in `src/styles/main.css`
  - **Jupiter**: ROT13 text in hidden DOM element `#jupiter-storm-cipher`
  - **Saturn**: Split across two separate JS files/chunks (`saturnRingAlpha.js` & `saturnRingBeta.js`)
  - **Uranus**: Obfuscated JS decoder function (`window.__URANUS_PROBE__`)
  - **Neptune**: XOR-encrypted byte array (`window.__NEPTUNE_VAULT__`) paired with `DEEP_SPACE_SYNC_KEY` in `src/audio/SpaceAudio.js`

---

## Running Locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

## Building & Deploying (Static Site)

```bash
npm run build
```

This generates a static production bundle in `dist/` (including `index.html`, `victory.html`, textures, and split JS chunks) ready to deploy on **Netlify**, **Vercel**, **Cloudflare Pages**, or **GitHub Pages**.
