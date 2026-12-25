// Star Catcher: a small canvas game with no libraries or build step.
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const playArea = document.getElementById('playArea');
const scoreDisplay = document.getElementById('score');
const levelDisplay = document.getElementById('level');
const livesDisplay = document.getElementById('lives');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayMessage = document.getElementById('overlayMessage');
const startButton = document.getElementById('startButton');
const restartButton = document.getElementById('restartButton');
const pauseButton = document.getElementById('pauseButton');
const soundButton = document.getElementById('soundButton');
const testLevelControl = document.getElementById('testLevelControl');
const testLevelSelect = document.getElementById('testLevelSelect');
const levelTransitionActions = document.getElementById('levelTransitionActions');
const levelYesButton = document.getElementById('levelYesButton');
const levelNoButton = document.getElementById('levelNoButton');
const leaderboardStatus = document.getElementById('leaderboardStatus');
const leaderboardRows = document.getElementById('leaderboardRows');
const leaderboardRunStatus = document.getElementById('leaderboardRunStatus');
const leaderboardNameForm = document.getElementById('leaderboardNameForm');
const leaderboardPlayerName = document.getElementById('leaderboardPlayerName');
const leaderboardSubmitButton = document.getElementById('leaderboardSubmitButton');
const leaderboardRetryButton = document.getElementById('leaderboardRetryButton');
const leaderboardConfirmDialog = document.getElementById('leaderboardConfirmDialog');
const leaderboardConfirmScore = document.getElementById('leaderboardConfirmScore');
const leaderboardConfirmLevel = document.getElementById('leaderboardConfirmLevel');
const leaderboardConfirmRank = document.getElementById('leaderboardConfirmRank');
const leaderboardConfirmYes = document.getElementById('leaderboardConfirmYes');
const leaderboardConfirmNo = document.getElementById('leaderboardConfirmNo');

const keys = { left: false, right: false };
const basket = { x: 0, width: 76, height: 28, speed: 390 };
let objects = [];
let score = 0;
let level = 1;
let lives = 3;
let running = false;
let manuallyPaused = false;
let impactPaused = false;
let transitionPaused = false;
let stationaryTime = 0;
let lastBasketX = 0;
let bombProtectionRemaining = 0;
let impactTimer;
let lastTime = 0;
let spawnTimer = 0;
let animationId;
let width = 0;
let height = 0;
let dpr = 1;
let soundEnabled = true;
const testMode = new URLSearchParams(window.location.search).get('testMode') === 'true';
let selectedTestLevel = 1;

const CAMPING_THRESHOLD_SECONDS = 5;
const BASKET_MOVEMENT_THRESHOLD = 4;
const targetedBombChanceByLevel = [0, 0, 0, 0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5];
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_wC9dfz57wwnFTIIubkD9kA_p-l2VpEQ';
const LEADERBOARD_URL = 'https://bmtehanruyhjylwvatkx.supabase.co/functions/v1/get-leaderboard';
const SUBMIT_SCORE_URL = 'https://bmtehanruyhjylwvatkx.supabase.co/functions/v1/submit-score';
const malaysiaDateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kuala_Lumpur', day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hour12: true
});
let leaderboardRunToken = 0;
let completedRunScore = 0;
let completedRunLevel = 1;
let submissionInProgress = false;
let scoreSubmittedForRun = false;

// Probabilities are per spawn event. Double encounters replace single-bomb
// outcomes, keeping the expected number of bombs at the configured level rate.
const difficultyByLevel = [
  { speedMultiplier: 1.00, bombProbability: 0.23, spawnInterval: 0.78, doubleBombProbability: 0 },
  { speedMultiplier: 1.10, bombProbability: 0.25, spawnInterval: 0.75, doubleBombProbability: 0 },
  { speedMultiplier: 1.20, bombProbability: 0.27, spawnInterval: 0.72, doubleBombProbability: 0 },
  { speedMultiplier: 1.30, bombProbability: 0.29, spawnInterval: 0.69, doubleBombProbability: 0.05 },
  { speedMultiplier: 1.40, bombProbability: 0.31, spawnInterval: 0.66, doubleBombProbability: 0.05 },
  { speedMultiplier: 1.50, bombProbability: 0.33, spawnInterval: 0.63, doubleBombProbability: 0.05 },
  { speedMultiplier: 1.60, bombProbability: 0.35, spawnInterval: 0.60, doubleBombProbability: 0.10 },
  { speedMultiplier: 1.70, bombProbability: 0.37, spawnInterval: 0.57, doubleBombProbability: 0.10 },
  { speedMultiplier: 1.80, bombProbability: 0.39, spawnInterval: 0.53, doubleBombProbability: 0.10 },
  { speedMultiplier: 1.90, bombProbability: 0.40, spawnInterval: 0.50, doubleBombProbability: 0.10 }
];

function getDifficulty() {
  return difficultyByLevel[level - 1];
}

function updateLevelFromScore() {
  level = Math.min(10, Math.floor(score / 300) + 1);
}

function leaderboardRequestHeaders(json = false) {
  if (!SUPABASE_PUBLISHABLE_KEY) throw new Error('Supabase publishable key is not configured.');
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    ...(json ? { 'Content-Type': 'application/json' } : {})
  };
}

function normalizeLeaderboardResponse(payload) {
  const records = Array.isArray(payload)
    ? payload
    : payload?.leaderboard ?? payload?.scores ?? payload?.data;
  if (!Array.isArray(records)) throw new Error('Leaderboard response did not contain a score list.');
  return records
    .map(record => ({
      player_name: String(record.player_name ?? record.name ?? 'Player'),
      score: Number(record.score),
      level: Number(record.level),
      created_at: record.created_at
    }))
    .filter(record => Number.isFinite(record.score) && Number.isFinite(record.level))
    .sort((a, b) => b.score - a.score || (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0))
    .slice(0, 10);
}

function formatLeaderboardTimestamp(timestamp) {
  if (!timestamp) return '—';
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return '—';
  const parts = Object.fromEntries(malaysiaDateTimeFormatter.formatToParts(date).map(part => [part.type, part.value]));
  if (!parts.day || !parts.month || !parts.year || !parts.hour || !parts.minute || !parts.dayPeriod) return '—';
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} ${parts.dayPeriod.toLowerCase()}`;
}

async function requestLeaderboard() {
  const response = await fetch(LEADERBOARD_URL, {
    method: 'GET',
    headers: leaderboardRequestHeaders(),
    cache: 'no-store'
  });
  if (!response.ok) throw new Error(`Leaderboard request failed (HTTP ${response.status}).`);
  return normalizeLeaderboardResponse(await response.json());
}

let leaderboardRefreshId = 0;
async function refreshLeaderboard() {
  const refreshId = ++leaderboardRefreshId;
  leaderboardStatus.textContent = 'Loading leaderboard…';
  try {
    const records = await requestLeaderboard();
    if (refreshId !== leaderboardRefreshId) return true;
    leaderboardRows.replaceChildren();
    if (!records.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 5;
      cell.textContent = 'No scores yet. Be the first catcher!';
      row.append(cell);
      leaderboardRows.append(row);
    } else {
      records.forEach((record, index) => {
        const row = document.createElement('tr');
        const values = [
          String(index + 1), record.player_name, String(record.score), String(record.level),
          formatLeaderboardTimestamp(record.created_at)
        ];
        for (const value of values) {
          const cell = document.createElement('td');
          cell.textContent = value;
          row.append(cell);
        }
        leaderboardRows.append(row);
      });
    }
    leaderboardStatus.textContent = 'Scores are ranked by score, then newest submission.';
    return true;
  } catch (error) {
    if (refreshId === leaderboardRefreshId) {
      leaderboardStatus.textContent = `Leaderboard unavailable: ${error.message}`;
      leaderboardRows.replaceChildren();
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 5;
      cell.textContent = 'Could not load scores. Check your connection and try again.';
      row.append(cell);
      leaderboardRows.append(row);
    }
    return false;
  }
}

async function checkLeaderboardQualification(runToken) {
  leaderboardRunStatus.hidden = false;
  leaderboardRunStatus.textContent = 'Checking whether your score qualifies for the Top 10…';
  leaderboardNameForm.hidden = true;
  leaderboardConfirmDialog.hidden = true;
  leaderboardRetryButton.hidden = true;
  try {
    const records = await requestLeaderboard();
    if (runToken !== leaderboardRunToken) return;
    // A new submission has the latest timestamp, so equal existing scores rank below it.
    const provisionalRank = records.filter(record => record.score > completedRunScore).length + 1;
    if (provisionalRank <= 10) {
      leaderboardConfirmScore.textContent = String(completedRunScore);
      leaderboardConfirmLevel.textContent = String(completedRunLevel);
      leaderboardConfirmRank.textContent = `#${provisionalRank}`;
      leaderboardRunStatus.textContent = 'Your score qualifies for the Top 10.';
      leaderboardConfirmDialog.hidden = false;
      leaderboardConfirmYes.focus();
    } else {
      leaderboardRunStatus.textContent = 'Your score did not make the Top 10 this time.';
    }
  } catch (error) {
    if (runToken !== leaderboardRunToken) return;
    leaderboardRunStatus.textContent = `Could not check leaderboard eligibility: ${error.message}`;
    leaderboardRetryButton.hidden = false;
  }
}

function proceedToLeaderboardNameEntry() {
  if (scoreSubmittedForRun || submissionInProgress) return;
  leaderboardConfirmDialog.hidden = true;
  leaderboardNameForm.hidden = false;
  leaderboardRunStatus.textContent = 'Enter a name with 1–20 characters to submit your score.';
  leaderboardPlayerName.focus();
}

function skipLeaderboardSubmission() {
  leaderboardConfirmDialog.hidden = true;
  leaderboardNameForm.hidden = true;
  leaderboardRunStatus.textContent = 'Submission skipped. Your final game result is still shown above.';
}

function beginLeaderboardQualification() {
  completedRunScore = score;
  completedRunLevel = level;
  scoreSubmittedForRun = false;
  const runToken = ++leaderboardRunToken;
  checkLeaderboardQualification(runToken);
}

function sanitizePlayerName(rawName) {
  return rawName.normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/[^\p{L}\p{M}\p{N} ._'’-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function submitLeaderboardScore(event) {
  event.preventDefault();
  if (submissionInProgress || scoreSubmittedForRun) return;
  const playerName = sanitizePlayerName(leaderboardPlayerName.value);
  if (!playerName || Array.from(playerName).length > 20) {
    leaderboardRunStatus.textContent = 'Enter a name with 1–20 letters, numbers, spaces, apostrophes, or hyphens.';
    leaderboardPlayerName.focus();
    return;
  }

  const runToken = leaderboardRunToken;
  submissionInProgress = true;
  leaderboardSubmitButton.disabled = true;
  leaderboardRunStatus.textContent = 'Submitting your score…';
  try {
    const response = await fetch(SUBMIT_SCORE_URL, {
      method: 'POST',
      headers: leaderboardRequestHeaders(true),
      body: JSON.stringify({
        player_name: playerName,
        score: completedRunScore,
        level: completedRunLevel
      })
    });
    if (!response.ok) throw new Error(`Score submission failed (HTTP ${response.status}).`);
    if (runToken === leaderboardRunToken) {
      scoreSubmittedForRun = true;
      leaderboardNameForm.hidden = true;
      leaderboardRunStatus.textContent = 'Score submitted. Refreshing the leaderboard…';
    }
    const refreshed = await refreshLeaderboard();
    if (runToken === leaderboardRunToken) {
      leaderboardRunStatus.textContent = refreshed
        ? 'Score submitted and leaderboard refreshed.'
        : 'Score submitted, but the leaderboard could not refresh. Reload the page to check it.';
    }
  } catch (error) {
    if (runToken === leaderboardRunToken) {
      leaderboardRunStatus.textContent = `Could not submit your score: ${error.message}`;
    }
  } finally {
    submissionInProgress = false;
    leaderboardSubmitButton.disabled = false;
  }
}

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
  if (soundEnabled && running && !manuallyPaused && !transitionPaused) startBackgroundMusic();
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
  levelDisplay.textContent = `${String(level).padStart(2, '0')} / 10`;
  livesDisplay.textContent = '❤️'.repeat(lives) + '🖤'.repeat(3 - lives);
  livesDisplay.setAttribute('aria-label', `${lives} ${lives === 1 ? 'life' : 'lives'} remaining`);
}

function spawnObject() {
  const difficulty = getDifficulty();
  const roll = Math.random();
  const protectionActive = bombProtectionRemaining > 0;
  const isDoubleBomb = !protectionActive && roll < difficulty.doubleBombProbability;
  const singleBombLimit = difficulty.doubleBombProbability +
    difficulty.bombProbability - 2 * difficulty.doubleBombProbability;
  const isBomb = !protectionActive && (isDoubleBomb || roll < singleBombLimit);
  const isTargetedBomb = isBomb && level >= 4 && stationaryTime >= CAMPING_THRESHOLD_SECONDS &&
    Math.random() < targetedBombChanceByLevel[level - 1];

  function addObject(type, x, targeted = false) {
    const isBombObject = type === 'bomb';
    objects.push({
      type,
      x,
      targeted,
      y: -20,
      size: isBombObject ? 15 : 14 + Math.random() * 4,
      speed: (125 + Math.random() * 80 + Math.min(score * 0.7, 100)) * difficulty.speedMultiplier,
      color: ['#ffe17a', '#76edff', '#ff9fda', '#c5a2ff'][Math.floor(Math.random() * 4)],
      twinklePhase: Math.random() * Math.PI * 2,
      twinkleSpeed: 3 + Math.random() * 4
    });
  }

  if (!isBomb) {
    addObject('star', 18 + Math.random() * Math.max(1, width - 36));
    return;
  }

  const minX = 18;
  const maxX = Math.max(minX, width - 18);
  const firstX = isTargetedBomb
    ? Math.max(minX, Math.min(maxX, basket.x + basket.width / 2))
    : minX + Math.random() * Math.max(1, maxX - minX);
  addObject('bomb', firstX, isTargetedBomb);
  if (isDoubleBomb) {
    // Pick the second bomb at least 48 px away, keeping both inside the canvas.
    const gap = 48 + Math.random() * 20;
    const canPlaceRight = firstX + gap <= maxX;
    const canPlaceLeft = firstX - gap >= minX;
    let secondX;
    if (canPlaceRight && canPlaceLeft) secondX = Math.random() < 0.5 ? firstX + gap : firstX - gap;
    else if (canPlaceRight) secondX = firstX + gap;
    else if (canPlaceLeft) secondX = firstX - gap;
    else secondX = Math.max(minX, Math.min(maxX, firstX + gap));
    addObject('bomb', secondX);
  }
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
    if (running && !manuallyPaused && !transitionPaused) animationId = requestAnimationFrame(gameLoop);
  }, 600);
}

function finishGame() {
  running = false;
  manuallyPaused = false;
  impactPaused = false;
  transitionPaused = false;
  clearTimeout(impactTimer);
  stopBackgroundMusic();
  pauseButton.disabled = true;
  pauseButton.textContent = 'PAUSE';
  pauseButton.setAttribute('aria-label', 'Pause game');
  overlay.classList.remove('hidden');
  levelTransitionActions.hidden = true;
  testLevelControl.hidden = !testMode;
  startButton.hidden = false;
  overlayTitle.textContent = 'Out of lives!';
  overlayMessage.textContent = `You caught ${score / 10} ${score === 10 ? 'star' : 'stars'} and scored ${score} points. Ready for another round?`;
  beginLeaderboardQualification();
  startButton.textContent = 'Play Again  →';
}

function finishVictory() {
  running = false;
  manuallyPaused = false;
  impactPaused = false;
  transitionPaused = false;
  clearTimeout(impactTimer);
  stopBackgroundMusic();
  pauseButton.disabled = true;
  pauseButton.textContent = 'PAUSE';
  pauseButton.setAttribute('aria-label', 'Pause game');
  overlay.classList.remove('hidden');
  levelTransitionActions.hidden = true;
  testLevelControl.hidden = !testMode;
  startButton.hidden = false;
  overlayTitle.textContent = 'Level 10 Complete!';
  overlayMessage.textContent = `You scored ${score} points and completed all 10 levels. Ready for another round?`;
  beginLeaderboardQualification();
  startButton.textContent = 'Play Again';
}

function showLevelTransition(completedLevel) {
  transitionPaused = true;
  cancelAnimationFrame(animationId);
  keys.left = false;
  keys.right = false;
  backgroundMusic.pause();
  testLevelControl.hidden = true;
  levelTransitionActions.hidden = false;
  startButton.hidden = true;
  overlayTitle.textContent = `Level ${completedLevel} Completed!`;
  overlayMessage.textContent = `Are you ready for Level ${completedLevel + 1}?`;
  overlay.classList.remove('hidden');
}

function continueToNextLevel() {
  if (!running || !transitionPaused) return;
  objects = objects.filter(item => item.type !== 'bomb');
  bombProtectionRemaining = 3;
  transitionPaused = false;
  levelTransitionActions.hidden = true;
  startButton.hidden = false;
  overlay.classList.add('hidden');
  startBackgroundMusic();
  if (!impactPaused && !manuallyPaused) {
    lastTime = performance.now();
    animationId = requestAnimationFrame(gameLoop);
  }
}

// The game loop moves objects, checks catches, then redraws the scene.
function gameLoop(time) {
  if (!running || manuallyPaused || impactPaused || transitionPaused) return;
  const delta = Math.min((time - lastTime) / 1000, 0.05);
  lastTime = time;
  bombProtectionRemaining = Math.max(0, bombProtectionRemaining - delta);

  if (keys.left) basket.x -= basket.speed * delta;
  if (keys.right) basket.x += basket.speed * delta;
  basket.x = Math.max(0, Math.min(width - basket.width, basket.x));
  if (Math.abs(basket.x - lastBasketX) >= BASKET_MOVEMENT_THRESHOLD) {
    stationaryTime = 0;
    lastBasketX = basket.x;
  } else if (level >= 4) {
    stationaryTime += delta;
  } else {
    stationaryTime = 0;
  }

  spawnTimer += delta;
  if (spawnTimer > getDifficulty().spawnInterval) { spawnObject(); spawnTimer = 0; }

  const basketTop = height - 48;
  objects = objects.filter(item => {
    if (!running) return false;
    if (transitionPaused) return true;
    item.y += item.speed * delta;
    if (item.type === 'star') item.twinklePhase += item.twinkleSpeed * delta;
    const caught = item.y + item.size > basketTop && item.y - item.size < basketTop + basket.height &&
      item.x > basket.x && item.x < basket.x + basket.width;
    if (caught) {
      if (item.type === 'star') {
        const previousLevel = level;
        score += 10;
        updateLevelFromScore();
        playEffect(starSound);
        if (score >= 3000) finishVictory();
        else if (level > previousLevel) showLevelTransition(previousLevel);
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
  if (running && !impactPaused && !manuallyPaused && !transitionPaused) animationId = requestAnimationFrame(gameLoop);
}

function startGame() {
  leaderboardRunToken += 1;
  leaderboardRunStatus.hidden = true;
  leaderboardNameForm.hidden = true;
  leaderboardConfirmDialog.hidden = true;
  leaderboardRetryButton.hidden = true;
  cancelAnimationFrame(animationId);
  clearTimeout(impactTimer);
  playArea.classList.remove('impact');
  impactPaused = false;
  transitionPaused = false;
  manuallyPaused = false;
  level = testMode ? selectedTestLevel : 1;
  score = (level - 1) * 300;
  lives = 3;
  objects = [];
  spawnTimer = 0;
  basket.x = (width - basket.width) / 2;
  lastBasketX = basket.x;
  stationaryTime = 0;
  bombProtectionRemaining = 0;
  updateHud();
  pauseButton.disabled = false;
  pauseButton.textContent = 'PAUSE';
  pauseButton.setAttribute('aria-label', 'Pause game');
  overlay.classList.add('hidden');
  levelTransitionActions.hidden = true;
  testLevelControl.hidden = true;
  startButton.hidden = false;
  running = true;
  startBackgroundMusic(true);
  lastTime = performance.now();
  animationId = requestAnimationFrame(gameLoop);
}

function togglePause() {
  if (!running || transitionPaused) return;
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
  if (manuallyPaused || impactPaused || transitionPaused) return;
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
  if (running && (manuallyPaused || impactPaused || transitionPaused)) return;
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
levelYesButton.addEventListener('click', continueToNextLevel);
leaderboardNameForm.addEventListener('submit', submitLeaderboardScore);
leaderboardRetryButton.addEventListener('click', () => checkLeaderboardQualification(leaderboardRunToken));
leaderboardConfirmYes.addEventListener('click', proceedToLeaderboardNameEntry);
leaderboardConfirmNo.addEventListener('click', skipLeaderboardSubmission);
levelNoButton.addEventListener('click', () => {
  if (running && transitionPaused) {
    overlayMessage.textContent = 'No problem! Take your time. Click YES when you\'re ready.';
  }
});
testLevelSelect.addEventListener('change', () => {
  selectedTestLevel = Number(testLevelSelect.value);
});
window.addEventListener('resize', resizeCanvas);

testLevelControl.hidden = !testMode;
selectedTestLevel = Number(testLevelSelect.value);
updateHud();
resizeCanvas();
refreshLeaderboard();
