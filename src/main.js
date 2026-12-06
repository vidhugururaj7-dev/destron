import * as THREE from 'three';
import { PLANET_CONFIGS, SUN_CONFIG } from './config/solarData.js';
import { SceneManager } from './engine/SceneManager.js';
import { SunSystem } from './engine/SunSystem.js';
import { PlanetSystem } from './engine/PlanetSystem.js';
import { AsteroidBelt } from './engine/AsteroidBelt.js';
import { WeaponSystem } from './engine/WeaponSystem.js';
import { SpaceAudio } from './audio/SpaceAudio.js';
import { CTFManager } from './ctf/ctfManager.js';
import { emitVenusTelemetry } from './ctf/venusTelemetry.js';
import { registerMarsTelemetry } from './ctf/marsTelemetry.js';
import { mountSaturnAlpha } from './ctf/saturnRingAlpha.js';
import { mountSaturnBeta } from './ctf/saturnRingBeta.js';
import { registerUranusProbe } from './ctf/uranusProtocol.js';
import { registerNeptuneVault } from './ctf/neptuneVault.js';

const SAVE_KEY = 'solar_destroyer_save_v1';

// Initialize hidden CTF telemetry artifacts on page load
emitVenusTelemetry();
registerMarsTelemetry();
mountSaturnAlpha();
mountSaturnBeta();
registerUranusProbe();
registerNeptuneVault();

// =========================================================
// PERSISTENT SAVE STATE
// =========================================================
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { destroyed: [], solved: [], solarBreakerEquipped: false };
    const parsed = JSON.parse(raw);
    return {
      destroyed: Array.isArray(parsed.destroyed) ? parsed.destroyed : [],
      solved: Array.isArray(parsed.solved) ? parsed.solved : [],
      solarBreakerEquipped: Boolean(parsed.solarBreakerEquipped),
    };
  } catch {
    return { destroyed: [], solved: [], solarBreakerEquipped: false };
  }
}

function writeSave(save) {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
}

let saveState = loadSave();

// =========================================================
// DOM REFERENCES
// =========================================================
const canvas = document.getElementById('solar-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingBar = document.getElementById('loading-bar');
const loadingPercent = document.getElementById('loading-percent');
const loadingAsset = document.getElementById('loading-asset');
const startScreen = document.getElementById('start-screen');
const startBtn = document.getElementById('start-btn');
const resetSaveStartBtn = document.getElementById('reset-save-start-btn');
const hud = document.getElementById('hud');
const reticle = document.getElementById('reticle');

const fragmentCountEl = document.getElementById('fragment-count');
const orbitSpeedBtn = document.getElementById('orbit-speed-btn');
const targetNameEl = document.getElementById('target-name');
const targetStatusBadge = document.getElementById('target-status-badge');
const targetRegenBadge = document.getElementById('target-regen-badge');
const targetHpFill = document.getElementById('target-hp-fill');
const targetHpVal = document.getElementById('target-hp-val');
const targetHpMax = document.getElementById('target-hp-max');
const targetInfoEl = document.getElementById('target-info');
const targetCtfBtn = document.getElementById('target-ctf-btn');

const planetListEl = document.getElementById('planet-list');
const sunTargetBtn = document.getElementById('sun-target-btn');
const sunLockLabel = document.getElementById('sun-lock-label');
const fragmentGridEl = document.getElementById('fragment-grid');
const endgameBanner = document.getElementById('endgame-banner');
const equipBreakerBtn = document.getElementById('equip-breaker-btn');
const hudToast = document.getElementById('hud-toast');
const supernovaFlash = document.getElementById('supernova-flash');

const overviewBtn = document.getElementById('overview-btn');
const audioBtn = document.getElementById('audio-btn');
const resetBtn = document.getElementById('reset-btn');
const fireActionBtn = document.getElementById('fire-action-btn');
const weaponBtns = Array.from(document.querySelectorAll('.weapon-btn'));

const ammoEls = {
  nuke: document.getElementById('ammo-nuke'),
  laser: document.getElementById('ammo-laser'),
  missiles: document.getElementById('ammo-missiles'),
  gravity: document.getElementById('ammo-gravity'),
};
const cdEls = {
  nuke: document.getElementById('cd-nuke'),
  laser: document.getElementById('cd-laser'),
  missiles: document.getElementById('cd-missiles'),
  gravity: document.getElementById('cd-gravity'),
};

// =========================================================
// CORE SYSTEMS
// =========================================================
let gameStarted = false;
let lockedTargetId = 'mercury';
let toastTimeout = null;
let directAimMode = true;
let isSupernovaEnding = false;

const audio = new SpaceAudio();

function showToast(msg, duration = 2800) {
  hudToast.textContent = msg;
  hudToast.classList.remove('hidden');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    hudToast.classList.add('hidden');
  }, duration);
}

const sceneManager = new SceneManager(canvas, {
  onProgress: (url, loaded, total) => {
    const pct = Math.round((loaded / Math.max(1, total)) * 100);
    loadingBar.style.width = `${pct}%`;
    loadingPercent.textContent = `${pct}%`;
    loadingAsset.textContent = url.split('/').pop() || 'Asset';
  },
  onReady: () => {
    loadingBar.style.width = '100%';
    loadingPercent.textContent = '100%';
    loadingAsset.textContent = 'All 2K Planetary Maps Ready';
    setTimeout(() => {
      loadingScreen.classList.remove('active');
      startScreen.classList.add('active');
    }, 350);
  },
});

const sunSystem = new SunSystem(sceneManager);
const planetSystem = new PlanetSystem(sceneManager);
const asteroidBelt = new AsteroidBelt(sceneManager);

const ctfManager = new CTFManager({
  audio,
  onSolved: (planetId) => {
    if (!saveState.solved.includes(planetId)) {
      saveState.solved.push(planetId);
      writeSave(saveState);
    }
    const p = planetSystem.getPlanet(planetId);
    if (p) p.flagSolved = true;
    renderSidePanels();
    showToast(`${p?.name || planetId} tool fragment acquired! (${saveState.solved.length}/8)`);

    if (saveState.solved.length === PLANET_CONFIGS.length) {
      showToast('ALL 8 FRAGMENTS ACQUIRED — EQUIP THE SOLAR BREAKER TO SHATTER THE SUN!', 4500);
    }
  },
});

const weaponSystem = new WeaponSystem({
  sceneManager,
  planetSystem,
  sunSystem,
  asteroidBelt,
  audio,
  onDamageFeedback: (targetId, dmg, destroyedNow) => {
    if (destroyedNow) {
      if (targetId === 'sun') {
        handleSunDestroyed();
      } else {
        handlePlanetDestroyed(targetId);
      }
    }
  },
});

// Restore saved progression
function applySavedState() {
  planetSystem.restoreDestroyedState(saveState.destroyed);
  for (const id of saveState.solved) {
    const p = planetSystem.getPlanet(id);
    if (p) p.flagSolved = true;
  }
  const allSolved = saveState.solved.length >= PLANET_CONFIGS.length;
  if (allSolved && saveState.solarBreakerEquipped) {
    weaponSystem.solarBreakerEquipped = true;
    sunSystem.setVulnerable(true);
  } else {
    weaponSystem.solarBreakerEquipped = false;
    sunSystem.setVulnerable(false);
  }
  if (saveState.destroyed.length > 0 || saveState.solved.length > 0) {
    resetSaveStartBtn.classList.remove('hidden');
  } else {
    resetSaveStartBtn.classList.add('hidden');
  }
}

applySavedState();

function handlePlanetDestroyed(planetId) {
  weaponSystem.stopLaser();
  sceneManager.addScreenShake(1.65);
  audio.playExplosion(1.9);

  if (!saveState.destroyed.includes(planetId)) {
    saveState.destroyed.push(planetId);
    writeSave(saveState);
  }
  renderSidePanels();

  const p = planetSystem.getPlanet(planetId);
  if (p && !p.flagSolved) {
    setTimeout(() => {
      ctfManager.open(p);
    }, 950);
  }
}

function handleSunDestroyed() {
  if (isSupernovaEnding) return;
  isSupernovaEnding = true;
  weaponSystem.stopLaser();
  sceneManager.addScreenShake(3.0);
  audio.playExplosion(2.8);
  showToast('SOLAR CORE COLLAPSE — SUPERNOVA IMMINENT!', 4000);

  localStorage.setItem(
    'solar_destroyer_victory_stats',
    JSON.stringify({
      planetsDestroyed: saveState.destroyed.length,
      flagsSolved: saveState.solved.length,
      completedAt: Date.now(),
    })
  );

  setTimeout(() => {
    supernovaFlash.classList.add('active');
  }, 850);

  setTimeout(() => {
    window.location.href = './victory.html';
  }, 2400);
}

// =========================================================
// UI RENDERING & INTERACTION
// =========================================================
function selectTarget(id, focusCamera = true) {
  lockedTargetId = id;
  planetSystem.setTargetHighlight(id);

  if (focusCamera) {
    if (id === 'sun') {
      sceneManager.focusOn(sunSystem);
    } else {
      const p = planetSystem.getPlanet(id);
      if (p) sceneManager.focusOn(p);
    }
  }
  renderSidePanels();
  updateTargetHud();
}

function renderSidePanels() {
  fragmentCountEl.textContent = String(saveState.solved.length);

  // Left Target Rail
  planetListEl.innerHTML = '';
  for (const p of planetSystem.planets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `planet-item${p.id === lockedTargetId ? ' active' : ''}${p.destroyed ? ' destroyed' : ''}`;

    let stateText = `${Math.ceil(p.hp)} HP`;
    let stateClass = '';
    if (p.flagSolved) {
      stateText = 'SOLVED';
      stateClass = 'solved';
    } else if (p.destroyed) {
      stateText = 'LOCKED CTF';
      stateClass = 'locked-flag';
    }

    btn.innerHTML = `
      <span class="planet-dot" style="background:${p.color}; box-shadow:0 0 8px ${p.color};"></span>
      <span class="planet-item-name">${p.name}</span>
      <span class="planet-item-state ${stateClass}">${stateText}</span>
    `;
    btn.addEventListener('click', () => selectTarget(p.id, true));
    planetListEl.appendChild(btn);
  }

  const allSolved = saveState.solved.length >= PLANET_CONFIGS.length;
  sunTargetBtn.className = `planet-item sun-item${lockedTargetId === 'sun' ? ' active' : ''}${allSolved ? ' unlocked' : ' locked'}`;
  sunLockLabel.textContent = sunSystem.vulnerable ? 'VULNERABLE' : allSolved ? 'READY' : 'LOCKED';

  // Right Fragment Inventory
  fragmentGridEl.innerHTML = '';
  for (const p of planetSystem.planets) {
    const slot = document.createElement('button');
    slot.type = 'button';
    let cls = 'fragment-slot';
    let status = 'INTACT';
    if (p.flagSolved) {
      cls += ' collected';
      status = 'RECOVERED';
    } else if (p.destroyed) {
      cls += ' pending-ctf';
      status = 'SUBMIT FLAG';
    }
    slot.className = cls;
    slot.innerHTML = `
      <div class="fragment-slot-title">${p.name.toUpperCase()}</div>
      <div class="fragment-slot-status">${status}</div>
    `;
    slot.addEventListener('click', () => {
      if (p.destroyed && !p.flagSolved) {
        ctfManager.open(p);
      } else {
        selectTarget(p.id, true);
      }
    });
    fragmentGridEl.appendChild(slot);
  }

  if (allSolved) {
    endgameBanner.classList.remove('hidden');
    if (weaponSystem.solarBreakerEquipped) {
      equipBreakerBtn.textContent = 'SOLAR BREAKER EQUIPPED';
      equipBreakerBtn.classList.add('equipped');
    } else {
      equipBreakerBtn.textContent = 'EQUIP SOLAR BREAKER';
      equipBreakerBtn.classList.remove('equipped');
    }
  } else {
    endgameBanner.classList.add('hidden');
  }
}

function updateTargetHud() {
  const target = lockedTargetId === 'sun' ? sunSystem : planetSystem.getPlanet(lockedTargetId);
  if (!target) return;

  targetNameEl.textContent = target.name.toUpperCase();
  const pct = Math.max(0, Math.min(100, (target.hp / target.maxHp) * 100));
  targetHpFill.style.width = `${pct}%`;
  targetHpVal.textContent = Math.ceil(target.hp).toLocaleString();
  targetHpMax.textContent = target.maxHp.toLocaleString();

  if (target.id === 'sun') {
    targetCtfBtn.classList.add('hidden');
    if (target.destroyed) {
      targetStatusBadge.textContent = 'SUPERNOVA';
      targetStatusBadge.className = 'status-badge destroyed';
      targetRegenBadge.classList.add('hidden');
      targetInfoEl.textContent = 'Solar core annihilated.';
    } else if (!sunSystem.vulnerable) {
      targetStatusBadge.textContent = 'SHIELDED';
      targetStatusBadge.className = 'status-badge shielded';
      targetRegenBadge.classList.add('hidden');
      targetInfoEl.textContent = `Recover all 8 planet fragments (${saveState.solved.length}/8) to unlock Solar Breaker.`;
    } else {
      targetStatusBadge.textContent = 'BREACHABLE';
      targetStatusBadge.className = 'status-badge';
      const isRegen = target.timeSinceDamage > SUN_CONFIG.regenDelay && target.hp < target.maxHp;
      targetRegenBadge.classList.toggle('hidden', !isRegen);
      targetInfoEl.textContent = 'Solar Breaker online — unleash all weapons on the Sun!';
    }
    return;
  }

  if (target.destroyed) {
    targetStatusBadge.textContent = target.flagSolved ? 'SOLVED' : 'SHATTERED';
    targetStatusBadge.className = 'status-badge destroyed';
    targetRegenBadge.classList.add('hidden');
    if (!target.flagSolved) {
      targetInfoEl.textContent = 'Fragment locked behind cybersecurity challenge.';
      targetCtfBtn.classList.remove('hidden');
    } else {
      targetInfoEl.textContent = 'Tool fragment extracted into inventory.';
      targetCtfBtn.classList.add('hidden');
    }
  } else {
    targetStatusBadge.textContent = 'ACTIVE';
    targetStatusBadge.className = 'status-badge';
    const isRegen = target.timeSinceDamage > target.regenDelay && target.hp < target.maxHp;
    targetRegenBadge.classList.toggle('hidden', !isRegen);
    targetInfoEl.textContent = target.description;
    targetCtfBtn.classList.add('hidden');
  }
}

function updateWeaponHud() {
  const snap = weaponSystem.getSnapshot();
  ammoEls.nuke.textContent = `${snap.nukeAmmo}/${snap.nukeMax}`;
  cdEls.nuke.style.width = `${snap.nukeProgress * 100}%`;

  ammoEls.laser.textContent = `${Math.round(snap.laserEnergy)}%`;
  cdEls.laser.style.width = `${(snap.laserEnergy / snap.laserMax) * 100}%`;

  ammoEls.missiles.textContent = `${snap.missilesAmmo}/${snap.missilesMax}`;
  cdEls.missiles.style.width = `${snap.missilesProgress * 100}%`;

  ammoEls.gravity.textContent = snap.gravityCooldown <= 0 ? 'READY' : `${snap.gravityCooldown.toFixed(1)}s`;
  cdEls.gravity.style.width = `${snap.gravityProgress * 100}%`;
}

// =========================================================
// CONTROLS & INPUT EVENTS
// =========================================================
startBtn.addEventListener('click', () => {
  audio.init();
  gameStarted = true;
  startScreen.classList.remove('active');
  hud.classList.remove('hidden');
  reticle.classList.remove('hidden');
  renderSidePanels();
  const initialTarget =
    planetSystem.planets.find((p) => !p.destroyed)?.id || 'mercury';
  selectTarget(initialTarget, true);
  showToast('Lock onto a planet, wear down its regenerating shield, and capture its CTF flag!');
});

function performReset() {
  localStorage.removeItem(SAVE_KEY);
  localStorage.removeItem('solar_destroyer_victory_stats');
  saveState = { destroyed: [], solved: [], solarBreakerEquipped: false };
  planetSystem.resetAll();
  sunSystem.hp = sunSystem.maxHp;
  sunSystem.destroyed = false;
  sunSystem.mesh.visible = true;
  sunSystem.coronaMesh.visible = true;
  sunSystem.setVulnerable(false);
  weaponSystem.solarBreakerEquipped = false;
  applySavedState();
  renderSidePanels();
  selectTarget('mercury', true);
  showToast('Campaign progress reset.');
}

resetSaveStartBtn.addEventListener('click', performReset);
resetBtn.addEventListener('click', () => {
  if (confirm('Reset all destroyed planets and solved CTF flags?')) {
    performReset();
  }
});

sunTargetBtn.addEventListener('click', () => {
  selectTarget('sun', true);
});

targetCtfBtn.addEventListener('click', () => {
  const p = planetSystem.getPlanet(lockedTargetId);
  if (p && p.destroyed && !p.flagSolved) ctfManager.open(p);
});

equipBreakerBtn.addEventListener('click', () => {
  if (saveState.solved.length < PLANET_CONFIGS.length) return;
  weaponSystem.solarBreakerEquipped = true;
  sunSystem.setVulnerable(true);
  saveState.solarBreakerEquipped = true;
  writeSave(saveState);
  audio.playChime(true);
  renderSidePanels();
  selectTarget('sun', true);
  showToast('SOLAR BREAKER EQUIPPED — Target the Sun and fire!', 4000);
});

const speedModes = [1, 2.5, 0.25];
let speedIdx = 0;
orbitSpeedBtn.addEventListener('click', () => {
  speedIdx = (speedIdx + 1) % speedModes.length;
  planetSystem.orbitSpeedMultiplier = speedModes[speedIdx];
  orbitSpeedBtn.textContent = `${speedModes[speedIdx]}x`;
});

overviewBtn.addEventListener('click', () => {
  sceneManager.setOverview();
});

audioBtn.addEventListener('click', () => {
  audio.init();
  const next = !audio.enabled;
  audio.setEnabled(next);
  audioBtn.textContent = `Audio: ${next ? 'ON' : 'OFF'}`;
});

function setSelectedWeapon(wId) {
  weaponSystem.selectWeapon(wId);
  weaponBtns.forEach((b) => b.classList.toggle('active', b.dataset.weapon === wId));
}

weaponBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    setSelectedWeapon(btn.dataset.weapon);
  });
});

// Fire action button (supports hold for Laser!)
fireActionBtn.addEventListener('pointerdown', () => {
  if (!gameStarted) return;
  directAimMode = false;
  const res = weaponSystem.fireSelected(lockedTargetId);
  if (res.toast) showToast(res.toast);
  else if (!res.fired && res.reason) showToast(res.reason);
});
window.addEventListener('pointerup', () => {
  weaponSystem.stopLaser();
  sceneManager.controls.enabled = true;
});

// Canvas pointer raycasting: click planet to focus; click locked planet or empty space (gravity) to fire
const clickRaycaster = new THREE.Raycaster();
const orbitalPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let pointerDownPos = { x: 0, y: 0 };

canvas.addEventListener('pointermove', (e) => {
  const ndcX = (e.clientX / window.innerWidth) * 2 - 1;
  const ndcY = -(e.clientY / window.innerHeight) * 2 + 1;
  weaponSystem.setPointerNDC(ndcX, ndcY);
});

canvas.addEventListener('pointerdown', (e) => {
  if (!gameStarted || e.button !== 0) return;
  pointerDownPos = { x: e.clientX, y: e.clientY };

  const ndc = new THREE.Vector2(
    (e.clientX / window.innerWidth) * 2 - 1,
    -(e.clientY / window.innerHeight) * 2 + 1
  );
  weaponSystem.setPointerNDC(ndc.x, ndc.y);

  // If Laser is selected & player starts holding directly over the locked target, let them aim freely!
  if (weaponSystem.selectedWeapon === 'laser') {
    clickRaycaster.setFromCamera(ndc, sceneManager.camera);
    const target = lockedTargetId === 'sun' ? sunSystem.mesh : planetSystem.getPlanet(lockedTargetId)?.surfaceMesh;
    if (target && clickRaycaster.intersectObject(target, false).length > 0) {
      sceneManager.controls.enabled = false;
      directAimMode = true;
      const res = weaponSystem.fireSelected(lockedTargetId);
      if (!res.fired && res.reason) showToast(res.reason);
    }
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (!gameStarted || e.button !== 0) return;
  const distMoved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (distMoved > 6) return; // Was an OrbitControls drag

  const ndc = new THREE.Vector2(
    (e.clientX / window.innerWidth) * 2 - 1,
    -(e.clientY / window.innerHeight) * 2 + 1
  );
  clickRaycaster.setFromCamera(ndc, sceneManager.camera);

  const pickables = [...planetSystem.getClickableMeshes(), sunSystem.mesh];
  const hits = clickRaycaster.intersectObjects(pickables, false);

  if (hits.length > 0) {
    const hitId = hits[0].object.userData.targetId;
    if (hitId && hitId !== lockedTargetId) {
      selectTarget(hitId, true);
      return;
    }
    // Clicking the already-locked target fires Nuke / Missiles / Gravity!
    if (hitId === lockedTargetId && weaponSystem.selectedWeapon !== 'laser') {
      const res = weaponSystem.fireSelected(lockedTargetId, hits[0].point);
      if (res.toast) showToast(res.toast);
      else if (!res.fired && res.reason) showToast(res.reason);
    }
  } else if (weaponSystem.selectedWeapon === 'gravity') {
    // Allow clicking in space near the planet to place Gravity Well on the orbital plane
    const planePoint = new THREE.Vector3();
    if (clickRaycaster.ray.intersectPlane(orbitalPlane, planePoint)) {
      const res = weaponSystem.fireSelected(lockedTargetId, planePoint);
      if (res.toast) showToast(res.toast);
      else if (!res.fired && res.reason) showToast(res.reason);
    }
  }
});

// Keyboard shortcuts (ignored while typing inside CTF modal)
window.addEventListener('keydown', (e) => {
  if (!gameStarted) return;
  if (document.activeElement?.tagName === 'INPUT') return;

  if (e.key === '1') setSelectedWeapon('nuke');
  else if (e.key === '2') setSelectedWeapon('laser');
  else if (e.key === '3') setSelectedWeapon('missiles');
  else if (e.key === '4') setSelectedWeapon('gravity');
  else if (e.key === 'Escape') sceneManager.setOverview();
  else if (e.code === 'Space') {
    e.preventDefault();
    directAimMode = false;
    const res = weaponSystem.fireSelected(lockedTargetId);
    if (res.toast) showToast(res.toast);
    else if (!res.fired && res.reason && !e.repeat) showToast(res.reason);
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    weaponSystem.stopLaser();
  }
});

// =========================================================
// MAIN 60FPS ANIMATION LOOP
// =========================================================
const clock = new THREE.Clock();
const targetPosTmp = new THREE.Vector3();
let hudSyncTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  const elapsed = clock.elapsedTime;

  sunSystem.update(dt, elapsed);
  planetSystem.update(dt);

  const activePlanet = planetSystem.getPlanet(lockedTargetId);
  if (activePlanet) activePlanet.getWorldPosition(targetPosTmp);
  asteroidBelt.update(
    dt,
    activePlanet && !activePlanet.destroyed ? targetPosTmp : null,
    planetSystem.orbitSpeedMultiplier
  );

  if (gameStarted) {
    weaponSystem.update(dt, lockedTargetId, directAimMode);
    updateTargetHud();
    updateWeaponHud();

    hudSyncTimer += dt;
    if (hudSyncTimer >= 0.35) {
      hudSyncTimer = 0;
      renderSidePanels();
    }
  }

  sceneManager.update(dt, !gameStarted);
}

animate();
