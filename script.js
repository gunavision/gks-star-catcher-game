// Star Catcher: a small canvas game with no libraries or build step.
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const playArea = document.getElementById('playArea');
const scoreDisplay = document.getElementById('score');
const livesDisplay = document.getElementById('lives');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayMessage = document.getElementById('overlayMessage');
const startButton = document.getElementById('startButton');
const restartButton = document.getElementById('restartButton');
const pauseButton = document.getElementById('pauseButton');
const soundButton = document.getElementById('soundButton');

const keys = { left: false, right: false };
const basket = { x: 0, width: 76, height: 28, speed: 390 };
let objects = [];
let score = 0;
let lives = 3;
let running = false;
let manuallyPaused = false;
let impactPaused = false;
let impactTimer;
let lastTime = 0;
let spawnTimer = 0;
let animationId;
let width = 0;
let height = 0;
let dpr = 1;
let soundEnabled = true;

// Reuse one HTML Audio object per file; this avoids duplicate music playback.
const backgroundMusic = new Audio('assets/audio/sound_bgnd.mp3');
const starSound = new Audio('assets/audio/sound_star.wav');
const bombSound = new Audio('assets/audio/sound_bomb.wav');
backgroundMusic.loop = true;
backgroundMusic.preload = 'auto';
backgroundMusic.volume = 0.34;
starSound.preload = 'auto';
starSound.volume = 0.88;
bombSound.preload = 'auto';
bombSound.volume = 0.9;

for (const sound of [backgroundMusic, starSound, bombSound]) {
  sound.addEventListener('error', () => console.warn(`Audio file could not be loaded: ${sound.src}`));
}

// Browsers allow playback after a button click; playback failures stay non-fatal.
function playAudio(sound) {
  if (!soundEnabled) return;
  sound.muted = false;
  try {
    const playback = sound.play();
    if (playback && typeof playback.catch === 'function') {
      playback.catch(error => console.warn('Audio playback was blocked or unavailable.', error));
    }
  } catch (error) {
    console.warn('Audio playback was unavailable.', error);
  }
}

function playEffect(sound) {
  if (!soundEnabled) return;
  // Restart the single effect element so repeated catches never stack copies.
  sound.pause();
  try { sound.currentTime = 0; } catch (error) { /* The file may still be loading. */ }
  playAudio(sound);
}

function startBackgroundMusic(restartFromBeginning = false) {
  if (restartFromBeginning) {
    backgroundMusic.pause();
    try { backgroundMusic.currentTime = 0; } catch (error) { /* Wait for metadata if needed. */ }
  }
  playAudio(backgroundMusic);
}

function stopBackgroundMusic() {
  backgroundMusic.pause();
  try { backgroundMusic.currentTime = 0; } catch (error) { /* The file may not be ready yet. */ }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  for (const sound of [backgroundMusic, starSound, bombSound]) sound.muted = !soundEnabled;
  soundButton.textContent = soundEnabled ? 'SOUND ON' : 'SOUND OFF';
  soundButton.setAttribute('aria-label', soundEnabled ? 'Mute sound' : 'Unmute sound');
  soundButton.setAttribute('aria-pressed', String(soundEnabled));
  if (soundEnabled && running && !manuallyPaused) startBackgroundMusic();
}

// Match the canvas drawing buffer to its displayed size for crisp graphics.
function resizeCanvas() {
  const rect = playArea.getBoundingClientRect();
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  basket.x = Math.min(Math.max(basket.x, 0), width - basket.width);
  draw();
}

function drawStar(x, y, radius, color, twinkle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + i * Math.PI / 5;
    const r = i % 2 === 0 ? radius : radius * 0.43;
    if (i === 0) ctx.moveTo(Math.cos(angle) * r, Math.sin(angle) * r);
    else ctx.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.shadowColor = color;
  ctx.globalAlpha = 0.58 + twinkle * 0.42;
  ctx.shadowBlur = 7 + twinkle * 15;
  ctx.fill();
  ctx.restore();
}

function drawBasket() {
  const y = height - 48;
  ctx.save();
  ctx.shadowColor = '#ff85ca';
  ctx.shadowBlur = 15;
  ctx.fillStyle = '#ff8cc7';
  ctx.beginPath();
  ctx.roundRect(basket.x, y, basket.width, basket.height, [4, 4, 13, 13]);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffd0e8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(basket.x + basket.width / 2, y + 1, basket.width / 2, 8, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#e858a4';
  ctx.lineWidth = 2;
  for (let i = 1; i < 5; i++) {
    const x = basket.x + (basket.width / 5) * i;
    ctx.beginPath(); ctx.moveTo(x, y + 8); ctx.lineTo(x - 2, y + basket.height - 3); ctx.stroke();
  }
  ctx.restore();
}

function draw() {
  if (!width || !height) return;
  ctx.clearRect(0, 0, width, height);
  // Small fixed twinkles make the play area feel like a night sky.
  for (let i = 0; i < 20; i++) {
    const x = (i * 97 + 31) % width;
    const y = (i * 67 + 19) % Math.max(height - 55, 1);
    ctx.globalAlpha = 0.25 + (i % 3) * 0.15;
    ctx.fillStyle = '#dce7ff';
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  for (const item of objects) {
    if (item.type === 'star') {
      const twinkle = (Math.sin(item.twinklePhase) + 1) / 2;
      drawStar(item.x, item.y, item.size, item.color, twinkle);
    }
    else {
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.fillStyle = '#34354f'; ctx.strokeStyle = '#989ab9'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, item.size * 0.72, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff9d72'; ctx.beginPath(); ctx.arc(-item.size * 0.2, -item.size * 0.14, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  drawBasket();
}

function updateHud() {
  scoreDisplay.textContent = String(score).padStart(3, '0');
  livesDisplay.textContent = '❤️'.repeat(lives) + '🖤'.repeat(3 - lives);
  livesDisplay.setAttribute('aria-label', `${lives} ${lives === 1 ? 'life' : 'lives'} remaining`);
}

function spawnObject() {
  const isBomb = Math.random() < 0.23;
  objects.push({
    type: isBomb ? 'bomb' : 'star',
    x: 18 + Math.random() * Math.max(1, width - 36),
    y: -20,
    size: isBomb ? 15 : 14 + Math.random() * 4,
    speed: 125 + Math.random() * 80 + Math.min(score * 0.7, 100),
    color: ['#ffe17a', '#76edff', '#ff9fda', '#c5a2ff'][Math.floor(Math.random() * 4)],
    twinklePhase: Math.random() * Math.PI * 2,
    twinkleSpeed: 3 + Math.random() * 4
  });
}

// A bomb removes one life, then freezes movement and falling objects for 600 ms.
function pauseForImpact() {
  if (impactPaused) return;
  impactPaused = true;
  playArea.classList.remove('impact');
  // Restart the CSS animation if another impact happens after the last pause.
  void playArea.offsetWidth;
  playArea.classList.add('impact');
  clearTimeout(impactTimer);
  impactTimer = setTimeout(() => {
    playArea.classList.remove('impact');
    impactPaused = false;
    lastTime = performance.now();
    if (running && !manuallyPaused) animationId = requestAnimationFrame(gameLoop);
  }, 600);
}

function finishGame() {
  running = false;
  manuallyPaused = false;
  impactPaused = false;
  clearTimeout(impactTimer);
  stopBackgroundMusic();
  pauseButton.disabled = true;
  pauseButton.textContent = 'PAUSE';
  pauseButton.setAttribute('aria-label', 'Pause game');
  overlay.classList.remove('hidden');
  overlayTitle.textContent = 'Out of lives!';
  overlayMessage.textContent = `You caught ${score / 10} ${score === 10 ? 'star' : 'stars'} and scored ${score} points. Ready for another round?`;
  startButton.textContent = 'Play Again  →';
}

// The game loop moves objects, checks catches, then redraws the scene.
function gameLoop(time) {
  if (!running || manuallyPaused || impactPaused) return;
  const delta = Math.min((time - lastTime) / 1000, 0.05);
  lastTime = time;

  if (keys.left) basket.x -= basket.speed * delta;
  if (keys.right) basket.x += basket.speed * delta;
  basket.x = Math.max(0, Math.min(width - basket.width, basket.x));

  spawnTimer += delta;
  if (spawnTimer > 0.78) { spawnObject(); spawnTimer = 0; }

  const basketTop = height - 48;
  objects = objects.filter(item => {
    if (!running || impactPaused) return false;
    item.y += item.speed * delta;
    if (item.type === 'star') item.twinklePhase += item.twinkleSpeed * delta;
    const caught = item.y + item.size > basketTop && item.y - item.size < basketTop + basket.height &&
      item.x > basket.x && item.x < basket.x + basket.width;
    if (caught) {
      if (item.type === 'star') {
        score += 10;
        playEffect(starSound);
      } else {
        lives -= 1;
        // Start the failure sound before freezing the game loop for impact.
        playEffect(bombSound);
        pauseForImpact();
      }
      updateHud();
      if (lives <= 0) finishGame();
      return false;
    }
    return item.y < height + item.size;
  });
  draw();
  if (running && !impactPaused && !manuallyPaused) animationId = requestAnimationFrame(gameLoop);
}

function startGame() {
  cancelAnimationFrame(animationId);
  clearTimeout(impactTimer);
  playArea.classList.remove('impact');
  impactPaused = false;
  manuallyPaused = false;
  score = 0;
  lives = 3;
  objects = [];
  spawnTimer = 0;
  basket.x = (width - basket.width) / 2;
  updateHud();
  pauseButton.disabled = false;
  pauseButton.textContent = 'PAUSE';
  pauseButton.setAttribute('aria-label', 'Pause game');
  overlay.classList.add('hidden');
  running = true;
  startBackgroundMusic(true);
  lastTime = performance.now();
  animationId = requestAnimationFrame(gameLoop);
}

function togglePause() {
  if (!running) return;
  manuallyPaused = !manuallyPaused;
  if (manuallyPaused) {
    cancelAnimationFrame(animationId);
    keys.left = false;
    keys.right = false;
    pauseButton.textContent = 'RESUME';
    pauseButton.setAttribute('aria-label', 'Resume game');
    backgroundMusic.pause();
  } else {
    pauseButton.textContent = 'PAUSE';
    pauseButton.setAttribute('aria-label', 'Pause game');
    startBackgroundMusic();
    if (!impactPaused) {
      lastTime = performance.now();
      animationId = requestAnimationFrame(gameLoop);
    }
  }
}

// Arrow keys and A/D are both supported for convenient keyboard play.
window.addEventListener('keydown', event => {
  if (['ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
  if (manuallyPaused || impactPaused) return;
  if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') keys.left = true;
  if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') keys.right = true;
  if (event.key === ' ' && !running) startGame();
});
window.addEventListener('keyup', event => {
  if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') keys.left = false;
  if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') keys.right = false;
});
window.addEventListener('blur', () => { keys.left = false; keys.right = false; });

// Drag or tap within the play area to position the basket on touch screens.
function moveBasketToPointer(event) {
  if (running && (manuallyPaused || impactPaused)) return;
  const rect = canvas.getBoundingClientRect();
  basket.x = Math.max(0, Math.min(width - basket.width, event.clientX - rect.left - basket.width / 2));
  if (!running) draw();
}
canvas.addEventListener('pointerdown', event => { canvas.setPointerCapture(event.pointerId); moveBasketToPointer(event); });
canvas.addEventListener('pointermove', event => { if (event.buttons || event.pointerType === 'touch') moveBasketToPointer(event); });
startButton.addEventListener('click', startGame);
restartButton.addEventListener('click', startGame);
pauseButton.addEventListener('click', togglePause);
soundButton.addEventListener('click', toggleSound);
window.addEventListener('resize', resizeCanvas);

updateHud();
resizeCanvas();
