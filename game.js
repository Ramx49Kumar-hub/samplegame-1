const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const gameState = {
  isRunning: false,
  isPaused: false,
  lastTime: 0,
};

const inputState = {
  isSpaceDown: false,
  cooldown: 0,
  cooldownDuration: 0.15,
};

function findNearestObjectInRange(maxRange) {
  let nearestIndex = -1;
  let nearestDist = Infinity;

  for (let i = 0; i < incomingObjects.length; i++) {
    const obj = incomingObjects[i];
    const dist = Math.hypot(player.x - obj.x, player.y - obj.y);
    if (dist <= maxRange && dist < nearestDist) {
      nearestDist = dist;
      nearestIndex = i;
    }
  }

  return nearestIndex;
}

function activateBeatBreaker() {
  if (!gameState.isRunning || gameState.isPaused || levelState.phase === 'menu' || inputState.cooldown > 0) return;

  inputState.cooldown = inputState.cooldownDuration;

  if (levelState.phase === 'intro') {
    levelState.phase = 'playing';
    return;
  }

  if (levelState.phase === 'complete') {
    startLevel(2);
    return;
  }

  if (levelState.phase === 'victory') {
    startLevel(1);
    return;
  }

  if (levelState.phase === 'gameover') {
    startLevel(levelState.level);
    return;
  }

  const distFromBeat = Math.min(beatEngine.beatProgress, 1 - beatEngine.beatProgress);
  const isPerfect = distFromBeat <= 0.15;
  const isGood = distFromBeat <= 0.3;

  // Reject incorrect timing
  if (!isGood) {
    scoreState.missedBeats += 1;
    setPlayerState('miss', 0.2);
    triggerTimingFeedback('MISS', '#f43f5e');
    if (scoreState.missedBeats >= levelState.maxMissedBeats) {
      levelState.phase = 'gameover';
    }
    return;
  }

  // Destroy nearest object in range on matching beat
  const hitRange = ARENA.playerZoneRadius + 40;
  const targetIndex = findNearestObjectInRange(hitRange);

  if (targetIndex !== -1) {
    const target = incomingObjects[targetIndex];
    spawnHitEffect(target.x, target.y, isPerfect ? '#4ade80' : target.color);
    incomingObjects.splice(targetIndex, 1);
    collisionStats.destroyed += 1;

    if (isPerfect) {
      scoreState.score += scoreState.basePoints + scoreState.perfectBonus;
      scoreState.perfectHits += 1;
      playPerfectHitSound();
    } else {
      scoreState.score += scoreState.basePoints;
      scoreState.goodHits += 1;
      playDestroySound();
    }

    setPlayerState('hit', 0.2);
    triggerTimingFeedback(isPerfect ? 'PERFECT! +150' : 'GOOD! +100', isPerfect ? '#4ade80' : '#38bdf8');

    if (collisionStats.destroyed >= levelState.targetHits) {
      levelState.phase = levelState.level >= 2 ? 'victory' : 'complete';
    }
  } else {
    setPlayerState('active', 0.18);
    triggerTimingFeedback(isPerfect ? 'ON BEAT' : 'GOOD', '#38bdf8');
  }
}

function setupControls() {
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      initAudio();
      if (e.repeat || inputState.isSpaceDown) return;
      inputState.isSpaceDown = true;
      activateBeatBreaker();
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      togglePause();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      inputState.isSpaceDown = false;
    }
  });

  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      initAudio();
      activateBeatBreaker();
    }
  });

  const muteBtn = document.getElementById('muteBtn');
  if (muteBtn) {
    muteBtn.addEventListener('click', toggleMute);
  }

  const pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) {
    pauseBtn.addEventListener('click', togglePause);
  }

  const restartBtn = document.getElementById('restartBtn');
  if (restartBtn) {
    restartBtn.addEventListener('click', restartCurrentLevel);
  }

  const menuBtn = document.getElementById('menuBtn');
  if (menuBtn) {
    menuBtn.addEventListener('click', showMainMenu);
  }

  const startGameBtn = document.getElementById('startGameBtn');
  if (startGameBtn) {
    startGameBtn.addEventListener('click', () => {
      initAudio();
      startLevel(1);
    });
  }

  document.querySelectorAll('.level-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      initAudio();
      const lvl = Number(btn.dataset.level) || 1;
      startLevel(lvl);
    });
  });
}

function init() {
  gameState.isRunning = true;
  gameState.lastTime = performance.now();
  setupControls();
  requestAnimationFrame(gameLoop);
}

const audioSystem = {
  ctx: null,
  masterGain: null,
  isMuted: false,
};

function initAudio() {
  if (!audioSystem.ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audioSystem.ctx = new AudioCtx();
    audioSystem.masterGain = audioSystem.ctx.createGain();
    audioSystem.masterGain.gain.value = audioSystem.isMuted ? 0 : 0.35;
    audioSystem.masterGain.connect(audioSystem.ctx.destination);
  }
  if (audioSystem.ctx.state === 'suspended') {
    audioSystem.ctx.resume();
  }
}

function playTone(freq, duration, type = 'sine', volume = 0.3, endFreq = null) {
  if (!audioSystem.ctx || audioSystem.isMuted) return;
  const now = audioSystem.ctx.currentTime;
  const osc = audioSystem.ctx.createOscillator();
  const gain = audioSystem.ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }

  gain.gain.setValueAtTime(volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(audioSystem.masterGain);
  osc.start(now);
  osc.stop(now + duration);
}

function playBeatSound() {
  // Crisp beat click
  playTone(150, 0.08, 'triangle', 0.25, 60);
}

function playBackgroundRhythm(beatCount) {
  // 4-step bassline pattern synced to BPM
  const bassNotes = [65.41, 65.41, 82.41, 73.42];
  const note = bassNotes[beatCount % bassNotes.length];
  playTone(note, 0.22, 'sawtooth', 0.14);
}

function playDestroySound() {
  playTone(320, 0.12, 'square', 0.22, 120);
}

function playPerfectHitSound() {
  playTone(587.33, 0.14, 'sine', 0.28);
  setTimeout(() => playTone(880, 0.18, 'sine', 0.24), 45);
}

function toggleMute() {
  initAudio();
  audioSystem.isMuted = !audioSystem.isMuted;
  if (audioSystem.masterGain) {
    audioSystem.masterGain.gain.value = audioSystem.isMuted ? 0 : 0.35;
  }
  const muteBtn = document.getElementById('muteBtn');
  if (muteBtn) {
    muteBtn.textContent = audioSystem.isMuted ? '🔇 Sound: OFF' : '🔊 Sound: ON';
  }
}

const beatEngine = {
  bpm: 110,
  beatInterval: 60 / 110,
  elapsedTime: 0,
  beatCount: 0,
  beatProgress: 0,
  justBeat: false,
};

const timingFeedback = {
  text: '',
  color: '#4ade80',
  timer: 0,
  duration: 0.45,
};

function triggerTimingFeedback(text, color = '#4ade80') {
  timingFeedback.text = text;
  timingFeedback.color = color;
  timingFeedback.timer = timingFeedback.duration;
}

function updateBeatEngine(deltaTime) {
  beatEngine.elapsedTime += deltaTime;
  const totalBeats = beatEngine.elapsedTime / beatEngine.beatInterval;
  const currentBeat = Math.floor(totalBeats);

  beatEngine.justBeat = currentBeat > beatEngine.beatCount;
  if (beatEngine.justBeat) {
    beatEngine.beatCount = currentBeat;
    playBeatSound();
    playBackgroundRhythm(beatEngine.beatCount);
    if (beatEngine.beatCount % spawnConfig.beatsPerSpawn === 0) {
      triggerTimingFeedback('BEAT!', '#22d3ee');
    }
  }

  beatEngine.beatProgress = totalBeats - currentBeat;

  if (timingFeedback.timer > 0) {
    timingFeedback.timer = Math.max(0, timingFeedback.timer - deltaTime);
  }
}

const OBJECT_TYPES = [
  { shape: 'circle', color: '#22d3ee' },
  { shape: 'square', color: '#ec4899' },
  { shape: 'triangle', color: '#facc15' },
  { shape: 'diamond', color: '#a855f7' },
];

const incomingObjects = [];
const hitEffects = [];
const hazardWarnings = [];
const RHYTHM_SEQUENCES = ['crossfire', 'spiral', 'burst'];
const spawnConfig = {
  beatsPerSpawn: 2,
  speed: 90,
};

function spawnHazardWarning(x, y, color = '#f43f5e') {
  hazardWarnings.push({
    x,
    y,
    color,
    duration: 0.4,
    timer: 0.4,
  });
}

function updateHazardWarnings(deltaTime) {
  for (let i = hazardWarnings.length - 1; i >= 0; i--) {
    hazardWarnings[i].timer -= deltaTime;
    if (hazardWarnings[i].timer <= 0) {
      hazardWarnings.splice(i, 1);
    }
  }
}

function spawnHitEffect(x, y, color) {
  hitEffects.push({
    x,
    y,
    color,
    radius: 12,
    alpha: 1,
    duration: 0.35,
    timer: 0.35,
  });
}

function updateHitEffects(deltaTime) {
  for (let i = hitEffects.length - 1; i >= 0; i--) {
    const fx = hitEffects[i];
    fx.timer -= deltaTime;
    if (fx.timer <= 0) {
      hitEffects.splice(i, 1);
      continue;
    }
    const progress = 1 - fx.timer / fx.duration;
    fx.radius = 12 + progress * 34;
    fx.alpha = 1 - progress;
  }
}

const LEVEL_CONFIGS = {
  1: {
    bpm: 110,
    speed: 90,
    beatsPerSpawn: 2,
    targetHits: 8,
    title: 'LEVEL 1: RHYTHM BASICS',
  },
  2: {
    bpm: 128,
    speed: 130,
    beatsPerSpawn: 1,
    targetHits: 14,
    title: 'LEVEL 2: HAZARD SURGE',
  },
};

function spawnIncomingObject(speedMultiplier = 1, forcedEdge = null) {
  const type = OBJECT_TYPES[Math.floor(Math.random() * OBJECT_TYPES.length)];
  const pad = ARENA.padding;
  const edge = forcedEdge !== null ? forcedEdge : Math.floor(Math.random() * 4);

  let x = 0;
  let y = 0;
  if (edge === 0) {
    x = pad + Math.random() * (canvas.width - pad * 2);
    y = pad;
  } else if (edge === 1) {
    x = canvas.width - pad;
    y = pad + Math.random() * (canvas.height - pad * 2);
  } else if (edge === 2) {
    x = pad + Math.random() * (canvas.width - pad * 2);
    y = canvas.height - pad;
  } else {
    x = pad;
    y = pad + Math.random() * (canvas.height - pad * 2);
  }

  const dx = player.x - x;
  const dy = player.y - y;
  const dist = Math.hypot(dx, dy) || 1;
  const progressiveScale = 1 + (collisionStats.destroyed / Math.max(1, levelState.targetHits)) * 0.25;
  const speed = spawnConfig.speed * speedMultiplier * progressiveScale;

  spawnHazardWarning(x, y, type.color);

  incomingObjects.push({
    x,
    y,
    vx: (dx / dist) * speed,
    vy: (dy / dist) * speed,
    size: 14,
    shape: type.shape,
    color: type.color,
    rotation: 0,
  });
}

const collisionStats = {
  destroyed: 0,
  reachedPlayer: 0,
};

const levelState = {
  level: 1,
  phase: 'menu', // 'menu' | 'intro' | 'playing' | 'complete' | 'victory' | 'gameover'
  targetHits: 8,
  maxMissedBeats: 5,
};

function showMainMenu() {
  gameState.isPaused = false;
  levelState.phase = 'menu';
  const menu = document.getElementById('mainMenu');
  if (menu) menu.classList.remove('hidden');
  updatePauseButton();
}

function hideMainMenu() {
  const menu = document.getElementById('mainMenu');
  if (menu) menu.classList.add('hidden');
}

function updatePauseButton() {
  const pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) {
    pauseBtn.textContent = gameState.isPaused ? '▶ Resume' : '⏸ Pause';
  }
}

function togglePause() {
  if (levelState.phase !== 'playing') return;
  gameState.isPaused = !gameState.isPaused;
  updatePauseButton();
}

function restartCurrentLevel() {
  hideMainMenu();
  gameState.isPaused = false;
  updatePauseButton();
  startLevel(levelState.level);
}

function startLevel(levelNumber) {
  hideMainMenu();
  gameState.isPaused = false;
  updatePauseButton();
  const cfg = LEVEL_CONFIGS[levelNumber] || LEVEL_CONFIGS[1];
  levelState.level = levelNumber;
  levelState.targetHits = cfg.targetHits;
  beatEngine.bpm = cfg.bpm;
  beatEngine.beatInterval = 60 / cfg.bpm;
  spawnConfig.speed = cfg.speed;
  spawnConfig.beatsPerSpawn = cfg.beatsPerSpawn;

  incomingObjects.length = 0;
  hitEffects.length = 0;
  hazardWarnings.length = 0;
  beatEngine.elapsedTime = 0;
  beatEngine.beatCount = 0;
  beatEngine.beatProgress = 0;
  beatEngine.justBeat = false;
  collisionStats.destroyed = 0;
  collisionStats.reachedPlayer = 0;
  scoreState.score = 0;
  scoreState.perfectHits = 0;
  scoreState.goodHits = 0;
  scoreState.missedBeats = 0;
  levelState.phase = 'playing';
}

function formatTime(seconds) {
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const scoreState = {
  score: 0,
  perfectHits: 0,
  goodHits: 0,
  missedBeats: 0,
  basePoints: 100,
  perfectBonus: 50,
};

function checkCircleCollision(x1, y1, r1, x2, y2, r2) {
  return Math.hypot(x2 - x1, y2 - y1) <= r1 + r2;
}

function updateIncomingObjects(deltaTime) {
  if (beatEngine.justBeat) {
    if (levelState.level === 1) {
      if (beatEngine.beatCount % spawnConfig.beatsPerSpawn === 0) {
        spawnIncomingObject(1);
      }
    } else {
      // Level 2+: cycle through different rhythm sequences & object patterns
      const seq = RHYTHM_SEQUENCES[Math.floor(beatEngine.beatCount / 8) % RHYTHM_SEQUENCES.length];
      const beatMod = beatEngine.beatCount % 4;

      if (seq === 'crossfire') {
        if (beatMod === 0) {
          const edge = Math.floor(Math.random() * 4);
          spawnIncomingObject(1.15, edge);
          spawnIncomingObject(0.85, (edge + 2) % 4);
        } else if (beatMod === 2) {
          spawnIncomingObject(1.3);
        }
      } else if (seq === 'spiral') {
        const edge = beatEngine.beatCount % 4;
        spawnIncomingObject(1.1, edge);
      } else if (seq === 'burst') {
        if (beatMod === 0 || beatMod === 1) {
          spawnIncomingObject(1.25);
        }
      }
    }
  }

  for (let i = incomingObjects.length - 1; i >= 0; i--) {
    const obj = incomingObjects[i];
    obj.x += obj.vx * deltaTime;
    obj.y += obj.vy * deltaTime;
    obj.rotation += deltaTime * 2.5;

    if (checkCircleCollision(player.x, player.y, player.baseRadius, obj.x, obj.y, obj.size * 0.75)) {
      incomingObjects.splice(i, 1);
      collisionStats.reachedPlayer += 1;
      scoreState.missedBeats += 1;
      setPlayerState('miss', 0.2);
      triggerTimingFeedback('MISSED!', '#f43f5e');
      if (scoreState.missedBeats >= levelState.maxMissedBeats) {
        levelState.phase = 'gameover';
      }
    }
  }
}

function update(deltaTime) {
  if (gameState.isPaused || levelState.phase === 'menu') return;

  if (inputState.cooldown > 0) {
    inputState.cooldown = Math.max(0, inputState.cooldown - deltaTime);
  }
  if (levelState.phase === 'playing') {
    updateBeatEngine(deltaTime);
    updateIncomingObjects(deltaTime);
  }
  updateHitEffects(deltaTime);
  updateHazardWarnings(deltaTime);
  updatePlayer(deltaTime);
}

const ARENA = {
  padding: 24,
  gridSize: 40,
  centerX: canvas.width / 2,
  centerY: canvas.height / 2,
  playerZoneRadius: 72,
};

const PLAYER_STATES = {
  idle: { color: '#22d3ee', core: '#e0f2fe', glow: 'rgba(34, 211, 238, 0.45)' },
  active: { color: '#38bdf8', core: '#ffffff', glow: 'rgba(56, 189, 248, 0.7)' },
  hit: { color: '#4ade80', core: '#dcfce7', glow: 'rgba(74, 222, 128, 0.75)' },
  miss: { color: '#f43f5e', core: '#ffe4e6', glow: 'rgba(244, 63, 94, 0.75)' },
};

const player = {
  x: ARENA.centerX,
  y: ARENA.centerY,
  baseRadius: 24,
  radius: 24,
  state: 'idle',
  stateTimer: 0,
  idleTime: 0,
};

function setPlayerState(state, duration = 0.2) {
  if (!PLAYER_STATES[state]) return;
  player.state = state;
  player.stateTimer = state === 'idle' ? 0 : duration;
}

function updatePlayer(deltaTime) {
  player.idleTime += deltaTime;

  if (player.state !== 'idle') {
    player.stateTimer -= deltaTime;
    if (player.stateTimer <= 0) {
      player.state = 'idle';
      player.stateTimer = 0;
    }
  }

  // Smoothly interpolate radius for fluid beat-pop animation
  const idlePulse = Math.sin(player.idleTime * 4) * 2.5;
  const stateBoost = player.state === 'hit' ? 6 : player.state === 'active' ? 3.5 : 0;
  const targetRadius = player.baseRadius + idlePulse + stateBoost;
  player.radius += (targetRadius - player.radius) * Math.min(1, deltaTime * 18);
}

const cachedBgGradient = ctx.createRadialGradient(
  ARENA.centerX,
  ARENA.centerY,
  40,
  ARENA.centerX,
  ARENA.centerY,
  canvas.width * 0.7
);
cachedBgGradient.addColorStop(0, '#131c36');
cachedBgGradient.addColorStop(1, '#070b16');

function drawBackground() {
  ctx.fillStyle = cachedBgGradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle rhythm beat-grid
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let x = ARENA.padding; x <= canvas.width - ARENA.padding; x += ARENA.gridSize) {
    ctx.beginPath();
    ctx.moveTo(x, ARENA.padding);
    ctx.lineTo(x, canvas.height - ARENA.padding);
    ctx.stroke();
  }
  for (let y = ARENA.padding; y <= canvas.height - ARENA.padding; y += ARENA.gridSize) {
    ctx.beginPath();
    ctx.moveTo(ARENA.padding, y);
    ctx.lineTo(canvas.width - ARENA.padding, y);
    ctx.stroke();
  }
}

function drawArenaBorders() {
  const x = ARENA.padding;
  const y = ARENA.padding;
  const w = canvas.width - ARENA.padding * 2;
  const h = canvas.height - ARENA.padding * 2;

  // Inner arena border
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  // Corner brackets
  const cornerLen = 18;
  ctx.strokeStyle = '#ec4899';
  ctx.lineWidth = 3;
  const corners = [
    [x, y, 1, 1],
    [x + w, y, -1, 1],
    [x, y + h, 1, -1],
    [x + w, y + h, -1, -1],
  ];

  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + cornerLen * dx, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + cornerLen * dy);
    ctx.stroke();
  }
}

function drawCentralPlayerArea() {
  const { centerX, centerY, playerZoneRadius } = ARENA;

  // Outer rhythm ring
  ctx.beginPath();
  ctx.arc(centerX, centerY, playerZoneRadius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.65)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Inner accent ring
  ctx.beginPath();
  ctx.arc(centerX, centerY, playerZoneRadius * 0.6, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(236, 72, 153, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Centercrosshair
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(centerX - 16, centerY);
  ctx.lineTo(centerX + 16, centerY);
  ctx.moveTo(centerX, centerY - 16);
  ctx.lineTo(centerX, centerY + 16);
  ctx.stroke();
}

function drawPlayer() {
  const palette = PLAYER_STATES[player.state] || PLAYER_STATES.idle;

  ctx.save();
  ctx.translate(player.x, player.y);

  // Outer glow ring
  ctx.beginPath();
  ctx.arc(0, 0, player.radius + 6, 0, Math.PI * 2);
  ctx.fillStyle = palette.glow;
  ctx.fill();

  // Main beat-breaker body
  ctx.beginPath();
  ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
  ctx.fillStyle = palette.color;
  ctx.fill();

  // Inner core
  ctx.beginPath();
  ctx.arc(0, 0, player.radius * 0.45, 0, Math.PI * 2);
  ctx.fillStyle = palette.core;
  ctx.fill();

  ctx.restore();
}

function drawIncomingObjects() {
  const beatPulse = 1 + Math.sin(beatEngine.beatProgress * Math.PI) * 0.14;

  for (const obj of incomingObjects) {
    ctx.save();
    ctx.translate(obj.x, obj.y);
    ctx.rotate(obj.rotation);
    ctx.scale(beatPulse, beatPulse);
    ctx.fillStyle = obj.color;
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.5;

    const s = obj.size;
    ctx.beginPath();
    if (obj.shape === 'circle') {
      ctx.arc(0, 0, s * 0.75, 0, Math.PI * 2);
    } else if (obj.shape === 'square') {
      ctx.rect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
    } else if (obj.shape === 'triangle') {
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.87, s * 0.6);
      ctx.lineTo(-s * 0.87, s * 0.6);
      ctx.closePath();
    } else if (obj.shape === 'diamond') {
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.75, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.75, 0);
      ctx.closePath();
    }

    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawBeatIndicator() {
  const { centerX, centerY, playerZoneRadius } = ARENA;
  const isNextMatchingBeat = (beatEngine.beatCount + 1) % spawnConfig.beatsPerSpawn === 0;
  const pulse = Math.pow(1 - beatEngine.beatProgress, 2);
  const meterRadius = playerZoneRadius + 10 + pulse * 4;

  // Circular beat meter background track
  ctx.beginPath();
  ctx.arc(centerX, centerY, meterRadius, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Circular beat meter progress arc
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + beatEngine.beatProgress * Math.PI * 2;
  ctx.beginPath();
  ctx.arc(centerX, centerY, meterRadius, startAngle, endAngle);
  ctx.strokeStyle = isNextMatchingBeat ? '#ec4899' : '#22d3ee';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Next matching beat marker at 12 o'clock
  ctx.beginPath();
  ctx.arc(centerX, centerY - meterRadius, isNextMatchingBeat ? 5.5 : 3.5, 0, Math.PI * 2);
  ctx.fillStyle = isNextMatchingBeat ? '#facc15' : '#94a3b8';
  ctx.fill();

  // Contracting ring that hits the player zone on the beat
  const ringRadius = playerZoneRadius + (1 - beatEngine.beatProgress) * 48;
  const alpha = 0.15 + (1 - beatEngine.beatProgress) * 0.55;
  ctx.beginPath();
  ctx.arc(centerX, centerY, ringRadius, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(34, 211, 238, ${alpha.toFixed(2)})`;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Visual feedback for perfect timing
  if (timingFeedback.timer > 0) {
    const progress = 1 - timingFeedback.timer / timingFeedback.duration;
    const feedbackAlpha = 1 - progress;
    ctx.save();
    ctx.globalAlpha = feedbackAlpha;
    ctx.fillStyle = timingFeedback.color;
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(timingFeedback.text, centerX, centerY - playerZoneRadius - 22 - progress * 12);
    ctx.restore();
  }
}

function drawHUD() {
  const leftX = ARENA.padding + 14;
  const rightX = canvas.width - ARENA.padding - 14;
  const centerX = canvas.width / 2;
  const topY = ARENA.padding + 24;

  ctx.save();

  // Top-left: Level & BPM
  ctx.textAlign = 'left';
  ctx.fillStyle = '#22d3ee';
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText(`LEVEL ${levelState.level}`, leftX, topY);

  ctx.fillStyle = 'rgba(148, 163, 184, 0.9)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`BPM: ${beatEngine.bpm}  |  BEAT: ${beatEngine.beatCount}`, leftX, topY + 20);

  // Top-center: Timer & Remaining Objects
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText(`TIME: ${formatTime(beatEngine.elapsedTime)}`, centerX, topY);

  ctx.fillStyle = '#facc15';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`OBJECTS: ${incomingObjects.length}`, centerX, topY + 20);

  // Top-right: Score & Missed
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.fillText(`SCORE: ${scoreState.score}`, rightX, topY);

  ctx.fillStyle = 'rgba(244, 63, 94, 0.9)';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(`MISSED: ${scoreState.missedBeats}`, rightX, topY + 20);

  ctx.restore();
}

function drawHazardWarnings() {
  for (const w of hazardWarnings) {
    const alpha = w.timer / w.duration;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = w.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(w.x, w.y, 14 + (1 - alpha) * 10, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', w.x, w.y);
    ctx.restore();
  }
}

function drawHitEffects() {
  for (const fx of hitEffects) {
    ctx.save();
    ctx.globalAlpha = fx.alpha;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, fx.radius, 0, Math.PI * 2);
    ctx.strokeStyle = fx.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }
}

function drawLevelOverlay() {
  if (levelState.phase === 'menu') return;

  if (gameState.isPaused) {
    ctx.save();
    ctx.fillStyle = 'rgba(7, 11, 22, 0.75)';
    ctx.fillRect(ARENA.padding, ARENA.padding, canvas.width - ARENA.padding * 2, canvas.height - ARENA.padding * 2);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#22d3ee';
    ctx.font = '800 32px system-ui, sans-serif';
    ctx.fillText('PAUSED', canvas.width / 2, canvas.height / 2 - 10);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('Press P, ESC, or Resume to continue', canvas.width / 2, canvas.height / 2 + 24);
    ctx.restore();
    return;
  }
  if (levelState.phase === 'playing') {
    const hasTargetInRange = findNearestObjectInRange(ARENA.playerZoneRadius + 40) !== -1;
    const guidance = hasTargetInRange
      ? 'NOW! Press SPACE or CLICK on the beat!'
      : 'Wait for an object to approach the center ring...';

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = hasTargetInRange ? '#4ade80' : 'rgba(148, 163, 184, 0.9)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(
      `Goal: ${collisionStats.destroyed} / ${levelState.targetHits}  •  ${guidance}`,
      canvas.width / 2,
      canvas.height - ARENA.padding - 12
    );
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.fillStyle = 'rgba(7, 11, 22, 0.82)';
  ctx.fillRect(ARENA.padding, ARENA.padding, canvas.width - ARENA.padding * 2, canvas.height - ARENA.padding * 2);

  ctx.textAlign = 'center';
  const cx = canvas.width / 2;
  const cy = canvas.height / 2;

  if (levelState.phase === 'intro') {
    ctx.fillStyle = '#22d3ee';
    ctx.font = '800 28px system-ui, sans-serif';
    ctx.fillText('LEVEL 1: RHYTHM BASICS', cx, cy - 80);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '500 16px system-ui, sans-serif';
    ctx.fillText('1. Watch the circular beat meter around the center.', cx, cy - 30);
    ctx.fillText('2. Press SPACE or CLICK when the ring hits the beat.', cx, cy + 2);
    ctx.fillText(`3. Destroy ${levelState.targetHits} slow objects to complete Level 1.`, cx, cy + 34);

    ctx.fillStyle = '#facc15';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('Press SPACE or CLICK to Start', cx, cy + 90);
  } else if (levelState.phase === 'complete' || levelState.phase === 'victory' || levelState.phase === 'gameover') {
    const totalAttempts = scoreState.perfectHits + scoreState.goodHits + scoreState.missedBeats;
    const accuracy = totalAttempts > 0 ? Math.round(((scoreState.perfectHits + scoreState.goodHits) / totalAttempts) * 100) : 100;

    if (levelState.phase === 'victory') {
      ctx.fillStyle = '#facc15';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.fillText('VICTORY!', cx, cy - 82);
      ctx.fillStyle = '#4ade80';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText('You mastered the Beat Breaker!', cx, cy - 52);
    } else if (levelState.phase === 'gameover') {
      ctx.fillStyle = '#f43f5e';
      ctx.font = '800 34px system-ui, sans-serif';
      ctx.fillText('GAME OVER', cx, cy - 82);
      ctx.fillStyle = '#fda4af';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText(`Too many missed beats (${scoreState.missedBeats}/${levelState.maxMissedBeats})`, cx, cy - 52);
    } else {
      ctx.fillStyle = '#4ade80';
      ctx.font = '800 30px system-ui, sans-serif';
      ctx.fillText(`LEVEL ${levelState.level} COMPLETE!`, cx, cy - 82);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText('Great rhythm! Get ready for Hazard Surge.', cx, cy - 52);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillText(`Final Score: ${scoreState.score}`, cx, cy - 12);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '500 15px system-ui, sans-serif';
    ctx.fillText(`Accuracy: ${accuracy}%  •  Perfect: ${scoreState.perfectHits}  •  Good: ${scoreState.goodHits}  •  Missed: ${scoreState.missedBeats}`, cx, cy + 20);

    ctx.fillStyle = '#22d3ee';
    ctx.font = '700 16px system-ui, sans-serif';
    const prompt =
      levelState.phase === 'complete'
        ? 'Press SPACE or CLICK for Level 2'
        : levelState.phase === 'victory'
          ? 'Press SPACE or CLICK to Play Again'
          : 'Press SPACE or CLICK to Retry Level';
    ctx.fillText(prompt, cx, cy + 72);
  }

  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawBackground();
  drawArenaBorders();
  drawCentralPlayerArea();
  drawBeatIndicator();
  drawIncomingObjects();
  drawHazardWarnings();
  drawHitEffects();
  drawPlayer();
  drawHUD();
  drawLevelOverlay();
}

function gameLoop(timestamp) {
  if (!gameState.isRunning) return;

  // Clamp deltaTime to prevent huge jumps after tab-switching
  const deltaTime = Math.min(0.05, (timestamp - gameState.lastTime) / 1000);
  gameState.lastTime = timestamp;

  update(deltaTime);
  render();

  requestAnimationFrame(gameLoop);
}

window.addEventListener('DOMContentLoaded', init);
