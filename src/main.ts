import './style.css';
import { TacticalAI } from './game/ai';
import { CARDS, MAX_ELIXIR, PLAYER_DECK } from './game/constants';
import { ClashEngine } from './game/engine';
import { CardId } from './game/types';
import { SoundEngine } from './render/audio';
import { ArenaScene } from './render/scene';

const engine = new ClashEngine();
const ai = new TacticalAI();
const sound = new SoundEngine();

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const worldOverlay = document.getElementById('world-overlay') as HTMLDivElement;
const scene = new ArenaScene(canvas, worldOverlay);

// HUD elements
const timerBox = document.getElementById('timer-box') as HTMLDivElement;
const timerLabel = document.getElementById('timer-label') as HTMLDivElement;
const timerValue = document.getElementById('timer-value') as HTMLDivElement;
const elixirMultBadge = document.getElementById('elixir-mult-badge') as HTMLDivElement;
const blueCrownsEl = document.getElementById('blue-crowns') as HTMLSpanElement;
const redCrownsEl = document.getElementById('red-crowns') as HTMLSpanElement;
const muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;

const centerBanner = document.getElementById('center-banner') as HTMLDivElement;
const countdownNum = document.getElementById('countdown-num') as HTMLDivElement;
const dragGhost = document.getElementById('drag-ghost') as HTMLDivElement;

const handSlotsEl = document.getElementById('hand-slots') as HTMLDivElement;
const nextCardEl = document.getElementById('next-card-el') as HTMLDivElement;
const elixirCountEl = document.getElementById('elixir-count') as HTMLSpanElement;
const elixirBarFill = document.getElementById('elixir-bar-fill') as HTMLDivElement;
const elixirRateTag = document.getElementById('elixir-rate-tag') as HTMLDivElement;

const startOverlay = document.getElementById('start-overlay') as HTMLDivElement;
const startDeckPreview = document.getElementById('start-deck-preview') as HTMLDivElement;
const startBattleBtn = document.getElementById('start-battle-btn') as HTMLButtonElement;

const endOverlay = document.getElementById('end-overlay') as HTMLDivElement;
const endResultTitle = document.getElementById('end-result-title') as HTMLHeadingElement;
const endResultSub = document.getElementById('end-result-sub') as HTMLDivElement;
const endBlueCrowns = document.getElementById('end-blue-crowns') as HTMLDivElement;
const endRedCrowns = document.getElementById('end-red-crowns') as HTMLDivElement;
const endStatsGrid = document.getElementById('end-stats-grid') as HTMLDivElement;
const rematchBtn = document.getElementById('rematch-btn') as HTMLButtonElement;

// Interaction state
let selectedHandIndex: number | null = null;
let draggingHandIndex: number | null = null;
let hoverArenaPos: { x: number; y: number } | null = null;
let bannerTimeout: number | null = null;
let countdownTimeout: number | null = null;
let lastHandSignature = '';

// Populate start modal deck preview
function renderStartDeckPreview(): void {
  startDeckPreview.innerHTML = PLAYER_DECK.map((id) => {
    const c = CARDS[id];
    return `
      <div class="deck-mini-chip">
        <span class="e">${c.emoji}</span>
        <span class="n">${c.nameZh}</span>
        <span class="c">💧${c.cost}</span>
      </div>
    `;
  }).join('');
}

function buildCardInnerHTML(cardId: CardId, hotkey?: number): string {
  const c = CARDS[cardId];
  return `
    <div class="card-cost"><span>${c.cost}</span></div>
    ${hotkey ? `<div class="card-hotkey">${hotkey}</div>` : ''}
    <div class="card-art" style="background: linear-gradient(135deg, ${c.color}, ${c.accent})">${c.emoji}</div>
    <div class="card-name">${c.nameZh}</div>
  `;
}

function renderDeckUI(): void {
  const player = engine.players.blue;
  const sig = `${player.hand.join(',')}|${player.queue[0]}`;
  if (sig !== lastHandSignature) {
    lastHandSignature = sig;
    handSlotsEl.innerHTML = '';
    player.hand.forEach((cardId, idx) => {
      const c = CARDS[cardId];
      const btn = document.createElement('div');
      btn.className = `card-slot rarity-${c.rarity}`;
      btn.dataset.index = String(idx);
      btn.innerHTML = buildCardInnerHTML(cardId, idx + 1);
      btn.title = `${c.nameZh} (${c.cost}费) — ${c.description}`;

      btn.addEventListener('pointerdown', (ev) => {
        if (engine.phase !== 'playing' && engine.phase !== 'overtime') return;
        sound.unlock();
        if (player.elixir < c.cost) {
          sound.playError();
          return;
        }
        ev.preventDefault();
        selectedHandIndex = idx;
        draggingHandIndex = idx;
        sound.playCardSelect();
        updateDragGhost(cardId, ev.clientX, ev.clientY);
        updateCardStates();
      });

      handSlotsEl.appendChild(btn);
    });

    const nextId = player.queue[0];
    const nextCard = CARDS[nextId];
    nextCardEl.className = `card-slot mini rarity-${nextCard.rarity}`;
    nextCardEl.innerHTML = buildCardInnerHTML(nextId);
  }
  updateCardStates();
}

function updateCardStates(): void {
  const player = engine.players.blue;
  const children = Array.from(handSlotsEl.children) as HTMLDivElement[];
  children.forEach((el, idx) => {
    const cardId = player.hand[idx];
    const cost = CARDS[cardId].cost;
    const canAfford = player.elixir >= cost;
    el.classList.toggle('affordable', canAfford);
    el.classList.toggle('unaffordable', !canAfford);
    el.classList.toggle('selected', selectedHandIndex === idx);
  });
}

function updateDragGhost(cardId: CardId | null, clientX = 0, clientY = 0): void {
  if (!cardId) {
    dragGhost.classList.add('hidden');
    return;
  }
  const c = CARDS[cardId];
  dragGhost.innerHTML = `<div style="font-size:26px">${c.emoji}</div><div style="font-size:10px;font-weight:900">${c.nameZh}</div>`;
  dragGhost.style.left = `${clientX}px`;
  dragGhost.style.top = `${clientY}px`;
  dragGhost.classList.remove('hidden');
}

function showBanner(text: string, sub: string | undefined, tone: 'gold' | 'red' | 'purple'): void {
  centerBanner.className = `center-banner ${tone}`;
  centerBanner.innerHTML = `${text}${sub ? `<small>${sub}</small>` : ''}`;
  centerBanner.classList.remove('hidden');
  if (bannerTimeout) window.clearTimeout(bannerTimeout);
  bannerTimeout = window.setTimeout(() => {
    centerBanner.classList.add('hidden');
  }, 2100);
}

function showCountdown(val: number): void {
  countdownNum.textContent = String(val);
  countdownNum.classList.remove('hidden');
  countdownNum.style.animation = 'none';
  void countdownNum.offsetWidth;
  countdownNum.style.animation = '';
  if (countdownTimeout) window.clearTimeout(countdownTimeout);
  countdownTimeout = window.setTimeout(() => {
    countdownNum.classList.add('hidden');
  }, 850);
}

function showEndModal(winner: 'blue' | 'red' | 'draw', reason: string): void {
  const blue = engine.players.blue;
  const red = engine.players.red;

  endResultTitle.className = `end-result-title ${winner === 'blue' ? 'win' : winner === 'red' ? 'lose' : 'draw'}`;
  endResultTitle.textContent = winner === 'blue' ? 'VICTORY!' : winner === 'red' ? 'DEFEAT' : 'DRAW';
  endResultSub.textContent = reason;

  endBlueCrowns.textContent = `${blue.crowns} 👑`;
  endRedCrowns.textContent = `${red.crowns} 👑`;

  const earned = winner === 'blue' ? Math.max(1, blue.crowns) : 0;
  ['end-c1', 'end-c2', 'end-c3'].forEach((id, i) => {
    document.getElementById(id)!.classList.toggle('earned', i < earned);
  });

  const mins = Math.floor(engine.elapsed / 60);
  const secs = Math.floor(engine.elapsed % 60);
  endStatsGrid.innerHTML = `
    <div class="stat-tile"><div class="k">对战时长</div><div class="v">${mins}:${String(secs).padStart(2, '0')}</div></div>
    <div class="stat-tile"><div class="k">出牌次数</div><div class="v">${blue.cardsPlayed} 张</div></div>
    <div class="stat-tile"><div class="k">累计消耗圣水</div><div class="v">💧 ${blue.elixirSpent}</div></div>
    <div class="stat-tile"><div class="k">对皇家塔伤害</div><div class="v">${Math.round(blue.towerDamageDealt)}</div></div>
  `;

  endOverlay.classList.remove('hidden');
  sound.playVictory(winner === 'blue');
}

function updateHUD(): void {
  const blue = engine.players.blue;
  const red = engine.players.red;

  // Timer
  if (engine.phase === 'tiebreaker') {
    timerLabel.textContent = '决胜时刻';
    timerValue.textContent = 'HP↓';
    timerBox.classList.add('overtime');
  } else {
    const t = Math.ceil(engine.timeRemaining);
    const m = Math.floor(t / 60);
    const s = t % 60;
    timerLabel.textContent = engine.phase === 'overtime' ? '突然死亡加时' : '剩余时间';
    timerValue.textContent = `${m}:${String(s).padStart(2, '0')}`;
    timerBox.classList.toggle('overtime', engine.phase === 'overtime' || (engine.phase === 'playing' && t <= 10));
  }

  // Elixir multiplier badge
  if (engine.elixirMultiplier > 1) {
    elixirMultBadge.textContent = `${engine.elixirMultiplier}x 圣水`;
    elixirMultBadge.classList.remove('hidden');
  } else {
    elixirMultBadge.classList.add('hidden');
  }
  elixirRateTag.textContent = `${engine.elixirMultiplier}x`;

  // Crowns
  blueCrownsEl.textContent = String(blue.crowns);
  redCrownsEl.textContent = String(red.crowns);

  // Elixir bar
  const floored = Math.floor(blue.elixir);
  elixirCountEl.textContent = String(floored);
  elixirBarFill.style.width = `${(blue.elixir / MAX_ELIXIR) * 100}%`;
  elixirBarFill.classList.toggle('full', blue.elixir >= MAX_ELIXIR - 0.02);
}

// Pointer / Drag / Click Deployment
window.addEventListener('pointermove', (ev) => {
  const pos = scene.screenToArena(ev.clientX, ev.clientY);
  hoverArenaPos = pos;

  if (draggingHandIndex !== null) {
    const cardId = engine.players.blue.hand[draggingHandIndex];
    updateDragGhost(cardId, ev.clientX, ev.clientY);
  }
});

window.addEventListener('pointerup', (ev) => {
  if (draggingHandIndex !== null) {
    const pos = scene.screenToArena(ev.clientX, ev.clientY);
    if (pos) {
      const ok = engine.playCard('blue', draggingHandIndex, pos.x, pos.y);
      if (ok) {
        selectedHandIndex = null;
      } else {
        sound.playError();
      }
    }
    draggingHandIndex = null;
    updateDragGhost(null);
    updateCardStates();
  }
});

canvas.addEventListener('pointerdown', (ev) => {
  if (ev.button === 2) {
    selectedHandIndex = null;
    updateCardStates();
    return;
  }
  if (selectedHandIndex === null) return;
  const pos = scene.screenToArena(ev.clientX, ev.clientY);
  if (!pos) return;
  const ok = engine.playCard('blue', selectedHandIndex, pos.x, pos.y);
  if (ok) {
    selectedHandIndex = null;
    updateCardStates();
  } else {
    sound.playError();
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Keyboard shortcuts: 1-4 to select cards, Esc to cancel
window.addEventListener('keydown', (ev) => {
  if (engine.phase !== 'playing' && engine.phase !== 'overtime') return;
  if (ev.key >= '1' && ev.key <= '4') {
    const idx = Number(ev.key) - 1;
    const cardId = engine.players.blue.hand[idx];
    if (engine.players.blue.elixir >= CARDS[cardId].cost) {
      selectedHandIndex = selectedHandIndex === idx ? null : idx;
      sound.unlock();
      sound.playCardSelect();
      updateCardStates();
    } else {
      sound.playError();
    }
  } else if (ev.key === 'Escape') {
    selectedHandIndex = null;
    draggingHandIndex = null;
    updateDragGhost(null);
    updateCardStates();
  }
});

// Buttons
startBattleBtn.addEventListener('click', () => {
  sound.unlock();
  startOverlay.classList.add('hidden');
  engine.startMatch();
  sound.playBattleStart();
});

rematchBtn.addEventListener('click', () => {
  sound.unlock();
  endOverlay.classList.add('hidden');
  selectedHandIndex = null;
  draggingHandIndex = null;
  lastHandSignature = '';
  scene.clearDynamic();
  engine.reset();
  ai.reset();
  engine.startMatch();
  sound.playBattleStart();
});

muteBtn.addEventListener('click', () => {
  sound.unlock();
  const muted = sound.toggleMute();
  muteBtn.textContent = muted ? '🔇' : '🔊';
});

window.addEventListener('resize', () => scene.resize());

// Main 60Hz Fixed-Step Simulation + Render Loop
renderStartDeckPreview();
renderDeckUI();
updateHUD();

let lastTime = performance.now();
let accumulator = 0;
const FIXED_DT = 1 / 60;

function frame(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  accumulator += dt;
  while (accumulator >= FIXED_DT) {
    engine.step(FIXED_DT);
    ai.update(engine, FIXED_DT);
    accumulator -= FIXED_DT;
  }

  // Process engine events -> VFX + Sound + UI Banners
  const events = engine.drainEvents();
  for (const ev of events) {
    scene.handleEvent(ev);
    if (ev.type === 'deploy') {
      sound.playDeploy();
    } else if (ev.type === 'attack') {
      sound.playAttack(ev.cardId, ev.isCharge);
    } else if (ev.type === 'spell_impact') {
      sound.playSpellImpact(ev.cardId);
    } else if (ev.type === 'charge_start') {
      sound.playChargeHorn();
    } else if (ev.type === 'king_activated') {
      sound.playKingActivate();
    } else if (ev.type === 'tower_destroyed') {
      sound.playTowerDestroy();
    } else if (ev.type === 'banner') {
      showBanner(ev.text, ev.sub, ev.tone);
      sound.playBanner();
    } else if (ev.type === 'countdown') {
      showCountdown(ev.value);
      sound.playCountdown(ev.value);
    } else if (ev.type === 'match_end') {
      selectedHandIndex = null;
      draggingHandIndex = null;
      updateDragGhost(null);
      showEndModal(ev.winner, ev.reason);
    }
  }

  const activeIdx = draggingHandIndex ?? selectedHandIndex;
  const activeCardId = activeIdx !== null ? engine.players.blue.hand[activeIdx] : null;
  scene.updatePlacementPreview(engine, activeCardId, hoverArenaPos);

  renderDeckUI();
  updateHUD();
  scene.syncAndRender(engine, dt);

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
