const canvas = document.getElementById('victory-canvas');
const ctx = canvas.getContext('2d');
const playAgainBtn = document.getElementById('play-again-btn');
const statPlanets = document.getElementById('stat-planets');
const statFlags = document.getElementById('stat-flags');

try {
  const stats = JSON.parse(localStorage.getItem('solar_destroyer_victory_stats') || '{}');
  if (stats.planetsDestroyed) statPlanets.textContent = `${stats.planetsDestroyed} / 8`;
  if (stats.flagsSolved) statFlags.textContent = `${stats.flagsSolved} / 8`;
} catch {
  // Ignore malformed stats
}

playAgainBtn.addEventListener('click', () => {
  localStorage.removeItem('solar_destroyer_save_v1');
  localStorage.removeItem('solar_destroyer_victory_stats');
  window.location.href = './index.html';
});

// Animated celebratory golden starfield & supernova embers
let w = (canvas.width = window.innerWidth);
let h = (canvas.height = window.innerHeight);

window.addEventListener('resize', () => {
  w = canvas.width = window.innerWidth;
  h = canvas.height = window.innerHeight;
});

const particles = Array.from({ length: 180 }, () => ({
  x: Math.random() * w,
  y: Math.random() * h,
  r: 0.8 + Math.random() * 2.4,
  vx: (Math.random() - 0.5) * 0.45,
  vy: -0.35 - Math.random() * 0.9,
  hue: Math.random() < 0.65 ? 43 : 198,
  alpha: 0.35 + Math.random() * 0.65,
}));

function draw() {
  requestAnimationFrame(draw);
  ctx.clearRect(0, 0, w, h);

  for (const p of particles) {
    p.x += p.vx;
    p.y += p.vy;
    if (p.y < -10) {
      p.y = h + 10;
      p.x = Math.random() * w;
    }
    if (p.x < -10) p.x = w + 10;
    if (p.x > w + 10) p.x = -10;

    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = `hsla(${p.hue}, 95%, 70%, ${p.alpha})`;
    ctx.fill();
  }
}

draw();
