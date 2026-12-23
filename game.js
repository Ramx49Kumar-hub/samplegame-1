const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const gameState = {
  isRunning: false,
  lastTime: 0,
};

function init() {
  gameState.isRunning = true;
  gameState.lastTime = performance.now();
  requestAnimationFrame(gameLoop);
}

function update(deltaTime) {
  // Game logic updates will go here
}

const ARENA = {
  padding: 24,
  gridSize: 40,
  centerX: canvas.width / 2,
  centerY: canvas.height / 2,
  playerZoneRadius: 72,
};

function drawBackground() {
  const bgGradient = ctx.createRadialGradient(
    ARENA.centerX,
    ARENA.centerY,
    40,
    ARENA.centerX,
    ARENA.centerY,
    canvas.width * 0.7
  );
  bgGradient.addColorStop(0, '#131c36');
  bgGradient.addColorStop(1, '#070b16');

  ctx.fillStyle = bgGradient;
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

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawBackground();
  drawArenaBorders();
  drawCentralPlayerArea();
}

function gameLoop(timestamp) {
  if (!gameState.isRunning) return;

  const deltaTime = (timestamp - gameState.lastTime) / 1000;
  gameState.lastTime = timestamp;

  update(deltaTime);
  render();

  requestAnimationFrame(gameLoop);
}

window.addEventListener('DOMContentLoaded', init);
