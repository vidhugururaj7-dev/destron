import * as THREE from 'three';
import { ASTEROID_BELT_CONFIG } from '../config/solarData.js';

export class AsteroidBelt {
  constructor(sceneManager) {
    this.scene = sceneManager.scene;
    this.beltCount = ASTEROID_BELT_CONFIG.count;
    this.innerR = ASTEROID_BELT_CONFIG.innerRadius;
    this.outerR = ASTEROID_BELT_CONFIG.outerRadius;

    this.asteroids = [];
    this.rogueMeteors = [];
    this.spawnTimer = 0;
    this._dummy = new THREE.Object3D();

    this._buildInstancedBelt();
  }

  _buildInstancedBelt() {
    const geo = new THREE.DodecahedronGeometry(0.45, 0);
    // Perturb vertices slightly so asteroids look jagged and natural
    const posAttr = geo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const scale = 0.78 + ((i * 37) % 10) * 0.045;
      posAttr.setXYZ(
        i,
        posAttr.getX(i) * scale,
        posAttr.getY(i) * (0.72 + ((i * 19) % 7) * 0.06),
        posAttr.getZ(i) * scale
      );
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: 0x8b857e,
      roughness: 0.92,
      metalness: 0.08,
    });

    this.instancedMesh = new THREE.InstancedMesh(geo, mat, this.beltCount);
    this.instancedMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < this.beltCount; i++) {
      const r = this.innerR + Math.random() * (this.outerR - this.innerR);
      const angle = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * 5.2;
      const speed = (0.045 + Math.random() * 0.025) * (this.innerR / r);
      const scale = 0.45 + Math.random() * 1.45;
      const rot = new THREE.Euler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      );
      this.asteroids.push({ r, angle, y, speed, scale, rot });
    }

    this._syncBeltMatrices(0);
    this.scene.add(this.instancedMesh);
  }

  _syncBeltMatrices(dt) {
    const d = this._dummy;
    for (let i = 0; i < this.beltCount; i++) {
      const a = this.asteroids[i];
      a.angle += a.speed * dt;
      a.rot.x += dt * 0.35;
      a.rot.y += dt * 0.42;
      d.position.set(Math.cos(a.angle) * a.r, a.y, Math.sin(a.angle) * a.r);
      d.rotation.copy(a.rot);
      d.scale.setScalar(a.scale);
      d.updateMatrix();
      this.instancedMesh.setMatrixAt(i, d.matrix);
    }
    this.instancedMesh.instanceMatrix.needsUpdate = true;
  }

  spawnRogueMeteor(biasedTargetPos = null) {
    if (this.rogueMeteors.length >= ASTEROID_BELT_CONFIG.maxRogueMeteors) return;

    // Spawn from random point in the asteroid belt
    const beltAngle = Math.random() * Math.PI * 2;
    const beltR = this.innerR + Math.random() * (this.outerR - this.innerR);
    const startPos = new THREE.Vector3(
      Math.cos(beltAngle) * beltR,
      (Math.random() - 0.5) * 14,
      Math.sin(beltAngle) * beltR
    );

    // Fly across the inner or outer solar system
    const dir = new THREE.Vector3();
    if (biasedTargetPos && Math.random() < 0.6) {
      // Fly near (not directly hitting) the active sector so Gravity Well can bend it in
      const offset = new THREE.Vector3(
        (Math.random() - 0.5) * 38,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 38
      );
      dir.copy(biasedTargetPos).add(offset).sub(startPos).normalize();
    } else {
      const aimAngle = beltAngle + Math.PI * (0.45 + Math.random() * 1.1);
      const aimR = 22 + Math.random() * 210;
      const aimPos = new THREE.Vector3(
        Math.cos(aimAngle) * aimR,
        (Math.random() - 0.5) * 18,
        Math.sin(aimAngle) * aimR
      );
      dir.copy(aimPos).sub(startPos).normalize();
    }

    const speed = 28 + Math.random() * 22;
    const geo = new THREE.DodecahedronGeometry(0.75 + Math.random() * 0.55, 0);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xa89f91,
      emissive: 0xff5a1f,
      emissiveIntensity: 0.35,
      roughness: 0.85,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(startPos);
    this.scene.add(mesh);

    // Glowing ion/dust coma
    const glowGeo = new THREE.SphereGeometry(1.15, 10, 8);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xff8c42,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glow = new THREE.Mesh(glowGeo, glowMat);
    mesh.add(glow);

    this.rogueMeteors.push({
      mesh,
      vel: dir.multiplyScalar(speed),
      age: 0,
      maxAge: 20,
      capturedByWell: false,
      redirectTargetId: null,
    });
  }

  update(dt, activeTargetPos = null, speedMultiplier = 1) {
    this._syncBeltMatrices(dt * speedMultiplier);

    this.spawnTimer += dt;
    if (this.spawnTimer >= ASTEROID_BELT_CONFIG.spawnInterval) {
      this.spawnTimer = 0;
      this.spawnRogueMeteor(activeTargetPos);
    }

    for (let i = this.rogueMeteors.length - 1; i >= 0; i--) {
      const m = this.rogueMeteors[i];
      m.age += dt;
      m.mesh.position.addScaledVector(m.vel, dt);
      m.mesh.rotation.x += dt * 2.2;
      m.mesh.rotation.y += dt * 1.7;

      if (m.age >= m.maxAge || m.mesh.position.length() > 380) {
        this.removeMeteor(i);
      }
    }
  }

  removeMeteor(index) {
    const m = this.rogueMeteors[index];
    if (!m) return;
    this.scene.remove(m.mesh);
    m.mesh.geometry.dispose();
    m.mesh.material.dispose();
    this.rogueMeteors.splice(index, 1);
  }
}
