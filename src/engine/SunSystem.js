import * as THREE from 'three';
import { SUN_CONFIG } from '../config/solarData.js';

export class SunSystem {
  constructor(sceneManager) {
    this.sceneManager = sceneManager;
    this.id = SUN_CONFIG.id;
    this.name = SUN_CONFIG.name;
    this.radius = SUN_CONFIG.radius;
    this.maxHp = SUN_CONFIG.maxHp;
    this.hp = SUN_CONFIG.maxHp;
    this.destroyed = false;
    this.vulnerable = false; // Unlocked once Solar Breaker is equipped
    this.timeSinceDamage = 99;

    this.group = new THREE.Group();
    this.sceneManager.scene.add(this.group);

    this.uniforms = {
      uTime: { value: 0 },
      uTexture: { value: sceneManager.loadTexture(SUN_CONFIG.texture, true) },
      uDamageRatio: { value: 0 },
    };

    this._buildSun();
    this._buildLight();
    this._buildShieldShell();
    this.supernovaEffects = [];
  }

  _buildSun() {
    const geo = new THREE.SphereGeometry(this.radius, 64, 48);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform sampler2D uTexture;
        uniform float uDamageRatio;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec2 uvA = vUv + vec2(uTime * 0.012, sin(uTime * 0.15 + vUv.y * 6.0) * 0.008);
          vec2 uvB = vUv - vec2(uTime * 0.008, uTime * 0.005);
          vec3 texA = texture2D(uTexture, uvA).rgb;
          vec3 texB = texture2D(uTexture, uvB).rgb;
          float turb = noise(vUv * 18.0 + vec2(uTime * 0.35, -uTime * 0.25));

          vec3 plasma = mix(texA, texB, 0.45) * (0.95 + 0.38 * turb);
          float rim = 1.0 - max(dot(vNormal, vViewDir), 0.0);
          vec3 coronaRim = vec3(1.0, 0.48, 0.1) * pow(rim, 2.1) * 1.45;

          // Instability tint as Sun takes Solar Breaker damage
          vec3 unstable = mix(plasma, vec3(0.7, 0.92, 1.0), uDamageRatio * 0.45 * turb);
          vec3 finalCol = (unstable * 1.42) + coronaRim;
          gl_FragColor = vec4(finalCol, 1.0);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.userData = { targetId: 'sun', kind: 'sun' };
    this.group.add(this.mesh);

    // Outer Corona Fresnel Halo
    const coronaGeo = new THREE.SphereGeometry(this.radius * 1.24, 48, 32);
    const coronaMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: this.uniforms.uTime,
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float intensity = pow(0.68 - dot(vNormal, vViewDir), 3.2);
          float pulse = 0.92 + 0.08 * sin(uTime * 2.1);
          gl_FragColor = vec4(1.0, 0.56, 0.14, 1.0) * intensity * 1.25 * pulse;
        }
      `,
    });
    this.coronaMesh = new THREE.Mesh(coronaGeo, coronaMat);
    this.group.add(this.coronaMesh);
  }

  _buildLight() {
    // Decay 0 keeps illumination crisp out to Neptune while still creating realistic day/night terminators
    this.pointLight = new THREE.PointLight(0xfff1d6, 3.2, 0, 0);
    this.pointLight.position.set(0, 0, 0);
    this.group.add(this.pointLight);
  }

  _buildShieldShell() {
    const shieldGeo = new THREE.SphereGeometry(this.radius * 1.14, 36, 24);
    this.shieldMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.08,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.shieldMesh = new THREE.Mesh(shieldGeo, this.shieldMat);
    this.group.add(this.shieldMesh);
  }

  setVulnerable(enabled) {
    this.vulnerable = enabled;
    if (this.shieldMesh) {
      this.shieldMesh.visible = !enabled;
    }
  }

  getWorldPosition(target) {
    return target.set(0, 0, 0);
  }

  applyDamage(amount) {
    if (this.destroyed || !this.vulnerable) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.timeSinceDamage = 0;
    this.uniforms.uDamageRatio.value = 1 - this.hp / this.maxHp;
    if (this.hp <= 0 && !this.destroyed) {
      this.triggerSupernova();
      return true;
    }
    return false;
  }

  triggerSupernova() {
    this.destroyed = true;
    this.mesh.visible = false;
    this.coronaMesh.visible = false;
    this.shieldMesh.visible = false;
    this.pointLight.intensity = 14;

    // Expanding shockwave rings
    for (let i = 0; i < 3; i++) {
      const ringGeo = new THREE.RingGeometry(this.radius * 0.6, this.radius * 1.2, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xffffff : i === 1 ? 0xfef08a : 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      this.group.add(ring);
      this.supernovaEffects.push({ mesh: ring, age: 0, speed: 60 + i * 32, kind: 'ring' });
    }

    // Blinding plasma core sphere
    const coreGeo = new THREE.SphereGeometry(this.radius, 32, 24);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    this.group.add(core);
    this.supernovaEffects.push({ mesh: core, age: 0, speed: 42, kind: 'core' });
  }

  update(dt, elapsed) {
    this.uniforms.uTime.value = elapsed;
    if (!this.destroyed) {
      this.mesh.rotation.y += dt * 0.035;
      if (this.shieldMesh.visible) {
        this.shieldMesh.rotation.y -= dt * 0.08;
        this.shieldMesh.rotation.x += dt * 0.04;
      }
      if (this.vulnerable) {
        this.timeSinceDamage += dt;
        if (this.timeSinceDamage > SUN_CONFIG.regenDelay && this.hp < this.maxHp) {
          this.hp = Math.min(this.maxHp, this.hp + SUN_CONFIG.regenPerSec * dt);
          this.uniforms.uDamageRatio.value = 1 - this.hp / this.maxHp;
        }
      }
    }

    for (let i = this.supernovaEffects.length - 1; i >= 0; i--) {
      const fx = this.supernovaEffects[i];
      fx.age += dt;
      const scale = 1 + fx.age * (fx.speed / this.radius);
      fx.mesh.scale.setScalar(scale);
      fx.mesh.material.opacity = Math.max(0, 1 - fx.age / 2.6);
    }
  }
}
