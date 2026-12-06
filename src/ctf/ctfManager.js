import { FLAG_HINTS, FLAG_SHA256 } from './flagHashes.js';

/**
 * Pure-JS SHA-256 fallback in case Web Crypto API (`crypto.subtle`) is unavailable
 * (e.g. non-HTTPS LAN preview). When `crypto.subtle` is available, it is used directly.
 */
function sha256Fallback(ascii) {
  const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words = [];
  const asciiBitLength = ascii.length * 8;
  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  ascii += '\x80';
  while ((ascii.length % 64) - 56) ascii += '\x00';
  for (let i = 0; i < ascii.length; i++) {
    const j = ascii.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function hashFlagSHA256(input) {
  const bytes = new TextEncoder().encode(input);
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const digest = await window.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return sha256Fallback(binary);
}

export class CTFManager {
  constructor({ onSolved, audio }) {
    this.onSolved = onSolved;
    this.audio = audio;
    this.activePlanet = null;

    this.modal = document.getElementById('ctf-modal');
    this.closeBtn = document.getElementById('ctf-close-btn');
    this.planetTag = document.getElementById('ctf-planet-tag');
    this.titleEl = document.getElementById('ctf-modal-title');
    this.form = document.getElementById('ctf-form');
    this.input = document.getElementById('ctf-input');
    this.feedback = document.getElementById('ctf-feedback');
    this.hintBtn = document.getElementById('ctf-hint-btn');
    this.hintText = document.getElementById('ctf-hint-text');

    this._bindEvents();
  }

  _bindEvents() {
    this.closeBtn.addEventListener('click', () => this.close());
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    this.hintBtn.addEventListener('click', () => {
      if (!this.activePlanet) return;
      const hint = FLAG_HINTS[this.activePlanet.id] || 'Inspect every layer of the client.';
      this.hintText.textContent = hint;
      this.hintText.classList.remove('hidden');
    });

    this.form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!this.activePlanet) return;

      const candidate = this.input.value.trim();
      const expectedHash = FLAG_SHA256[this.activePlanet.id];
      const candidateHash = await hashFlagSHA256(candidate);

      if (candidateHash === expectedHash) {
        this.feedback.textContent = `VERIFIED! ${this.activePlanet.name} tool fragment decrypted and added to inventory.`;
        this.feedback.className = 'ctf-feedback success';
        this.audio?.playChime(true);
        const solvedPlanet = this.activePlanet;
        setTimeout(() => {
          this.close();
          this.onSolved?.(solvedPlanet.id);
        }, 850);
      } else {
        this.feedback.textContent = 'ACCESS DENIED — Invalid flag hash. Check format ISFCR{...} and retry.';
        this.feedback.className = 'ctf-feedback error';
        this.audio?.playChime(false);
        this.input.select();
      }
    });
  }

  open(planetConfig) {
    this.activePlanet = planetConfig;
    this.planetTag.textContent = `${planetConfig.name.toUpperCase()} DESTROYED`;
    this.titleEl.textContent = `${planetConfig.name} Tool Fragment Locked`;
    this.input.value = '';
    this.feedback.className = 'ctf-feedback hidden';
    this.feedback.textContent = '';
    this.hintText.classList.add('hidden');
    this.hintText.textContent = '';
    this.modal.classList.remove('hidden');
    setTimeout(() => this.input.focus(), 60);
  }

  close() {
    this.modal.classList.add('hidden');
  }
}
