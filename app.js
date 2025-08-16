(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const scoreEl = document.getElementById('score');
  const speedEl = document.getElementById('speed');
  const overlay = document.getElementById('overlay');
  const startBtn = document.getElementById('start');
  const retryBtn = document.getElementById('retry');
  const startCard = document.getElementById('start-card');
  const gameOverCard = document.getElementById('gameover-card');
  const finalScoreEl = document.getElementById('final-score');

  // Install prompt for iOS (manual) + Android (beforeinstallprompt)
  let deferredPrompt = null;
  const installBtn = document.getElementById('install');
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.style.display = 'inline-block';
  });
  installBtn?.addEventListener('click', async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      installBtn.style.display = 'none';
      deferredPrompt = null;
    } else {
      alert('На iPhone: Поделиться → На экран «Домой»');
    }
  });

  const W = canvas.width;
  const H = canvas.height;

  const LANES = [W * 0.2, W * 0.5, W * 0.8]; // x positions
  const ROAD_W = W * 0.75;

  const state = {
    playing: false,
    lane: 1, // 0..2
    y: H * 0.78,
    vx: 0,
    targetLane: 1,
    obstacles: [],
    t: 0,
    speed: 3, // pixels per frame base
    score: 0,
    best: Number(localStorage.getItem('best-score')||0),
  };

  function reset() {
    state.playing = true;
    state.lane = 1;
    state.targetLane = 1;
    state.obstacles = [];
    state.t = 0;
    state.speed = 3;
    state.score = 0;
  }

  function spawnObstacle() {
    const lane = Math.floor(Math.random() * 3);
    const size = 28 + Math.random() * 24;
    const y = -40;
    state.obstacles.push({ lane, y, size, passed: false });
  }

  function drawRoad() {
    // asphalt
    const roadX = (W - ROAD_W) / 2;
    ctx.fillStyle = '#1a202c';
    ctx.fillRect(roadX, 0, ROAD_W, H);
    // lane lines
    ctx.strokeStyle = 'rgba(255,255,255,.25)';
    ctx.setLineDash([20, 20]);
    ctx.lineWidth = 3;
    for (let i = 0; i < 2; i++) {
      const x = roadX + ROAD_W * (i + 1) / 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  function drawPlayer() {
    const x = LANES[state.lane];
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    ctx.ellipse(x, state.y + 26, 28, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    // body (robe man)
    // legs swing
    const swing = Math.sin(state.t / 8) * 4;
    // robe
    ctx.fillStyle = '#e7e7ea';
    roundRect(ctx, x - 18, state.y - 28, 36, 56, 10);
    ctx.fill();
    // belt
    ctx.fillStyle = '#999';
    ctx.fillRect(x - 16, state.y - 2, 32, 3);
    // chest line
    ctx.strokeStyle = '#cfcfd3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 6, state.y - 28);
    ctx.lineTo(x, state.y - 8);
    ctx.lineTo(x + 6, state.y - 28);
    ctx.stroke();
    // head
    ctx.fillStyle = '#dbbfa7';
    ctx.beginPath();
    ctx.arc(x, state.y - 40, 12, 0, Math.PI * 2);
    ctx.fill();
    // stubble (bald tough vibe)
    ctx.fillStyle = 'rgba(0,0,0,.15)';
    ctx.beginPath();
    ctx.arc(x, state.y - 44, 12, Math.PI, 0);
    ctx.fill();
  }

  function drawObstacle(o) {
    const x = LANES[o.lane];
    const y = o.y;
    const r = o.size/2;
    // virus body
    ctx.fillStyle = '#47d6a8';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // spikes
    ctx.strokeStyle = '#75f1c8';
    ctx.lineWidth = 3;
    for (let a=0; a<12; a++) {
      const ang = (Math.PI*2)*a/12 + state.t/20;
      const sx = x + Math.cos(ang)*r;
      const sy = y + Math.sin(ang)*r;
      const ex = x + Math.cos(ang)*(r+10);
      const ey = y + Math.sin(ang)*(r+10);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }
    // face
    ctx.fillStyle = '#0b0d12';
    ctx.beginPath(); ctx.arc(x - r/3, y - r/4, 3, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + r/3, y - r/4, 3, 0, Math.PI*2); ctx.fill();
    ctx.fillRect(x - 6, y + r/6, 12, 3);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // Controls
  function moveLeft() { state.targetLane = Math.max(0, state.targetLane - 1); }
  function moveRight() { state.targetLane = Math.min(2, state.targetLane + 1); }

  window.addEventListener('keydown', (e) => {
    if (!state.playing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) startGame();
    if (e.key === 'ArrowLeft') moveLeft();
    if (e.key === 'ArrowRight') moveRight();
  });

  // Touch swipe
  let touchStartX = null;
  canvas.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].clientX;
  }, {passive:true});
  canvas.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 30) {
      if (dx < 0) moveLeft(); else moveRight();
    }
  }, {passive:true});

  startBtn.addEventListener('click', startGame);
  retryBtn.addEventListener('click', () => {
    gameOverCard.style.display = 'none';
    startCard.style.display = 'block';
  });

  function startGame() {
    startCard.style.display = 'none';
    gameOverCard.style.display = 'none';
    overlay.style.pointerEvents = 'none';
    reset();
    requestAnimationFrame(loop);
  }

  function gameOver() {
    state.playing = false;
    overlay.style.pointerEvents = 'auto';
    finalScoreEl.textContent = `Счёт: ${Math.floor(state.score)}  •  рекорд: ${Math.floor(state.best)}`;
    startCard.style.display = 'none';
    gameOverCard.style.display = 'block';
  }

  function loop() {
    if (!state.playing) return;
    ctx.clearRect(0,0,W,H);
    drawRoad();

    // Smooth lane change
    if (state.lane !== state.targetLane) {
      const diff = state.targetLane - state.lane;
      state.lane += Math.sign(diff) * 0.15;
      if (Math.abs(state.lane - state.targetLane) < 0.05) state.lane = state.targetLane;
    }

    // Update obstacles
    if (state.t % Math.max(30, 80 - state.speed*5) === 0) spawnObstacle();
    for (const o of state.obstacles) {
      o.y += state.speed + Math.min(6, state.t/800);
      if (!o.passed && o.y > state.y) {
        o.passed = true;
        state.score += 10;
      }
    }
    // Remove off-screen
    state.obstacles = state.obstacles.filter(o => o.y < H + 60);

    // Draw
    for (const o of state.obstacles) drawObstacle(o);
    drawPlayer();

    // HUD
    scoreEl.textContent = Math.floor(state.score);
    const spd = 1 + Math.min(2, state.t/1200);
    speedEl.textContent = `скорость ${spd.toFixed(1)}x`;

    // Collision
    const px = [LANES[0], LANES[1], LANES[2]][Math.round(state.lane)];
    for (const o of state.obstacles) {
      if (Math.round(state.lane) === o.lane && Math.abs(o.y - state.y) < (o.size/2 + 20)) {
        // crash
        state.best = Math.max(state.best, state.score);
        localStorage.setItem('best-score', state.best);
        gameOver();
        return;
      }
    }

    // Time
    state.t++;
    state.speed = 3 + Math.min(7, state.t/240); // accelerate
    state.score += 0.08 * state.speed;

    requestAnimationFrame(loop);
  }

  // Draw idle screen background
  drawRoad();
  drawPlayer();
})();
