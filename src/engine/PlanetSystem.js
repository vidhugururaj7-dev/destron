import * as THREE from 'three';
import { PLANET_CONFIGS } from '../config/solarData.js';

const BASE_EARTH_YEAR_SECONDS = 54; // 1 Earth orbit = 54s at 1x speed

function createAtmosphereMesh(radius, hexColor, strength) {
  const geo = new THREE.SphereGeometry(radius * 1.075, 48, 32);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uStrength: { value: strength },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mvPos = viewMatrix * worldPos;
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        float rim = pow(0.66 - dot(vNormal, vViewDir), 3.0);
        vec3 sunDir = normalize(-vWorldPos);
        float dayFactor = smoothstep(-0.35, 0.55, dot(vWorldNormal, sunDir));
        float alpha = clamp(rim * uStrength * (0.28 + 0.72 * dayFactor), 0.0, 1.0);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

/**
 * Remaps RingGeometry UVs to radial [0..1] across inner..outer radius
 * so Solar System Scope's 2k_saturn_ring_alpha.png renders concentric ring bands.
 */
function createRadialRingGeometry(innerR, outerR, segments = 128) {
  const geo = new THREE.RingGeometry(innerR, outerR, segments, 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const v3 = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v3.fromBufferAttribute(pos, i);
    const r = v3.length();
    const u = (r - innerR) / (outerR - innerR);
    uv.setXY(i, u, 0.5);
  }
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export class PlanetSystem {
  constructor(sceneManager) {
    this.sceneManager = sceneManager;
    this.planets = [];
    this.planetMap = new Map();
    this.orbitSpeedMultiplier = 1;
    this.explosions = [];
    this.debrisFields = [];

    this._buildPlanets();
  }

  _buildPlanets() {
    for (const cfg of PLANET_CONFIGS) {
      const orbitGroup = new THREE.Group();
      this.sceneManager.scene.add(orbitGroup);

      // Visible orbital path
      const orbitPoints = [];
      const segs = 180;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        orbitPoints.push(
          new THREE.Vector3(Math.cos(a) * cfg.orbitRadius, 0, Math.sin(a) * cfg.orbitRadius)
        );
      }
      const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPoints);
      const orbitMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(cfg.color),
        transparent: true,
        opacity: 0.24,
      });
      const orbitLine = new THREE.LineLoop(orbitGeo, orbitMat);
      this.sceneManager.scene.add(orbitLine);

      // Planet orbital anchor
      const anchor = new THREE.Group();
      orbitGroup.add(anchor);

      // Axial tilt container
      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.z = THREE.MathUtils.degToRad(cfg.axialTiltDeg);
      anchor.add(tiltGroup);

      const spinGroup = new THREE.Group();
      tiltGroup.add(spinGroup);

      let surfaceMesh;
      let cloudMesh = null;
      let ringMesh = null;
      const shaderUniforms = [];

      if (cfg.id === 'earth') {
        surfaceMesh = this._createEarthSurface(cfg, shaderUniforms);
        spinGroup.add(surfaceMesh);

        const cloudTex = this.sceneManager.loadTexture(cfg.cloudsTexture, true);
        const cloudGeo = new THREE.SphereGeometry(cfg.radius * 1.016, 48, 36);
        const cloudMat = new THREE.MeshPhongMaterial({
          map: cloudTex,
          alphaMap: cloudTex,
          transparent: true,
          opacity: 0.86,
          depthWrite: false,
        });
        cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
        tiltGroup.add(cloudMesh);
      } else if (cfg.id === 'venus') {
        const surfTex = this.sceneManager.loadTexture(cfg.texture, true);
        const surfMat = new THREE.MeshStandardMaterial({
          map: surfTex,
          roughness: 0.88,
          metalness: 0.04,
        });
        surfaceMesh = new THREE.Mesh(new THREE.SphereGeometry(cfg.radius, 48, 36), surfMat);
        spinGroup.add(surfaceMesh);

        const atmoTex = this.sceneManager.loadTexture(cfg.cloudTexture, true);
        const cloudGeo = new THREE.SphereGeometry(cfg.radius * 1.022, 48, 36);
        const cloudMat = new THREE.MeshStandardMaterial({
          map: atmoTex,
          transparent: true,
          opacity: 0.84,
          roughness: 0.72,
          depthWrite: false,
        });
        cloudMesh = new THREE.Mesh(cloudGeo, cloudMat);
        tiltGroup.add(cloudMesh);
      } else if (cfg.id === 'saturn') {
        const ringTex = this.sceneManager.loadTexture(cfg.ringTexture, true);
        surfaceMesh = this._createSaturnSurface(cfg, ringTex, tiltGroup, shaderUniforms);
        spinGroup.add(surfaceMesh);

        ringMesh = this._createSaturnRing(cfg, ringTex, tiltGroup, shaderUniforms);
        tiltGroup.add(ringMesh);
      } else {
        const surfTex = this.sceneManager.loadTexture(cfg.texture, true);
        const surfMat = new THREE.MeshStandardMaterial({
          map: surfTex,
          roughness: cfg.id === 'mercury' || cfg.id === 'mars' ? 0.9 : 0.74,
          metalness: 0.04,
        });
        surfaceMesh = new THREE.Mesh(new THREE.SphereGeometry(cfg.radius, 48, 36), surfMat);
        spinGroup.add(surfaceMesh);
      }

      surfaceMesh.userData = { targetId: cfg.id, kind: 'planet' };

      // Atmospheric Fresnel rim glow
      let atmosphereMesh = null;
      if (cfg.atmosphereColor) {
        atmosphereMesh = createAtmosphereMesh(
          cfg.radius,
          cfg.atmosphereColor,
          cfg.atmosphereStrength
        );
        tiltGroup.add(atmosphereMesh);
      }

      // Clickable beacon sphere (kept visible/pickable even after destruction for re-opening CTF/focus)
      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(Math.max(cfg.radius * 1.45, 2.8), 16, 12),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.userData = { targetId: cfg.id, kind: 'planet' };
      anchor.add(hitMesh);

      const planetObj = {
        ...cfg,
        hp: cfg.maxHp,
        destroyed: false,
        flagSolved: false,
        timeSinceDamage: 99,
        orbitAngle: cfg.initialAngle,
        angularSpeed: (Math.PI * 2) / (cfg.orbitalPeriodYears * BASE_EARTH_YEAR_SECONDS),
        orbitLine,
        orbitMat,
        anchor,
        tiltGroup,
        spinGroup,
        surfaceMesh,
        cloudMesh,
        ringMesh,
        atmosphereMesh,
        hitMesh,
        shaderUniforms,
        getWorldPosition: (out) => anchor.getWorldPosition(out),
      };

      this._positionPlanet(planetObj);
      this.planets.push(planetObj);
      this.planetMap.set(cfg.id, planetObj);
    }
  }

  _createEarthSurface(cfg, shaderUniforms) {
    const dayTex = this.sceneManager.loadTexture(cfg.texture, true);
    const nightTex = this.sceneManager.loadTexture(cfg.nightTexture, true);
    const normalTex = this.sceneManager.loadTexture(cfg.normalTexture, false);
    const specTex = this.sceneManager.loadTexture(cfg.specularTexture, false);

    const mat = new THREE.MeshPhongMaterial({
      map: dayTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      specularMap: specTex,
      specular: new THREE.Color(0x6699cc),
      shininess: 26,
    });

    const nightUniform = { value: nightTex };
    shaderUniforms.push(nightUniform);

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uNightMap = nightUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vEarthWorldPos;
           varying vec3 vEarthWorldNormal;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 eWorldPos = modelMatrix * vec4(transformed, 1.0);
           vEarthWorldPos = eWorldPos.xyz;
           vEarthWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform sampler2D uNightMap;
           varying vec3 vEarthWorldPos;
           varying vec3 vEarthWorldNormal;`
        )
        .replace(
          '#include <dithering_fragment>',
          `vec3 sunDirE = normalize(-vEarthWorldPos);
           float sunFacing = dot(normalize(vEarthWorldNormal), sunDirE);
           float nightMix = smoothstep(0.16, -0.24, sunFacing);
           vec3 cityLights = texture2D(uNightMap, vMapUv).rgb * vec3(1.45, 1.15, 0.72);
           gl_FragColor.rgb += cityLights * nightMix * 0.95;
           #include <dithering_fragment>`
        );
    };

    return new THREE.Mesh(new THREE.SphereGeometry(cfg.radius, 64, 48), mat);
  }

  _createSaturnSurface(cfg, ringTex, tiltGroup, shaderUniforms) {
    const satTex = this.sceneManager.loadTexture(cfg.texture, true);
    const mat = new THREE.MeshStandardMaterial({
      map: satTex,
      roughness: 0.78,
      metalness: 0.03,
    });

    const uInvRingMat = { value: new THREE.Matrix4() };
    const uRingTex = { value: ringTex };
    shaderUniforms.push({ updateMatrix: () => uInvRingMat.value.copy(tiltGroup.matrixWorld).invert(), uInvRingMat });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uInvRingMat = uInvRingMat;
      shader.uniforms.uRingTex = uRingTex;
      shader.uniforms.uRingInner = { value: cfg.ringInnerRadius };
      shader.uniforms.uRingOuter = { value: cfg.ringOuterRadius };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vSatWorldPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vSatWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform mat4 uInvRingMat;
           uniform sampler2D uRingTex;
           uniform float uRingInner;
           uniform float uRingOuter;
           varying vec3 vSatWorldPos;`
        )
        .replace(
          '#include <dithering_fragment>',
          `// Analytic ring shadow on Saturn's globe
           vec3 pLocal = (uInvRingMat * vec4(vSatWorldPos, 1.0)).xyz;
           vec3 sunLocal = normalize((uInvRingMat * vec4(0.0, 0.0, 0.0, 1.0)).xyz - pLocal);
           if (abs(sunLocal.y) > 0.001) {
             float tHit = -pLocal.y / sunLocal.y;
             if (tHit > 0.0) {
               vec3 hit = pLocal + sunLocal * tHit;
               float rHit = length(hit.xz);
               if (rHit >= uRingInner && rHit <= uRingOuter) {
                 float ru = (rHit - uRingInner) / (uRingOuter - uRingInner);
                 float ringAlpha = texture2D(uRingTex, vec2(ru, 0.5)).a;
                 gl_FragColor.rgb *= (1.0 - ringAlpha * 0.72);
               }
             }
           }
           #include <dithering_fragment>`
        );
    };

    return new THREE.Mesh(new THREE.SphereGeometry(cfg.radius, 56, 42), mat);
  }

  _createSaturnRing(cfg, ringTex, tiltGroup, shaderUniforms) {
    const geo = createRadialRingGeometry(cfg.ringInnerRadius, cfg.ringOuterRadius, 128);
    const uPlanetPos = { value: new THREE.Vector3() };
    shaderUniforms.push({ updatePlanetPos: () => tiltGroup.getWorldPosition(uPlanetPos.value) });

    const mat = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      uniforms: {
        uRingTex: { value: ringTex },
        uPlanetPos,
        uPlanetRadius: { value: cfg.radius },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform sampler2D uRingTex;
        uniform vec3 uPlanetPos;
        uniform float uPlanetRadius;
        varying vec2 vUv;
        varying vec3 vWorldPos;

        void main() {
          vec4 tex = texture2D(uRingTex, vUv);
          if (tex.a < 0.02) discard;

          // Analytic ray-sphere shadow cast by Saturn onto its rings
          vec3 rayDir = normalize(-vWorldPos); // toward Sun at origin
          vec3 oc = vWorldPos - uPlanetPos;
          float b = dot(oc, rayDir);
          float c = dot(oc, oc) - (uPlanetRadius * uPlanetRadius);
          float disc = b * b - c;
          float shadow = 1.0;
          if (disc > 0.0 && b < 0.0) {
            // Soft penumbra near sphere edge
            shadow = smoothstep(0.0, uPlanetRadius * 0.35, sqrt(disc)) * 0.85;
            shadow = 1.0 - shadow;
          }

          vec3 col = tex.rgb * (0.28 + 0.85 * shadow);
          gl_FragColor = vec4(col, tex.a * 0.92);
        }
      `,
    });

    const ring = new THREE.Mesh(geo, mat);
    ring.userData = { targetId: 'saturn', kind: 'planet' };
    return ring;
  }

  _positionPlanet(p) {
    p.anchor.position.set(
      Math.cos(p.orbitAngle) * p.orbitRadius,
      0,
      Math.sin(p.orbitAngle) * p.orbitRadius
    );
  }

  getPlanet(id) {
    return this.planetMap.get(id) || null;
  }

  getClickableMeshes() {
    const list = [];
    for (const p of this.planets) {
      if (!p.destroyed) list.push(p.surfaceMesh);
      list.push(p.hitMesh);
    }
    return list;
  }

  setTargetHighlight(targetId) {
    for (const p of this.planets) {
      p.orbitMat.opacity = p.id === targetId ? 0.72 : p.destroyed ? 0.1 : 0.24;
    }
  }

  applyDamage(planetId, amount) {
    const p = this.planetMap.get(planetId);
    if (!p || p.destroyed) return false;
    p.hp = Math.max(0, p.hp - amount);
    p.timeSinceDamage = 0;

    if (p.hp <= 0 && !p.destroyed) {
      this.destroyPlanet(planetId, true);
      return true;
    }
    return false;
  }

  destroyPlanet(planetId, withCinematic = true) {
    const p = this.planetMap.get(planetId);
    if (!p || p.destroyed) return;
    p.destroyed = true;
    p.hp = 0;

    p.surfaceMesh.visible = false;
    if (p.cloudMesh) p.cloudMesh.visible = false;
    if (p.ringMesh) p.ringMesh.visible = false;
    if (p.atmosphereMesh) p.atmosphereMesh.visible = false;
    p.orbitMat.opacity = 0.1;

    // Persistent glowing debris field at the planet's orbital anchor
    this._createDebrisCloud(p);

    if (withCinematic) {
      this._spawnDestructionExplosion(p);
    }
  }

  _createDebrisCloud(planet) {
    const shardCount = 90;
    const shardGeo = new THREE.DodecahedronGeometry(Math.max(0.14, planet.radius * 0.08), 0);
    const shardMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(planet.color).lerp(new THREE.Color(0x57534e), 0.5),
      emissive: new THREE.Color(0xff5500),
      emissiveIntensity: 0.45,
      roughness: 0.85,
    });
    const inst = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
    const dummy = new THREE.Object3D();
    const shards = [];
    for (let i = 0; i < shardCount; i++) {
      const r = planet.radius * (0.4 + Math.random() * 1.9);
      const a = Math.random() * Math.PI * 2;
      const y = (Math.random() - 0.5) * planet.radius * 0.9;
      const scale = 0.4 + Math.random() * 1.4;
      shards.push({
        pos: new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r),
        rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
        orbitSpeed: (Math.random() * 0.4 + 0.15) * (Math.random() < 0.5 ? 1 : -1),
        scale,
      });
      dummy.position.copy(shards[i].pos);
      dummy.rotation.copy(shards[i].rot);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    planet.anchor.add(inst);
    this.debrisFields.push({ inst, shards, mat: shardMat, age: 0 });
  }

  _spawnDestructionExplosion(planet) {
    const worldPos = new THREE.Vector3();
    planet.anchor.getWorldPosition(worldPos);

    // Expanding shockwave ring
    const ringGeo = new THREE.RingGeometry(planet.radius * 0.5, planet.radius * 0.95, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffb703,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.copy(worldPos);
    ring.lookAt(this.sceneManager.camera.position);
    this.sceneManager.scene.add(ring);

    // Core flash sphere
    const flashGeo = new THREE.SphereGeometry(planet.radius * 1.15, 32, 24);
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xfff3b0,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flash = new THREE.Mesh(flashGeo, flashMat);
    flash.position.copy(worldPos);
    this.sceneManager.scene.add(flash);

    // Flying molten crust fragments
    const fragCount = 48;
    const fragments = [];
    const fragGeo = new THREE.IcosahedronGeometry(Math.max(0.2, planet.radius * 0.13), 0);
    for (let i = 0; i < fragCount; i++) {
      const fMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xff6b35 : 0xfbbf24,
        transparent: true,
        opacity: 1,
      });
      const frag = new THREE.Mesh(fragGeo, fMat);
      frag.position.copy(worldPos);
      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5
      ).normalize();
      const speed = planet.radius * (3.5 + Math.random() * 6.5);
      this.sceneManager.scene.add(frag);
      fragments.push({
        mesh: frag,
        vel: dir.multiplyScalar(speed),
        rotVel: new THREE.Vector3(Math.random() * 5, Math.random() * 5, Math.random() * 5),
      });
    }

    this.explosions.push({
      ring,
      flash,
      fragments,
      baseRadius: planet.radius,
      age: 0,
      duration: 2.3,
    });
  }

  restoreDestroyedState(destroyedIds) {
    for (const id of destroyedIds) {
      this.destroyPlanet(id, false);
    }
  }

  resetAll() {
    for (const df of this.debrisFields) {
      df.inst.parent?.remove(df.inst);
      df.inst.geometry.dispose();
      df.mat.dispose();
    }
    this.debrisFields = [];

    for (const p of this.planets) {
      p.destroyed = false;
      p.flagSolved = false;
      p.hp = p.maxHp;
      p.timeSinceDamage = 99;
      p.surfaceMesh.visible = true;
      if (p.cloudMesh) p.cloudMesh.visible = true;
      if (p.ringMesh) p.ringMesh.visible = true;
      if (p.atmosphereMesh) p.atmosphereMesh.visible = true;
      p.orbitMat.opacity = 0.24;
    }
  }

  update(dt) {
    for (const p of this.planets) {
      p.orbitAngle += p.angularSpeed * this.orbitSpeedMultiplier * dt;
      this._positionPlanet(p);

      if (!p.destroyed) {
        p.spinGroup.rotation.y += p.rotationSpeed * dt;
        if (p.cloudMesh) {
          p.cloudMesh.rotation.y += p.rotationSpeed * 1.24 * dt;
        }
        for (const u of p.shaderUniforms) {
          if (u.updateMatrix) u.updateMatrix();
          if (u.updatePlanetPos) u.updatePlanetPos();
        }

        // Health regeneration if player pauses attack
        p.timeSinceDamage += dt;
        if (p.timeSinceDamage > p.regenDelay && p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + p.regenPerSec * dt);
        }
      }
    }

    // Update orbital debris fields
    const dummy = new THREE.Object3D();
    for (const df of this.debrisFields) {
      df.age += dt;
      df.mat.emissiveIntensity = Math.max(0.08, 0.45 * Math.exp(-df.age * 0.25));
      for (let i = 0; i < df.shards.length; i++) {
        const s = df.shards[i];
        const a = s.orbitSpeed * dt;
        const x = s.pos.x * Math.cos(a) - s.pos.z * Math.sin(a);
        const z = s.pos.x * Math.sin(a) + s.pos.z * Math.cos(a);
        s.pos.x = x;
        s.pos.z = z;
        s.rot.x += dt * 0.6;
        s.rot.y += dt * 0.8;
        dummy.position.copy(s.pos);
        dummy.rotation.copy(s.rot);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        df.inst.setMatrixAt(i, dummy.matrix);
      }
      df.inst.instanceMatrix.needsUpdate = true;
    }

    // Update explosion animations
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      const t = ex.age / ex.duration;
      if (t >= 1) {
        this.sceneManager.scene.remove(ex.ring);
        this.sceneManager.scene.remove(ex.flash);
        ex.ring.geometry.dispose();
        ex.ring.material.dispose();
        ex.flash.geometry.dispose();
        ex.flash.material.dispose();
        for (const f of ex.fragments) {
          this.sceneManager.scene.remove(f.mesh);
          f.mesh.material.dispose();
        }
        this.explosions.splice(i, 1);
        continue;
      }

      ex.ring.scale.setScalar(1 + t * 9.5);
      ex.ring.material.opacity = (1 - t) * 0.9;
      ex.flash.scale.setScalar(1 + t * 4.2);
      ex.flash.material.opacity = Math.max(0, 1 - t * 2.1);

      for (const f of ex.fragments) {
        f.mesh.position.addScaledVector(f.vel, dt);
        f.mesh.rotation.x += f.rotVel.x * dt;
        f.mesh.rotation.y += f.rotVel.y * dt;
        f.mesh.material.opacity = Math.max(0, 1 - t);
      }
    }
  }
}
