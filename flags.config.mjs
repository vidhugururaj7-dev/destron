/**
 * ============================================================================
 * SOLAR DESTROYER - MASTER CTF FLAG CONFIGURATION
 * ============================================================================
 * Replace the placeholder `ISFCR{...}` flag strings below with your own
 * hackathon flags before building or deploying.
 *
 * After editing this file, run:
 *   npm run sync-flags
 * (This also runs automatically on `npm run dev` and `npm run build`.)
 *
 * SECURITY NOTE:
 * - Only SHA-256 digests are written into `src/ctf/flagHashes.js` for check logic.
 * - Each planet's plaintext flag is transformed & hidden in its designated location.
 * - This file is NEVER bundled into `dist/` and is blocked from dev HTTP access.
 * ============================================================================
 */

export default {
  // 1. Mercury — Hidden in an HTML comment in index.html
  mercury: {
    flag: 'ISFCR{m3rcury_c0mm3nt_s0urc3_l34k}', // <-- REPLACE WITH YOUR MERCURY FLAG
    hint: 'Close to the Sun, secrets hide in plain sight before the DOM even renders. View the raw page source.',
  },

  // 2. Venus — Printed via console.log on page load
  venus: {
    flag: 'ISFCR{v3nus_t3l3m3try_c0ns0l3_d4t4}', // <-- REPLACE WITH YOUR VENUS FLAG
    hint: 'The thick sulfuric clouds broadcast unencrypted chatter to any engineer watching the browser console.',
  },

  // 3. Mars — Base64-encoded payload inside a JS module
  mars: {
    flag: 'ISFCR{m4rs_b4s364_r0v3r_upl1nk}', // <-- REPLACE WITH YOUR MARS FLAG
    hint: 'Intercepted Mars rover telemetry looks gibberish ending in "=" — decode the Base64 in window.__SOLAR_TELEMETRY__.mars.',
  },

  // 4. Earth — Hex-encoded string inside a CSS custom property (--earth-uplink-hex)
  earth: {
    flag: 'ISFCR{34rth_css_h3x_st1ll_st4nd1ng}', // <-- REPLACE WITH YOUR EARTH FLAG
    hint: 'Look beneath the surface styling — Earth\'s uplink beacon is painted in hex inside a root CSS variable.',
  },

  // 5. Jupiter — ROT13-encoded text inside a hidden DOM element
  jupiter: {
    flag: 'ISFCR{jup1t3r_gr34t_r0t13_st0rm}', // <-- REPLACE WITH YOUR JUPITER FLAG
    hint: 'A giant storm lurks hidden in the DOM (`hidden` element). Rotate the alphabet by 13 steps to calm it.',
  },

  // 6. Saturn — Split across two separate JS files / chunks
  saturn: {
    flag: 'ISFCR{s4turn_tw0_r1ng_ch4nks_j01n}', // <-- REPLACE WITH YOUR SATURN FLAG
    hint: 'Like Saturn\'s divided rings, this secret is split across two separate JS files (`ringA` & `ringB`). Join them.',
  },

  // 7. Uranus — Obfuscated JS function that reconstructs the flag (reverse-engineering)
  uranus: {
    flag: 'ISFCR{ur4nus_r3v3rs3_th3_t1lt_c1ph3r}', // <-- REPLACE WITH YOUR URANUS FLAG
    hint: 'Inspect `window.__URANUS_PROBE__` in the debugger — solve its signature check or reverse its char-code math.',
  },

  // 8. Neptune — XOR-encrypted byte array with the key hidden elsewhere in the codebase
  neptune: {
    flag: 'ISFCR{n3ptun3_x0r_d33p_sp4c3_k3y}', // <-- REPLACE WITH YOUR NEPTUNE FLAG
    hint: 'Decrypt `window.__NEPTUNE_VAULT__.cipher` with XOR — the deep-space sync key is stashed in the audio subsystem.',
    xorKey: 'N3PTUN3_ABYSS', // <-- Optional: change the XOR key used to encrypt Neptune's flag
  },
};
