import * as THREE from 'three';
import { WEAPON_CONFIGS } from '../config/solarData.js';

export class WeaponSystem {
  constructor({ sceneManager, planetSystem, sunSystem, asteroidBelt, audio, onDamageFeedback }) {
    this.sceneManager = sceneManager;
    this.scene = sceneManager.scene;
    this.camera = sceneManager.camera;
    this.planetSystem = planetSystem;
    this.sunSystem = sunSystem;
    this.asteroidBelt = asteroidBelt;
    this.audio = audio;
    this.onDamageFeedback = onDamageFeedback;

    this.selectedWeapon = 'nuke';
    this.solarBreakerEquipped = false;
    this.isFiringLaser = false;
    this.pointerNDC = new THREE.Vector2(0, 0);
    this.raycaster = new THREE.Raycaster();

    // Weapon ammo/cooldown state
    this.state = {
      nuke: { ammo: WEAPON_CONFIGS.nuke.maxAmmo, recharge: 0 },
      laser: { energy: WEAPON_CONFIGS.laser.maxEnergy },
      missiles: { ammo: WEAPON_CONFIGS.missiles.maxAmmo, recharge: 0 },
      gravity: { cooldown: 0 },
    };

    // Active projectiles & VFX
    this.nukes = [];
    this.missiles = [];
    this.gravityWells = [];
    this.impacts = [];
    this.smokeParticles = [];

    this._createLaserMesh();
  }

  _createLaserMesh() {
    // Cylinder oriented along Z for simple lookAt beam alignment
    const geo = new THREE.CylinderGeometry(0.16, 0.24, 1, 12, 1, true);
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0, 0.5);

    this.laserMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laserMesh = new THREE.Mesh(geo, this.laserMat);
    this.laserMesh.visible = false;
    this.scene.add(this.laserMesh);

    const coreGeo = new THREE.CylinderGeometry(0.06, 0.08, 1, 8, 1, true);
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, 0.5);
    this.laserCore = new THREE.Mesh(
      coreGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      })
    );
    this.laserMesh.add(this.laserCore);

    // Hit point spark halo
    this.laserHitGlow = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      })
    );
    this.laserHitGlow.visible = false;
    this.scene.add(this.laserHitGlow);
  }

  selectWeapon(weaponId) {
    if (WEAPON_CONFIGS[weaponId]) {
      this.selectedWeapon = weaponId;
      if (weaponId !== 'laser') {
        this.stopLaser();
      }
    }
  }

  setPointerNDC(x, y) {
    this.pointerNDC.set(x, y);
  }

  _getTargetEntity(targetId) {
    if (targetId === 'sun') return this.sunSystem;
    return this.planetSystem.getPlanet(targetId);
  }

  _getDamageMultiplier(targetId) {
    if (targetId === 'sun') {
      return this.solarBreakerEquipped ? 2.1 : 0;
    }
    return this.solarBreakerEquipped ? 1.5 : 1.0;
  }

  _getMuzzleOrigin() {
    // Offset slightly below/right of the camera for dramatic over-the-shoulder firing origin
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    return this.camera.position
      .clone()
      .addScaledVector(forward, 3.2)
      .addScaledVector(right, 1.4)
      .addScaledVector(up, -1.1);
  }

  fireSelected(targetId, clickPointWorld = null) {
    const target = this._getTargetEntity(targetId);
    if (!target || target.destroyed) {
      return { fired: false, reason: 'Select an active planet target first.' };
    }

    if (targetId === 'sun' && !this.solarBreakerEquipped) {
      this.audio?.playChime(false);
      return {
        fired: false,
        reason: 'SUN SHIELDED — Collect all 8 CTF fragments & equip Solar Breaker!',
      };
    }

    switch (this.selectedWeapon) {
      case 'nuke':
        return this._fireNuke(target);
      case 'missiles':
        return this._fireMissiles(target);
      case 'gravity':
        return this._deployGravityWell(target, clickPointWorld);
      case 'laser':
        this.isFiringLaser = true;
        return { fired: true };
      default:
        return { fired: false };
    }
  }

  stopLaser() {
    this.isFiringLaser = false;
    this.laserMesh.visible = false;
    this.laserHitGlow.visible = false;
    this.audio?.setLaserActive(false);
  }

  _fireNuke(target) {
    if (this.state.nuke.ammo <= 0) {
      return { fired: false, reason: 'Nuke recharging...' };
    }
    this.state.nuke.ammo -= 1;
    if (this.state.nuke.recharge <= 0) {
      this.state.nuke.recharge = WEAPON_CONFIGS.nuke.cooldown;
    }

    const origin = this._getMuzzleOrigin();
    const geo = new THREE.SphereGeometry(0.48, 16, 12);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffae00 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 12, 10),
      new THREE.MeshBasicMaterial({
        color: 0xff4500,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
      })
    );
    mesh.add(halo);
    this.scene.add(mesh);

    this.nukes.push({
      mesh,
      targetId: target.id,
      speed: WEAPON_CONFIGS.nuke.speed,
      age: 0,
    });
    this.audio?.playNukeLaunch();
    return { fired: true };
  }

  _fireMissiles(target) {
    if (this.state.missiles.ammo <= 0) {
      return { fired: false, reason: 'Missile salvo recharging...' };
    }
    this.state.missiles.ammo -= 1;
    if (this.state.missiles.recharge <= 0) {
      this.state.missiles.recharge = WEAPON_CONFIGS.missiles.cooldown;
    }

    const origin = this._getMuzzleOrigin();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);

    const count = WEAPON_CONFIGS.missiles.salvoCount;
    for (let i = 0; i < count; i++) {
      const geo = new THREE.ConeGeometry(0.18, 0.72, 8);
      geo.rotateX(Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const mesh = new THREE.Mesh(geo, mat);

      const spreadAngle = (i / count) * Math.PI * 2;
      const spawnPos = origin
        .clone()
        .addScaledVector(right, Math.cos(spreadAngle) * 1.4)
        .addScaledVector(up, Math.sin(spreadAngle) * 1.1);
      mesh.position.copy(spawnPos);
      this.scene.add(mesh);

      const initVel = forward
        .clone()
        .multiplyScalar(28)
        .addScaledVector(right, Math.cos(spreadAngle) * 18)
        .addScaledVector(up, Math.sin(spreadAngle) * 18);

      this.missiles.push({
        mesh,
        vel: initVel,
        targetId: target.id,
        speed: WEAPON_CONFIGS.missiles.speed,
        age: 0,
        smokeTimer: 0,
      });
    }
    this.audio?.playMissileSalvo();
    return { fired: true };
  }

  _deployGravityWell(target, clickPointWorld) {
    if (this.state.gravity.cooldown > 0) {
      return { fired: false, reason: 'Gravity Influence Device cooling down...' };
    }
    this.state.gravity.cooldown = WEAPON_CONFIGS.gravity.cooldown;

    const targetPos = new THREE.Vector3();
    target.getWorldPosition(targetPos);

    let wellPos;
    if (clickPointWorld && clickPointWorld.distanceTo(targetPos) < 65) {
      wellPos = clickPointWorld.clone();
    } else {
      // Place slightly offset between asteroid belt / space and target planet
      const dirToBelt = targetPos.clone().normalize();
      wellPos = targetPos.clone().addScaledVector(dirToBelt, target.radius * 2.8 + 4.5);
    }

    const group = new THREE.Group();
    group.position.copy(wellPos);

    // Singularity core + glowing accretion rings
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(1.15, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x1e0536 })
    );
    group.add(core);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring1 = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.5, 48), ringMat);
    const ring2 = new THREE.Mesh(new THREE.RingGeometry(2.9, 3.3, 48), ringMat.clone());
    ring2.rotation.x = Math.PI / 2.4;
    const outerField = new THREE.Mesh(
      new THREE.SphereGeometry(4.5, 24, 16),
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        wireframe: true,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
      })
    );

    group.add(ring1, ring2, outerField);
    this.scene.add(group);

    // Pull 3 nearby rogue meteors immediately toward the gravity well so player gets reliable action!
    for (let k = 0; k < 3; k++) {
      this.asteroidBelt.spawnRogueMeteor(wellPos);
    }

    this.gravityWells.push({
      group,
      ring1,
      ring2,
      outerField,
      targetId: target.id,
      age: 0,
      duration: WEAPON_CONFIGS.gravity.duration,
      offsetFromTarget: wellPos.clone().sub(targetPos),
    });

    this.audio?.playGravityDeploy();
    return {
      fired: true,
      toast: 'Gravity Well deployed — capturing nearby meteors for kinetic strike!',
    };
  }

  _spawnImpactVFX(pos, colorHex, scale = 1, debrisCount = 12) {
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(1.2 * scale, 20, 14),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    flash.position.copy(pos);
    this.scene.add(flash);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.6 * scale, 1.05 * scale, 32),
      new THREE.MeshBasicMaterial({
        color: 0xfff3b0,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.position.copy(pos);
    ring.lookAt(this.camera.position);
    this.scene.add(ring);

    const debris = [];
    const dGeo = new THREE.BoxGeometry(0.22 * scale, 0.22 * scale, 0.22 * scale);
    for (let i = 0; i < debrisCount; i++) {
      const m = new THREE.Mesh(
        dGeo,
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? colorHex : 0xfde047,
          transparent: true,
          opacity: 1,
        })
      );
      m.position.copy(pos);
      this.scene.add(m);
      debris.push({
        mesh: m,
        vel: new THREE.Vector3(
          Math.random() - 0.5,
          Math.random() - 0.5,
          Math.random() - 0.5
        )
          .normalize()
          .multiplyScalar((8 + Math.random() * 14) * scale),
      });
    }

    this.impacts.push({
      flash,
      ring,
      debris,
      age: 0,
      duration: 0.65 + 0.2 * scale,
      scale,
    });
  }

  _spawnSmoke(pos) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 8, 6),
      new THREE.MeshBasicMaterial({
        color: 0x94a3b8,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      })
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.smokeParticles.push({ mesh, age: 0, duration: 0.55 });
  }

  _applyEntityDamage(targetId, rawDamage, hitPos, label = '') {
    const mult = this._getDamageMultiplier(targetId);
    if (mult <= 0) return false;
    const dmg = rawDamage * mult;

    let destroyedNow = false;
    if (targetId === 'sun') {
      destroyedNow = this.sunSystem.applyDamage(dmg);
    } else {
      destroyedNow = this.planetSystem.applyDamage(targetId, dmg);
    }
    this.onDamageFeedback?.(targetId, dmg, destroyedNow, hitPos, label);
    return destroyedNow;
  }

  update(dt, lockedTargetId, useDirectAim = true) {
    // 1. Recharge weapons
    const nukeCfg = WEAPON_CONFIGS.nuke;
    if (this.state.nuke.ammo < nukeCfg.maxAmmo) {
      this.state.nuke.recharge -= dt;
      if (this.state.nuke.recharge <= 0) {
        this.state.nuke.ammo += 1;
        this.state.nuke.recharge = this.state.nuke.ammo < nukeCfg.maxAmmo ? nukeCfg.cooldown : 0;
      }
    }

    const misCfg = WEAPON_CONFIGS.missiles;
    if (this.state.missiles.ammo < misCfg.maxAmmo) {
      this.state.missiles.recharge -= dt;
      if (this.state.missiles.recharge <= 0) {
        this.state.missiles.ammo += 1;
        this.state.missiles.recharge =
          this.state.missiles.ammo < misCfg.maxAmmo ? misCfg.cooldown : 0;
      }
    }

    if (this.state.gravity.cooldown > 0) {
      this.state.gravity.cooldown = Math.max(0, this.state.gravity.cooldown - dt);
    }

    // 2. Laser continuous beam (requires sustained aim!)
    this._updateLaser(dt, lockedTargetId, useDirectAim);

    // 3. Nukes
    const targetPos = new THREE.Vector3();
    for (let i = this.nukes.length - 1; i >= 0; i--) {
      const n = this.nukes[i];
      n.age += dt;
      const target = this._getTargetEntity(n.targetId);
      if (!target || target.destroyed || n.age > 8) {
        this.scene.remove(n.mesh);
        this.nukes.splice(i, 1);
        continue;
      }
      target.getWorldPosition(targetPos);
      const dir = targetPos.clone().sub(n.mesh.position);
      const dist = dir.length();
      if (dist <= target.radius + 1.1) {
        const hitPos = targetPos.clone().addScaledVector(dir.normalize().negate(), target.radius);
        this._spawnImpactVFX(hitPos, 0xff7b00, 2.2, 22);
        this.sceneManager.addScreenShake(0.95);
        this.audio?.playExplosion(1.3);
        this._applyEntityDamage(n.targetId, WEAPON_CONFIGS.nuke.damage, hitPos, 'NUKE');
        this.scene.remove(n.mesh);
        this.nukes.splice(i, 1);
      } else {
        n.mesh.position.addScaledVector(dir.normalize(), n.speed * dt);
      }
    }

    // 4. Homing Missiles + Smoke Trails
    for (let i = this.missiles.length - 1; i >= 0; i--) {
      const m = this.missiles[i];
      m.age += dt;
      m.smokeTimer += dt;
      const target = this._getTargetEntity(m.targetId);
      if (!target || target.destroyed || m.age > 9) {
        this.scene.remove(m.mesh);
        this.missiles.splice(i, 1);
        continue;
      }
      target.getWorldPosition(targetPos);
      const toTarget = targetPos.clone().sub(m.mesh.position);
      const dist = toTarget.length();
      if (dist <= target.radius + 0.85) {
        const hitPos = targetPos
          .clone()
          .addScaledVector(toTarget.normalize().negate(), target.radius);
        this._spawnImpactVFX(hitPos, 0x38bdf8, 0.9, 6);
        this.sceneManager.addScreenShake(0.2);
        this.audio?.playExplosion(0.45);
        this._applyEntityDamage(
          m.targetId,
          WEAPON_CONFIGS.missiles.damagePerMissile,
          hitPos,
          'MISSILE'
        );
        this.scene.remove(m.mesh);
        this.missiles.splice(i, 1);
        continue;
      }

      const desiredVel = toTarget.normalize().multiplyScalar(m.speed);
      m.vel.lerp(desiredVel, Math.min(1, dt * 4.5));
      m.mesh.position.addScaledVector(m.vel, dt);
      m.mesh.lookAt(m.mesh.position.clone().add(m.vel));

      if (m.smokeTimer >= 0.032) {
        m.smokeTimer = 0;
        this._spawnSmoke(m.mesh.position);
      }
    }

    // 5. Gravity Influence Devices + Asteroid/Meteor Redirection!
    this._updateGravityWells(dt);

    // 6. Smoke & Impact VFX cleanup
    for (let i = this.smokeParticles.length - 1; i >= 0; i--) {
      const s = this.smokeParticles[i];
      s.age += dt;
      const t = s.age / s.duration;
      if (t >= 1) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.smokeParticles.splice(i, 1);
      } else {
        s.mesh.scale.setScalar(1 + t * 2.2);
        s.mesh.material.opacity = (1 - t) * 0.45;
      }
    }

    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const fx = this.impacts[i];
      fx.age += dt;
      const t = fx.age / fx.duration;
      if (t >= 1) {
        this.scene.remove(fx.flash, fx.ring);
        fx.flash.geometry.dispose();
        fx.flash.material.dispose();
        fx.ring.geometry.dispose();
        fx.ring.material.dispose();
        for (const d of fx.debris) {
          this.scene.remove(d.mesh);
          d.mesh.material.dispose();
        }
        this.impacts.splice(i, 1);
      } else {
        fx.flash.scale.setScalar(1 + t * 2.4);
        fx.flash.material.opacity = Math.max(0, 1 - t * 1.4);
        fx.ring.scale.setScalar(1 + t * 4.8);
        fx.ring.material.opacity = Math.max(0, 1 - t);
        for (const d of fx.debris) {
          d.mesh.position.addScaledVector(d.vel, dt);
          d.mesh.material.opacity = 1 - t;
        }
      }
    }
  }

  _updateLaser(dt, lockedTargetId, useDirectAim) {
    const laserCfg = WEAPON_CONFIGS.laser;
    if (!this.isFiringLaser || this.selectedWeapon !== 'laser') {
      this.state.laser.energy = Math.min(
        laserCfg.maxEnergy,
        this.state.laser.energy + laserCfg.rechargePerSec * dt
      );
      this.laserMesh.visible = false;
      this.laserHitGlow.visible = false;
      this.audio?.setLaserActive(false);
      return;
    }

    if (this.state.laser.energy <= 1) {
      this.stopLaser();
      return;
    }

    const target = this._getTargetEntity(lockedTargetId);
    if (!target || target.destroyed || (lockedTargetId === 'sun' && !this.solarBreakerEquipped)) {
      this.stopLaser();
      return;
    }

    this.state.laser.energy = Math.max(0, this.state.laser.energy - laserCfg.drainPerSec * dt);

    // Raycast from pointer (sustained aim) or screen center if using Fire button
    const aimCoords = useDirectAim ? this.pointerNDC : new THREE.Vector2(0, 0);
    this.raycaster.setFromCamera(aimCoords, this.camera);
    const targetMesh = target.id === 'sun' ? target.mesh : target.surfaceMesh;
    const hits = this.raycaster.intersectObject(targetMesh, false);

    const origin = this._getMuzzleOrigin();
    this.laserMesh.visible = true;
    this.laserMesh.position.copy(origin);
    this.laserMat.color.setHex(this.solarBreakerEquipped ? 0xfbbf24 : 0x38bdf8);

    if (hits.length > 0) {
      const hitPt = hits[0].point;
      const dist = origin.distanceTo(hitPt);
      this.laserMesh.lookAt(hitPt);
      this.laserMesh.scale.set(1, 1, dist);
      this.laserHitGlow.visible = true;
      this.laserHitGlow.position.copy(hitPt);
      this.laserHitGlow.scale.setScalar(0.8 + Math.random() * 0.45);
      this.audio?.setLaserActive(true, 1.0);

      this._applyEntityDamage(lockedTargetId, laserCfg.dps * dt, hitPt, 'LASER');
    } else {
      // Beam fires into empty space — player must keep cursor aimed on the planet!
      const missPt = this.raycaster.ray.origin
        .clone()
        .addScaledVector(this.raycaster.ray.direction, 260);
      this.laserMesh.lookAt(missPt);
      this.laserMesh.scale.set(0.65, 0.65, 240);
      this.laserHitGlow.visible = false;
      this.audio?.setLaserActive(true, 0.35);
    }
  }

  _updateGravityWells(dt) {
    const gCfg = WEAPON_CONFIGS.gravity;
    const targetPos = new THREE.Vector3();

    for (let i = this.gravityWells.length - 1; i >= 0; i--) {
      const w = this.gravityWells[i];
      w.age += dt;
      const target = this._getTargetEntity(w.targetId);

      if (!target || target.destroyed || w.age >= w.duration) {
        this.scene.remove(w.group);
        this.gravityWells.splice(i, 1);
        continue;
      }

      // Keep well anchored in the target's local orbital neighborhood
      target.getWorldPosition(targetPos);
      w.group.position.copy(targetPos).add(w.offsetFromTarget);
      w.ring1.rotation.z += dt * 2.8;
      w.ring2.rotation.y += dt * 3.4;
      w.outerField.rotation.y -= dt * 1.1;

      const fade = Math.min(1, (w.duration - w.age) * 1.5);
      w.ring1.material.opacity = 0.85 * fade;
      w.ring2.material.opacity = 0.75 * fade;

      // Pull nearby rogue meteors into the well, then slingshot them straight at the target planet!
      const meteors = this.asteroidBelt.rogueMeteors;
      for (let mIdx = meteors.length - 1; mIdx >= 0; mIdx--) {
        const m = meteors[mIdx];
        const distToWell = m.mesh.position.distanceTo(w.group.position);

        if (distToWell < gCfg.pullRadius) {
          m.capturedByWell = true;
          m.redirectTargetId = w.targetId;
        }

        if (m.capturedByWell && m.redirectTargetId === w.targetId) {
          // Stage 1: whip around/through gravity well; Stage 2: slam into planet!
          const aimDest = distToWell > 6.5 ? w.group.position : targetPos;
          const pullDir = aimDest.clone().sub(m.mesh.position).normalize();
          m.vel.addScaledVector(pullDir, gCfg.pullStrength * dt);
          if (m.vel.length() > 95) m.vel.setLength(95);
        }

        // Check kinetic meteor impact on the target planet
        const distToPlanet = m.mesh.position.distanceTo(targetPos);
        if (distToPlanet <= target.radius + 1.15) {
          const hitNormal = m.mesh.position.clone().sub(targetPos).normalize();
          const impactPt = targetPos.clone().addScaledVector(hitNormal, target.radius);
          this._spawnImpactVFX(impactPt, 0xd946ef, 2.5, 24);
          this.sceneManager.addScreenShake(1.1);
          this.audio?.playExplosion(1.45);
          this._applyEntityDamage(w.targetId, gCfg.meteorDamage, impactPt, 'METEOR IMPACT');
          this.asteroidBelt.removeMeteor(mIdx);
        }
      }
    }
  }

  getSnapshot() {
    return {
      selectedWeapon: this.selectedWeapon,
      solarBreakerEquipped: this.solarBreakerEquipped,
      nukeAmmo: this.state.nuke.ammo,
      nukeMax: WEAPON_CONFIGS.nuke.maxAmmo,
      nukeProgress:
        this.state.nuke.ammo >= WEAPON_CONFIGS.nuke.maxAmmo
          ? 1
          : 1 - this.state.nuke.recharge / WEAPON_CONFIGS.nuke.cooldown,
      laserEnergy: this.state.laser.energy,
      laserMax: WEAPON_CONFIGS.laser.maxEnergy,
      missilesAmmo: this.state.missiles.ammo,
      missilesMax: WEAPON_CONFIGS.missiles.maxAmmo,
      missilesProgress:
        this.state.missiles.ammo >= WEAPON_CONFIGS.missiles.maxAmmo
          ? 1
          : 1 - this.state.missiles.recharge / WEAPON_CONFIGS.missiles.cooldown,
      gravityCooldown: this.state.gravity.cooldown,
      gravityProgress:
        this.state.gravity.cooldown <= 0
          ? 1
          : 1 - this.state.gravity.cooldown / WEAPON_CONFIGS.gravity.cooldown,
    };
  }
}
