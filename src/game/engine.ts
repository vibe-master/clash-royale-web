import {
  ARENA_H,
  ARENA_W,
  AI_DECK,
  BRIDGE_HALF_WIDTH,
  CARDS,
  CROWN_TOWER_SPELL_MULT,
  DOUBLE_ELIXIR_AT,
  ELIXIR_PERIOD_1X,
  ELIXIR_PERIOD_2X,
  ELIXIR_PERIOD_3X,
  KING_TOWER_STATS,
  LEFT_BRIDGE_X,
  MAX_ELIXIR,
  OVERTIME_SECONDS,
  PLAYER_DECK,
  PRINCESS_TOWER_STATS,
  REGULATION_SECONDS,
  RIGHT_BRIDGE_X,
  RIVER_BOTTOM,
  RIVER_CENTER,
  RIVER_TOP,
  START_ELIXIR,
  TOWER_POSITIONS,
  TRIPLE_ELIXIR_OT_AT,
} from './constants';
import {
  ActiveSpell,
  CardId,
  Entity,
  GameEvent,
  MatchPhase,
  PlayerState,
  Projectile,
  Team,
  TowerKind,
} from './types';

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class ClashEngine {
  public entities: Entity[] = [];
  public projectiles: Projectile[] = [];
  public spells: ActiveSpell[] = [];
  public events: GameEvent[] = [];

  public players: Record<Team, PlayerState>;
  public phase: MatchPhase = 'pregame';
  public timeRemaining: number = REGULATION_SECONDS;
  public elapsed: number = 0;
  public elixirMultiplier: 1 | 2 | 3 = 1;
  public winner: Team | 'draw' | null = null;
  public endReason: string = '';

  private nextId = 1;
  private lastCountdown = -1;
  private announced2x = false;
  private announced3x = false;

  constructor() {
    this.players = {
      blue: this.createPlayerState('blue', PLAYER_DECK),
      red: this.createPlayerState('red', AI_DECK),
    };
    this.initTowers();
  }

  public reset(): void {
    this.entities = [];
    this.projectiles = [];
    this.spells = [];
    this.events = [];
    this.nextId = 1;
    this.phase = 'pregame';
    this.timeRemaining = REGULATION_SECONDS;
    this.elapsed = 0;
    this.elixirMultiplier = 1;
    this.winner = null;
    this.endReason = '';
    this.lastCountdown = -1;
    this.announced2x = false;
    this.announced3x = false;
    this.players = {
      blue: this.createPlayerState('blue', PLAYER_DECK),
      red: this.createPlayerState('red', AI_DECK),
    };
    this.initTowers();
  }

  public startMatch(): void {
    if (this.phase !== 'pregame') return;
    this.phase = 'playing';
    this.emit({ type: 'banner', text: '对战开始！', sub: '祝你好运', tone: 'gold' });
  }

  private createPlayerState(team: Team, deck: CardId[]): PlayerState {
    const shuffled = shuffle(deck);
    return {
      team,
      elixir: START_ELIXIR,
      hand: shuffled.slice(0, 4),
      queue: shuffled.slice(4),
      crowns: 0,
      elixirSpent: 0,
      cardsPlayed: 0,
      towerDamageDealt: 0,
      unitsDefeated: 0,
    };
  }

  private initTowers(): void {
    (['blue', 'red'] as Team[]).forEach((team) => {
      const pos = TOWER_POSITIONS[team];
      this.spawnTower(team, 'princess_left', pos.princess_left.x, pos.princess_left.y);
      this.spawnTower(team, 'princess_right', pos.princess_right.x, pos.princess_right.y);
      this.spawnTower(team, 'king', pos.king.x, pos.king.y);
    });
  }

  private spawnTower(team: Team, towerKind: TowerKind, x: number, y: number): void {
    const isKing = towerKind === 'king';
    const stats = isKing ? KING_TOWER_STATS : PRINCESS_TOWER_STATS;
    this.entities.push({
      id: this.nextId++,
      team,
      cardId: isKing ? 'king_tower' : 'princess_tower',
      kind: 'tower',
      towerKind,
      x,
      y,
      z: 0,
      vx: 0,
      vy: 0,
      facing: team === 'blue' ? -Math.PI / 2 : Math.PI / 2,
      hp: stats.hp,
      maxHp: stats.hp,
      damage: stats.damage,
      hitSpeed: stats.hitSpeed,
      firstHitSpeed: 0.35,
      attackCooldown: 0,
      hasAttackedTarget: false,
      range: stats.range,
      sightRange: stats.range,
      speed: 0,
      radius: stats.radius,
      mass: 9999,
      layer: 'ground',
      targets: 'air_ground',
      splashRadius: 0,
      selfSplash: false,
      projectileSpeed: stats.projectileSpeed,
      projectileColor: team === 'blue' ? '#60a5fa' : '#f87171',
      deployRemaining: 0,
      deployTotal: 0,
      targetId: null,
      stunTimer: 0,
      hitFlash: 0,
      attackAnim: 0,
      walkPhase: 0,
      active: !isKing, // King Tower starts dormant!
      jumpRiver: false,
      jumpTimer: 0,
      jumpStartY: y,
      jumpEndY: y,
      canCharge: false,
      chargeMoved: 0,
      isCharging: false,
      chargeDistance: 0,
      chargeSpeedMult: 1,
      chargeDamageMult: 1,
      knockbackResist: true,
      dead: false,
    });
  }

  public drainEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  private emit(ev: GameEvent): void {
    this.events.push(ev);
  }

  public getTower(team: Team, kind: TowerKind): Entity | undefined {
    return this.entities.find((e) => !e.dead && e.kind === 'tower' && e.team === team && e.towerKind === kind);
  }

  public hasTower(team: Team, kind: TowerKind): boolean {
    return Boolean(this.getTower(team, kind));
  }

  /**
   * Authentic Clash Royale placement zone validation (including Enemy Pocket unlock!)
   */
  public isValidPlacement(team: Team, cardId: CardId, x: number, y: number): boolean {
    const card = CARDS[cardId];
    if (!card) return false;
    if (x < 0.7 || x > ARENA_W - 0.7 || y < 0.7 || y > ARENA_H - 0.7) return false;

    // Spells can be cast anywhere in the arena
    if (card.type === 'spell') return true;

    // Cannot place inside the river
    if (y > RIVER_TOP - 0.35 && y < RIVER_BOTTOM + 0.35) return false;

    // Cannot place directly on top of an existing tower or building
    for (const e of this.entities) {
      if (e.dead || (e.kind !== 'tower' && e.kind !== 'building')) continue;
      const dist = Math.hypot(e.x - x, e.y - y);
      if (dist < e.radius + (card.radius ?? 0.5) + 0.15) return false;
    }

    const enemy: Team = team === 'blue' ? 'red' : 'blue';
    const enemyLeftAlive = this.hasTower(enemy, 'princess_left');
    const enemyRightAlive = this.hasTower(enemy, 'princess_right');

    if (team === 'blue') {
      // Own half: y >= 17.35
      if (y >= RIVER_BOTTOM + 0.35) return true;
      // Enemy pocket unlocks if enemy princess tower is down (up to y >= 10.5 on that lane)
      if (!enemyLeftAlive && x <= ARENA_W / 2 && y >= 10.5 && y <= RIVER_TOP - 0.35) return true;
      if (!enemyRightAlive && x >= ARENA_W / 2 && y >= 10.5 && y <= RIVER_TOP - 0.35) return true;
      return false;
    } else {
      // Red own half: y <= 14.65
      if (y <= RIVER_TOP - 0.35) return true;
      if (!enemyLeftAlive && x <= ARENA_W / 2 && y <= 21.5 && y >= RIVER_BOTTOM + 0.35) return true;
      if (!enemyRightAlive && x >= ARENA_W / 2 && y <= 21.5 && y >= RIVER_BOTTOM + 0.35) return true;
      return false;
    }
  }

  public canPlayCard(team: Team, handIndex: number, x: number, y: number): boolean {
    if (this.phase !== 'playing' && this.phase !== 'overtime') return false;
    const player = this.players[team];
    const cardId = player.hand[handIndex];
    if (!cardId) return false;
    const card = CARDS[cardId];
    if (player.elixir < card.cost) return false;
    return this.isValidPlacement(team, cardId, x, y);
  }

  public playCard(team: Team, handIndex: number, x: number, y: number): boolean {
    if (!this.canPlayCard(team, handIndex, x, y)) return false;
    const player = this.players[team];
    const cardId = player.hand[handIndex];
    const card = CARDS[cardId];

    // Spend elixir
    player.elixir -= card.cost;
    player.elixirSpent += card.cost;
    player.cardsPlayed += 1;

    // Authentic 4-card cycle: draw queue[0] into slot, push played card to back of queue
    const nextCard = player.queue.shift()!;
    player.hand[handIndex] = nextCard;
    player.queue.push(cardId);

    // Execute card
    if (card.type === 'spell') {
      const kingPos = TOWER_POSITIONS[team].king;
      this.spells.push({
        id: this.nextId++,
        team,
        cardId,
        startX: kingPos.x,
        startY: kingPos.y,
        targetX: x,
        targetY: y,
        radius: card.spellRadius ?? 2.5,
        damage: card.spellDamage ?? 200,
        travelTime: card.spellTravelTime ?? 0.5,
        elapsed: 0,
        wavesTotal: card.spellWaves ?? 1,
        wavesFired: 0,
        waveInterval: card.spellWaveInterval ?? 0.2,
        stunDuration: card.stunDuration ?? 0,
        knockbackForce: card.knockbackForce ?? 0,
        done: false,
      });
    } else {
      const count = card.count ?? 1;
      const spread = card.spawnSpread ?? 0;
      for (let i = 0; i < count; i++) {
        let sx = x;
        let sy = y;
        if (count === 2) {
          sx += (i === 0 ? -1 : 1) * spread;
        } else if (count === 3) {
          const angle = (i / 3) * Math.PI * 2 + (team === 'blue' ? -Math.PI / 2 : Math.PI / 2);
          sx += Math.cos(angle) * spread;
          sy += Math.sin(angle) * spread;
        } else if (count > 3) {
          const ring = i < 4 ? 0.55 : 1.15;
          const idx = i < 4 ? i : i - 4;
          const total = i < 4 ? 4 : count - 4;
          const angle = (idx / total) * Math.PI * 2 + (i < 4 ? 0.4 : 0);
          sx += Math.cos(angle) * ring * (spread / 1.15);
          sy += Math.sin(angle) * ring * (spread / 1.15);
        }
        sx = Math.max(0.8, Math.min(ARENA_W - 0.8, sx));
        sy = Math.max(0.8, Math.min(ARENA_H - 0.8, sy));
        this.spawnUnit(team, cardId, sx, sy);
      }
    }

    this.emit({ type: 'deploy', team, cardId, x, y });
    return true;
  }

  private spawnUnit(team: Team, cardId: CardId, x: number, y: number): void {
    const card = CARDS[cardId];
    const isBuilding = card.type === 'building';
    const isAir = card.layer === 'air';
    const deploy = card.deployTime ?? 1.0;

    this.entities.push({
      id: this.nextId++,
      team,
      cardId,
      kind: isBuilding ? 'building' : 'troop',
      x,
      y,
      z: isAir ? 1.85 : 0,
      vx: 0,
      vy: 0,
      facing: team === 'blue' ? -Math.PI / 2 : Math.PI / 2,
      hp: card.hp ?? 500,
      maxHp: card.hp ?? 500,
      damage: card.damage ?? 100,
      hitSpeed: card.hitSpeed ?? 1.2,
      firstHitSpeed: card.firstHitSpeed ?? 0.5,
      attackCooldown: card.firstHitSpeed ?? 0.5,
      hasAttackedTarget: false,
      range: card.range ?? 1.2,
      sightRange: card.sightRange ?? 5.5,
      speed: card.speed ?? 1.8,
      radius: card.radius ?? 0.5,
      mass: card.mass ?? 5,
      layer: card.layer ?? 'ground',
      targets: card.targets ?? 'ground',
      splashRadius: card.splashRadius ?? 0,
      selfSplash: Boolean(card.selfSplash),
      projectileSpeed: card.projectileSpeed ?? 0,
      projectileColor: card.projectileColor ?? '#ffffff',
      deployRemaining: deploy,
      deployTotal: deploy,
      lifetime: card.lifetime,
      maxLifetime: card.lifetime,
      targetId: null,
      stunTimer: 0,
      hitFlash: 0,
      attackAnim: 0,
      walkPhase: Math.random() * Math.PI * 2,
      active: true,
      jumpRiver: Boolean(card.jumpRiver),
      jumpTimer: 0,
      jumpStartY: y,
      jumpEndY: y,
      canCharge: Boolean(card.canCharge),
      chargeMoved: 0,
      isCharging: false,
      chargeDistance: card.chargeDistance ?? 3.0,
      chargeSpeedMult: card.chargeSpeedMult ?? 1.85,
      chargeDamageMult: card.chargeDamageMult ?? 2.0,
      knockbackResist: Boolean(card.knockbackResist),
      dead: false,
    });
  }

  public step(dt: number): void {
    if (this.phase === 'pregame' || this.phase === 'ended') return;

    this.elapsed += dt;

    if (this.phase === 'tiebreaker') {
      this.stepTiebreaker(dt);
      return;
    }

    // 1. Timer & Elixir Multiplier
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    this.updateTimerAndPhases();

    // 2. Elixir Generation (1x / 2x / 3x)
    const period =
      this.elixirMultiplier === 3
        ? ELIXIR_PERIOD_3X
        : this.elixirMultiplier === 2
        ? ELIXIR_PERIOD_2X
        : ELIXIR_PERIOD_1X;
    const rate = 1 / period;
    this.players.blue.elixir = Math.min(MAX_ELIXIR, this.players.blue.elixir + rate * dt);
    this.players.red.elixir = Math.min(MAX_ELIXIR, this.players.red.elixir + rate * dt);

    // 3. Update Spells
    this.updateSpells(dt);

    // 4. Update Entities (deploy, stun, building decay, targeting, movement, combat)
    this.updateEntities(dt);

    // 5. Unit Collision & Mass Pushing
    this.resolveCollisions(dt);

    // 6. Update Projectiles
    this.updateProjectiles(dt);

    // 7. Cleanup dead entities
    this.cleanupDead();
  }

  private updateTimerAndPhases(): void {
    if (this.phase === 'playing') {
      if (this.timeRemaining <= DOUBLE_ELIXIR_AT && !this.announced2x) {
        this.announced2x = true;
        this.elixirMultiplier = 2;
        this.emit({ type: 'banner', text: '2x 双倍圣水！', sub: '最后 60 秒', tone: 'purple' });
      }
      if (this.timeRemaining <= 10.05 && this.timeRemaining > 0.05) {
        const sec = Math.ceil(this.timeRemaining);
        if (sec !== this.lastCountdown && sec <= 10 && sec >= 1) {
          this.lastCountdown = sec;
          this.emit({ type: 'countdown', value: sec });
        }
      }
      if (this.timeRemaining <= 0) {
        if (this.players.blue.crowns > this.players.red.crowns) {
          this.endMatch('blue', '时间到 — 皇冠数领先获胜！');
        } else if (this.players.red.crowns > this.players.blue.crowns) {
          this.endMatch('red', '时间到 — 对手皇冠数领先');
        } else {
          // Sudden Death Overtime!
          this.phase = 'overtime';
          this.timeRemaining = OVERTIME_SECONDS;
          this.elixirMultiplier = 2;
          this.lastCountdown = -1;
          this.emit({ type: 'banner', text: '突然死亡加时赛！', sub: '先摧毁一座皇家塔即获胜', tone: 'red' });
        }
      }
    } else if (this.phase === 'overtime') {
      if (this.timeRemaining <= TRIPLE_ELIXIR_OT_AT && !this.announced3x) {
        this.announced3x = true;
        this.elixirMultiplier = 3;
        this.emit({ type: 'banner', text: '3x 三倍圣水！', sub: '终极决战', tone: 'purple' });
      }
      if (this.timeRemaining <= 10.05 && this.timeRemaining > 0.05) {
        const sec = Math.ceil(this.timeRemaining);
        if (sec !== this.lastCountdown && sec <= 10 && sec >= 1) {
          this.lastCountdown = sec;
          this.emit({ type: 'countdown', value: sec });
        }
      }
      if (this.timeRemaining <= 0) {
        // Enter official Clash Royale Tiebreaker!
        this.phase = 'tiebreaker';
        this.emit({ type: 'banner', text: '决胜时刻！', sub: '所有皇家塔同步掉血', tone: 'red' });
      }
    }
  }

  private stepTiebreaker(dt: number): void {
    const drainPerSec = 380;
    const towers = this.entities.filter((e) => !e.dead && e.kind === 'tower');
    let blueFell = false;
    let redFell = false;
    for (const t of towers) {
      t.hp -= drainPerSec * dt;
      t.hitFlash = 0.15;
      if (t.hp <= 0) {
        t.hp = 0;
        t.dead = true;
        if (t.team === 'blue') blueFell = true;
        else redFell = true;
        this.emit({ type: 'tower_destroyed', team: t.team, towerKind: t.towerKind!, x: t.x, y: t.y });
      }
    }
    if (blueFell && redFell) {
      this.endMatch('draw', '决胜时刻双方皇家塔同时倒塌 — 平局！');
    } else if (redFell) {
      this.players.blue.crowns = Math.min(3, this.players.blue.crowns + 1);
      this.endMatch('blue', '决胜时刻获胜！');
    } else if (blueFell) {
      this.players.red.crowns = Math.min(3, this.players.red.crowns + 1);
      this.endMatch('red', '决胜时刻惜败');
    }
  }

  private updateSpells(dt: number): void {
    for (const s of this.spells) {
      if (s.done) continue;
      s.elapsed += dt;
      if (s.elapsed >= s.travelTime) {
        const timeSinceImpact = s.elapsed - s.travelTime;
        const targetWaves = Math.min(s.wavesTotal, Math.floor(timeSinceImpact / s.waveInterval) + 1);
        while (s.wavesFired < targetWaves) {
          s.wavesFired++;
          this.applySpellWave(s, s.wavesFired);
        }
        if (s.wavesFired >= s.wavesTotal) {
          s.done = true;
        }
      }
    }
    this.spells = this.spells.filter((s) => !s.done);
  }

  private applySpellWave(s: ActiveSpell, wave: number): void {
    this.emit({
      type: 'spell_impact',
      cardId: s.cardId,
      x: s.targetX,
      y: s.targetY,
      radius: s.radius,
      team: s.team,
      wave,
    });

    for (const e of this.entities) {
      if (e.dead || e.team === s.team) continue;
      const dist = Math.hypot(e.x - s.targetX, e.y - s.targetY);
      if (dist <= s.radius + e.radius * 0.65) {
        const isTower = e.kind === 'tower';
        const dmg = Math.round(isTower ? s.damage * CROWN_TOWER_SPELL_MULT : s.damage);
        this.applyDamage(e, dmg, s.team);

        if (s.stunDuration > 0) {
          e.stunTimer = Math.max(e.stunTimer, s.stunDuration);
          e.attackCooldown = e.firstHitSpeed;
          e.targetId = null; // Zap forces retargeting!
          e.hasAttackedTarget = false;
          if (e.isCharging) {
            e.isCharging = false;
            e.chargeMoved = 0;
          }
        }

        if (s.knockbackForce > 0 && e.kind === 'troop' && !e.knockbackResist) {
          const dx = e.x - s.targetX;
          const dy = e.y - s.targetY;
          const len = Math.hypot(dx, dy) || 1;
          e.x = Math.max(0.7, Math.min(ARENA_W - 0.7, e.x + (dx / len) * s.knockbackForce));
          e.y = Math.max(0.7, Math.min(ARENA_H - 0.7, e.y + (dy / len) * s.knockbackForce));
        }
      }
    }
  }

  private updateEntities(dt: number): void {
    for (const e of this.entities) {
      if (e.dead) continue;

      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.attackAnim > 0) e.attackAnim = Math.max(0, e.attackAnim - dt);

      // Building lifetime decay
      if (e.kind === 'building' && e.lifetime !== undefined && e.maxLifetime) {
        e.lifetime -= dt;
        const decayDmg = (e.maxHp / e.maxLifetime) * dt;
        e.hp -= decayDmg;
        if (e.hp <= 0 || e.lifetime <= 0) {
          e.hp = 0;
          e.dead = true;
          continue;
        }
      }

      // Deploy timer
      if (e.deployRemaining > 0) {
        e.deployRemaining = Math.max(0, e.deployRemaining - dt);
        continue;
      }

      // Dormant King Tower
      if (e.kind === 'tower' && !e.active) {
        continue;
      }

      // Stunned (Zap)
      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
        continue;
      }

      // River jump in progress (Hog Rider)
      if (e.jumpTimer > 0) {
        const jumpDur = 0.55;
        e.jumpTimer = Math.max(0, e.jumpTimer - dt);
        const t = 1 - e.jumpTimer / jumpDur;
        e.y = e.jumpStartY + (e.jumpEndY - e.jumpStartY) * t;
        e.z = Math.sin(t * Math.PI) * 1.45;
        if (e.jumpTimer <= 0) {
          e.z = 0;
        }
        continue;
      }

      // Acquire / Validate Target
      const target = this.findOrValidateTarget(e);

      if (target) {
        const distToEdge = Math.hypot(target.x - e.x, target.y - e.y) - target.radius - e.radius;
        if (distToEdge <= e.range) {
          // In range: stop moving and attack!
          e.vx = 0;
          e.vy = 0;
          e.facing = Math.atan2(target.y - e.y, target.x - e.x);
          e.attackCooldown -= dt;
          if (e.attackCooldown <= 0) {
            this.performAttack(e, target);
            e.hasAttackedTarget = true;
            e.attackCooldown = e.hitSpeed;
          }
          continue;
        } else if (e.kind === 'troop') {
          // Move toward target (respecting river/bridges for ground troops)
          this.moveTroopToward(e, target.x, target.y, dt);
          e.attackCooldown = Math.min(e.attackCooldown, e.firstHitSpeed);
          continue;
        }
      }

      // No target in sight range (or building/tower with no target in range)
      if (e.kind === 'troop') {
        const dest = this.getDefaultLaneDestination(e);
        this.moveTroopToward(e, dest.x, dest.y, dt);
        e.attackCooldown = e.firstHitSpeed;
      } else {
        e.attackCooldown = Math.min(e.attackCooldown, e.firstHitSpeed);
      }
    }
  }

  private canTarget(attacker: Entity, candidate: Entity): boolean {
    if (candidate.dead || candidate.team === attacker.team) return false;
    if (attacker.targets === 'buildings') {
      return candidate.kind === 'building' || candidate.kind === 'tower';
    }
    if (attacker.targets === 'ground') {
      return candidate.layer === 'ground';
    }
    return true; // air_ground
  }

  private findOrValidateTarget(e: Entity): Entity | null {
    // Check existing target
    if (e.targetId !== null) {
      const curr = this.entities.find((x) => x.id === e.targetId);
      if (curr && !curr.dead && this.canTarget(e, curr)) {
        const dist = Math.hypot(curr.x - e.x, curr.y - e.y) - curr.radius - e.radius;
        // Towers & buildings only hold target while in attack range; troops hold within leash
        const maxHold = e.kind === 'troop' ? Math.max(e.sightRange + 2.2, e.range + 1.5) : e.range + 0.15;
        if (dist <= maxHold) {
          return curr;
        }
      }
      e.targetId = null;
      e.hasAttackedTarget = false;
    }

    // Scan for nearest valid enemy within sightRange (or range for towers/buildings)
    const scanRange = e.kind === 'troop' ? e.sightRange : e.range;
    let best: Entity | null = null;
    let bestDist = Infinity;

    for (const c of this.entities) {
      if (!this.canTarget(e, c)) continue;
      const dist = Math.hypot(c.x - e.x, c.y - e.y) - c.radius - e.radius;
      if (dist <= scanRange && dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }

    if (best) {
      e.targetId = best.id;
      e.hasAttackedTarget = false;
    }
    return best;
  }

  private getDefaultLaneDestination(e: Entity): { x: number; y: number } {
    const enemy: Team = e.team === 'blue' ? 'red' : 'blue';
    const isLeftLane = e.x < ARENA_W / 2;
    const primaryTower = this.getTower(enemy, isLeftLane ? 'princess_left' : 'princess_right');
    if (primaryTower) {
      return { x: primaryTower.x, y: primaryTower.y };
    }
    const king = this.getTower(enemy, 'king');
    if (king) {
      return { x: king.x, y: king.y };
    }
    const otherTower = this.getTower(enemy, isLeftLane ? 'princess_right' : 'princess_left');
    if (otherTower) {
      return { x: otherTower.x, y: otherTower.y };
    }
    return { x: ARENA_W / 2, y: enemy === 'red' ? 3 : ARENA_H - 3 };
  }

  private moveTroopToward(e: Entity, destX: number, destY: number, dt: number): void {
    let navX = destX;
    let navY = destY;

    // Ground troops that cannot jump must cross via nearest bridge
    if (e.layer === 'ground') {
      const crossingDown = e.y < RIVER_TOP && destY > RIVER_BOTTOM;
      const crossingUp = e.y > RIVER_BOTTOM && destY < RIVER_TOP;

      if (crossingDown || crossingUp) {
        if (e.jumpRiver) {
          // Hog Rider leaps across the river when close to bank!
          const nearBank = crossingUp
            ? e.y <= RIVER_BOTTOM + 0.55 && e.y >= RIVER_BOTTOM - 0.2
            : e.y >= RIVER_TOP - 0.55 && e.y <= RIVER_TOP + 0.2;
          if (nearBank) {
            e.jumpTimer = 0.55;
            e.jumpStartY = e.y;
            e.jumpEndY = crossingUp ? RIVER_TOP - 0.45 : RIVER_BOTTOM + 0.45;
            return;
          }
        } else {
          // Route through nearest bridge
          const bridgeX =
            Math.abs(e.x - LEFT_BRIDGE_X) <= Math.abs(e.x - RIGHT_BRIDGE_X)
              ? LEFT_BRIDGE_X
              : RIGHT_BRIDGE_X;
          const onBridgeX = Math.abs(e.x - bridgeX) <= BRIDGE_HALF_WIDTH - 0.25;
          if (!onBridgeX) {
            navX = bridgeX;
            navY = crossingUp ? RIVER_BOTTOM + 0.35 : RIVER_TOP - 0.35;
          } else {
            navX = bridgeX;
            navY = crossingUp ? RIVER_TOP - 0.6 : RIVER_BOTTOM + 0.6;
          }
        }
      }
    }

    const dx = navX - e.x;
    const dy = navY - e.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.01) return;

    const currentSpeed = e.speed * (e.isCharging ? e.chargeSpeedMult : 1);
    const stepDist = Math.min(dist, currentSpeed * dt);
    const nx = dx / dist;
    const ny = dy / dist;

    e.vx = nx * currentSpeed;
    e.vy = ny * currentSpeed;
    e.x = Math.max(0.6, Math.min(ARENA_W - 0.6, e.x + nx * stepDist));
    e.y = Math.max(0.6, Math.min(ARENA_H - 0.6, e.y + ny * stepDist));
    e.facing = Math.atan2(ny, nx);
    e.walkPhase += dt * currentSpeed * 4.5;

    // Prince Charge buildup
    if (e.canCharge && !e.isCharging) {
      e.chargeMoved += stepDist;
      if (e.chargeMoved >= e.chargeDistance) {
        e.isCharging = true;
        this.emit({ type: 'charge_start', entityId: e.id, x: e.x, y: e.y });
      }
    }
  }

  private performAttack(attacker: Entity, target: Entity): void {
    attacker.attackAnim = 0.28;
    const isChargeHit = attacker.isCharging;
    const dmg = Math.round(attacker.damage * (isChargeHit ? attacker.chargeDamageMult : 1));
    if (isChargeHit) {
      attacker.isCharging = false;
      attacker.chargeMoved = 0;
    }

    this.emit({
      type: 'attack',
      entityId: attacker.id,
      cardId: attacker.cardId,
      x: attacker.x,
      y: attacker.y,
      team: attacker.team,
      isCharge: isChargeHit,
    });

    if (attacker.projectileSpeed > 0) {
      // Ranged projectile
      const kind: Projectile['kind'] =
        attacker.cardId === 'baby_dragon'
          ? 'fire_orb'
          : attacker.cardId === 'cannon' || attacker.cardId === 'king_tower'
          ? 'cannonball'
          : attacker.cardId === 'musketeer'
          ? 'bullet'
          : 'arrow';

      this.projectiles.push({
        id: this.nextId++,
        team: attacker.team,
        sourceId: attacker.id,
        x: attacker.x,
        y: attacker.y,
        z: attacker.kind === 'tower' ? 2.6 : attacker.z + 0.9,
        startX: attacker.x,
        startY: attacker.y,
        startZ: attacker.kind === 'tower' ? 2.6 : attacker.z + 0.9,
        targetId: target.id,
        targetX: target.x,
        targetY: target.y,
        targetZ: target.z + 0.6,
        speed: attacker.projectileSpeed,
        damage: dmg,
        splashRadius: attacker.splashRadius,
        color: attacker.projectileColor,
        kind,
        progress: 0,
        arcHeight: kind === 'arrow' || kind === 'cannonball' ? 0.9 : 0.3,
        done: false,
      });
    } else if (attacker.selfSplash) {
      // Valkyrie 360° melee spin around herself!
      for (const e of this.entities) {
        if (!this.canTarget(attacker, e)) continue;
        const dist = Math.hypot(e.x - attacker.x, e.y - attacker.y) - e.radius;
        if (dist <= attacker.splashRadius) {
          this.applyDamage(e, dmg, attacker.team);
        }
      }
      this.emit({
        type: 'hit',
        x: attacker.x,
        y: attacker.y,
        z: 0.6,
        damage: dmg,
        splash: attacker.splashRadius,
        team: attacker.team,
        color: '#fb923c',
      });
    } else {
      // Single-target melee
      this.applyDamage(target, dmg, attacker.team);
      this.emit({
        type: 'hit',
        x: target.x,
        y: target.y,
        z: target.z + 0.7,
        damage: dmg,
        splash: 0,
        team: attacker.team,
      });
    }
  }

  private updateProjectiles(dt: number): void {
    for (const p of this.projectiles) {
      if (p.done) continue;
      if (p.targetId !== null) {
        const t = this.entities.find((e) => e.id === p.targetId && !e.dead);
        if (t) {
          p.targetX = t.x;
          p.targetY = t.y;
          p.targetZ = t.z + (t.kind === 'tower' ? 1.4 : 0.6);
        }
      }
      const totalDist = Math.max(0.1, Math.hypot(p.targetX - p.startX, p.targetY - p.startY));
      p.progress += (p.speed * dt) / totalDist;

      if (p.progress >= 1) {
        p.done = true;
        if (p.splashRadius > 0) {
          for (const e of this.entities) {
            if (e.dead || e.team === p.team) continue;
            const d = Math.hypot(e.x - p.targetX, e.y - p.targetY) - e.radius * 0.5;
            if (d <= p.splashRadius) {
              this.applyDamage(e, p.damage, p.team);
            }
          }
          this.emit({
            type: 'hit',
            x: p.targetX,
            y: p.targetY,
            z: p.targetZ,
            damage: p.damage,
            splash: p.splashRadius,
            team: p.team,
            color: p.color,
          });
        } else if (p.targetId !== null) {
          const t = this.entities.find((e) => e.id === p.targetId && !e.dead);
          if (t) {
            this.applyDamage(t, p.damage, p.team);
          }
          this.emit({
            type: 'hit',
            x: p.targetX,
            y: p.targetY,
            z: p.targetZ,
            damage: p.damage,
            splash: 0,
            team: p.team,
            color: p.color,
          });
        }
      } else {
        p.x = p.startX + (p.targetX - p.startX) * p.progress;
        p.y = p.startY + (p.targetY - p.startY) * p.progress;
        p.z =
          p.startZ +
          (p.targetZ - p.startZ) * p.progress +
          Math.sin(p.progress * Math.PI) * p.arcHeight;
      }
    }
    this.projectiles = this.projectiles.filter((p) => !p.done);
  }

  private applyDamage(target: Entity, damage: number, sourceTeam: Team): void {
    if (target.dead) return;
    target.hp -= damage;
    target.hitFlash = 0.14;

    if (target.kind === 'tower') {
      this.players[sourceTeam].towerDamageDealt += Math.min(damage, target.hp + damage);
      // Activate King Tower if hit directly!
      if (target.towerKind === 'king' && !target.active) {
        target.active = true;
        this.emit({ type: 'king_activated', team: target.team, x: target.x, y: target.y });
      }
    }

    if (target.hp <= 0) {
      target.hp = 0;
      target.dead = true;
      if (target.kind === 'tower') {
        this.handleTowerDestroyed(target, sourceTeam);
      } else {
        this.players[sourceTeam].unitsDefeated += 1;
      }
    }
  }

  private handleTowerDestroyed(tower: Entity, attackerTeam: Team): void {
    const tKind = tower.towerKind!;
    this.emit({ type: 'tower_destroyed', team: tower.team, towerKind: tKind, x: tower.x, y: tower.y });

    if (tKind === 'king') {
      // 3-Crown instant victory!
      this.players[attackerTeam].crowns = 3;
      this.endMatch(
        attackerTeam,
        attackerTeam === 'blue' ? '摧毁敌方国王塔 — 三冠完胜！' : '我方国王塔被摧毁 — 遭遇三冠'
      );
      return;
    }

    // Princess tower destroyed
    this.players[attackerTeam].crowns += 1;

    // Activate defender's King Tower!
    const king = this.getTower(tower.team, 'king');
    if (king && !king.active) {
      king.active = true;
      this.emit({ type: 'king_activated', team: king.team, x: king.x, y: king.y });
    }

    // Sudden Death Overtime -> instant win!
    if (this.phase === 'overtime') {
      this.endMatch(
        attackerTeam,
        attackerTeam === 'blue' ? '突然死亡加时赛绝杀获胜！' : '突然死亡加时赛被绝杀'
      );
    }
  }

  private resolveCollisions(dt: number): void {
    const troops = this.entities.filter((e) => !e.dead && e.kind === 'troop' && e.jumpTimer <= 0);
    const statics = this.entities.filter((e) => !e.dead && (e.kind === 'tower' || e.kind === 'building'));

    // Troop vs Troop (same layer)
    for (let i = 0; i < troops.length; i++) {
      const a = troops[i];
      for (let j = i + 1; j < troops.length; j++) {
        const b = troops[j];
        if (a.layer !== b.layer) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + b.radius;
        if (dist < minDist && dist > 0.0001) {
          const overlap = (minDist - dist) * Math.min(1, dt * 10);
          const nx = dx / dist;
          const ny = dy / dist;
          const totalMass = a.mass + b.mass;
          const ratioA = b.mass / totalMass;
          const ratioB = a.mass / totalMass;
          a.x = Math.max(0.6, Math.min(ARENA_W - 0.6, a.x - nx * overlap * ratioA));
          a.y = Math.max(0.6, Math.min(ARENA_H - 0.6, a.y - ny * overlap * ratioA));
          b.x = Math.max(0.6, Math.min(ARENA_W - 0.6, b.x + nx * overlap * ratioB));
          b.y = Math.max(0.6, Math.min(ARENA_H - 0.6, b.y + ny * overlap * ratioB));
        }
      }

      // Ground troop vs Towers/Buildings
      if (a.layer === 'ground') {
        for (const s of statics) {
          const dx = a.x - s.x;
          const dy = a.y - s.y;
          const dist = Math.hypot(dx, dy);
          const minDist = a.radius + s.radius;
          if (dist < minDist && dist > 0.0001) {
            const push = minDist - dist;
            a.x += (dx / dist) * push;
            a.y += (dy / dist) * push;
          }
        }

        // Prevent ground troops from being pushed into river water off bridges
        if (a.y > RIVER_TOP && a.y < RIVER_BOTTOM) {
          const onLeft = Math.abs(a.x - LEFT_BRIDGE_X) <= BRIDGE_HALF_WIDTH;
          const onRight = Math.abs(a.x - RIGHT_BRIDGE_X) <= BRIDGE_HALF_WIDTH;
          if (!onLeft && !onRight) {
            a.y = a.y < RIVER_CENTER ? RIVER_TOP : RIVER_BOTTOM;
          }
        }
      }
    }
  }

  private cleanupDead(): void {
    this.entities = this.entities.filter((e) => !e.dead);
  }

  private endMatch(winner: Team | 'draw', reason: string): void {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.winner = winner;
    this.endReason = reason;
    this.emit({ type: 'match_end', winner, reason });
  }
}
