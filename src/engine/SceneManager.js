import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export class SceneManager {
  constructor(canvas, { onProgress, onReady }) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      52,
      window.innerWidth / window.innerHeight,
      0.2,
      2600
    );
    this.camera.position.set(0, 120, 265);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    // Post-processing bloom for Sun, lasers, explosions, and city lights
    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.72, // strength
      0.48, // radius
      0.78  // threshold
    );
    this.outputPass = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 640;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.95;

    // Loading manager for all 2K textures
    this.loadingManager = new THREE.LoadingManager();
    this.loadingManager.onProgress = (url, loaded, total) => {
      onProgress?.(url, loaded, total);
    };
    this.loadingManager.onLoad = () => {
      onReady?.();
    };
    this.textureLoader = new THREE.TextureLoader(this.loadingManager);

    this.skybox = null;
    this.starfield = null;

    // Camera follow state
    this.focusTarget = null; // object with getWorldPosition(vec3) & radius
    this.overviewMode = true;
    this.desiredCameraOffset = new THREE.Vector3(0, 120, 265);
    this.transitionTimer = 0;
    this.shakeIntensity = 0;
    this._prevFocusPos = new THREE.Vector3();
    this._tempVec = new THREE.Vector3();

    this._buildSpaceBackdrop();
    window.addEventListener('resize', () => this._onResize());
  }

  loadTexture(path, srgb = true) {
    const tex = this.textureLoader.load(path);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    return tex;
  }

  _buildSpaceBackdrop() {
    // 1. Milky Way Skybox Sphere
    const milkyTex = this.loadTexture('./textures/2k_stars_milky_way.jpg', true);
    const skyGeo = new THREE.SphereGeometry(1100, 48, 32);
    const skyMat = new THREE.MeshBasicMaterial({
      map: milkyTex,
      side: THREE.BackSide,
      color: new THREE.Color(0x9cb3d6),
      depthWrite: false,
    });
    this.skybox = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skybox);

    // 2. Multi-spectral 3D Parallax Starfield
    const starCount = 3200;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xcbdcff),
      new THREE.Color(0xfff1d6),
      new THREE.Color(0x9ec5ff),
    ];

    for (let i = 0; i < starCount; i++) {
      const r = 420 + Math.random() * 580;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const c = palette[i % palette.length];
      const bright = 0.55 + Math.random() * 0.45;
      colors[i * 3] = c.r * bright;
      colors[i * 3 + 1] = c.g * bright;
      colors[i * 3 + 2] = c.b * bright;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const starMat = new THREE.PointsMaterial({
      size: 1.35,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
      depthWrite: false,
    });
    this.starfield = new THREE.Points(starGeo, starMat);
    this.scene.add(this.starfield);

    // Subtle ambient fill so night hemispheres show faint blue starlight
    const ambient = new THREE.AmbientLight(0x1b2744, 0.52);
    this.scene.add(ambient);
  }

  focusOn(targetObj) {
    this.focusTarget = targetObj;
    this.overviewMode = false;
    this.transitionTimer = 1.1;

    if (targetObj) {
      targetObj.getWorldPosition(this._prevFocusPos);
      const dist = Math.max(8, targetObj.radius * 4.4);
      const dir = this.camera.position.clone().sub(this._prevFocusPos);
      if (dir.lengthSq() < 0.01) dir.set(0.6, 0.35, 1.0);
      dir.normalize();
      this.desiredCameraOffset.copy(dir.multiplyScalar(dist));
      // Slight elevation so ring planes and orbits read cleanly
      if (this.desiredCameraOffset.y < targetObj.radius * 1.1) {
        this.desiredCameraOffset.y = targetObj.radius * 1.35;
      }
      this.controls.minDistance = Math.max(2.6, targetObj.radius * 1.85);
    }
  }

  setOverview() {
    this.focusTarget = null;
    this.overviewMode = true;
    this.transitionTimer = 1.25;
    this.controls.minDistance = 12;
  }

  addScreenShake(amount) {
    this.shakeIntensity = Math.min(3.0, this.shakeIntensity + amount);
  }

  update(dt, isStartScreen = false) {
    if (this.starfield) {
      this.starfield.rotation.y += dt * 0.004;
    }

    if (isStartScreen) {
      const t = performance.now() * 0.00011;
      this.camera.position.set(Math.cos(t) * 215, 76 + Math.sin(t * 1.3) * 18, Math.sin(t) * 215);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
    } else if (this.focusTarget) {
      this.focusTarget.getWorldPosition(this._tempVec);
      const deltaMove = this._tempVec.clone().sub(this._prevFocusPos);
      this._prevFocusPos.copy(this._tempVec);

      // Carry camera along with the orbiting planet
      this.camera.position.add(deltaMove);
      this.controls.target.add(deltaMove);

      if (this.transitionTimer > 0) {
        this.transitionTimer = Math.max(0, this.transitionTimer - dt);
        const lerpAlpha = Math.min(1, dt * 5.2);
        this.controls.target.lerp(this._tempVec, lerpAlpha);
        const desiredCam = this._tempVec.clone().add(this.desiredCameraOffset);
        this.camera.position.lerp(desiredCam, lerpAlpha);
      }
      this.controls.update();
    } else {
      if (this.overviewMode && this.transitionTimer > 0) {
        this.transitionTimer = Math.max(0, this.transitionTimer - dt);
        const lerpAlpha = Math.min(1, dt * 4.0);
        this.controls.target.lerp(new THREE.Vector3(0, 0, 0), lerpAlpha);
        this.camera.position.lerp(new THREE.Vector3(0, 128, 275), lerpAlpha);
      }
      this.controls.update();
    }

    // Apply decaying camera shake
    if (this.shakeIntensity > 0.01) {
      const s = this.shakeIntensity;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
      this.camera.position.z += (Math.random() - 0.5) * s;
      this.shakeIntensity *= Math.exp(-dt * 6.5);
    } else {
      this.shakeIntensity = 0;
    }

    this.composer.render();
  }

  _onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }
}
