import { ARENA_W, CARDS, LEFT_BRIDGE_X, RIGHT_BRIDGE_X, RIVER_TOP, TOWER_POSITIONS } from './constants';
import { ClashEngine } from './engine';
import { CardId, Entity } from './types';

/**
 * Tactical, challenging, 100% fair Clash Royale AI (Red team).
 * Uses the exact same elixir pool, card cycle, and placement rules as the player.
 */
export class TacticalAI {
  private thinkTimer = 0.6;
  private pushLane: 'left' | 'right' = Math.random() < 0.5 ? 'left' : 'right';

  public reset(): void {
    this.thinkTimer = 1.2;
    this.pushLane = Math.random() < 0.5 ? 'left' : 'right';
  }

  public update(engine: ClashEngine, dt: number): void {
    if (engine.phase !== 'playing' && engine.phase !== 'overtime') return;

    this.thinkTimer -= dt;
    if (this.thinkTimer > 0) return;
    this.thinkTimer = 0.32;

    const ai = engine.players.red;
    const elixir = ai.elixir;

    // 1. Lethal Spell Finish check (if a Blue tower is in Fireball/Arrows lethal range!)
    if (this.tryLethalSpell(engine, elixir)) {
      this.thinkTimer = 0.7;
      return;
    }

    // 2. Urgent Defense against incoming Blue threats
    if (this.tryDefend(engine, elixir)) {
      this.thinkTimer = 0.65;
      return;
    }

    // 3. Support an existing Giant or Valkyrie push approaching the bridge
    if (this.trySupportPush(engine, elixir)) {
      this.thinkTimer = 0.85;
      return;
    }

    // 4. Value Fireball if player clustered high-value units near a tower or bridge
    if (elixir >= 6.5 && this.tryValueFireball(engine)) {
      this.thinkTimer = 0.9;
      return;
    }

    // 5. Initiate Offense / Avoid Elixir Leak (at >= 8.8 elixir, or faster in 2x/3x)
    const leakThreshold = engine.elixirMultiplier >= 2 ? 7.8 : 9.1;
    if (elixir >= leakThreshold) {
      if (this.tryStartPush(engine)) {
        this.thinkTimer = 1.1;
        return;
      }
    }
  }

  private findHandIndex(engine: ClashEngine, cardId: CardId): number {
    return engine.players.red.hand.indexOf(cardId);
  }

  private canAfford(engine: ClashEngine, cardId: CardId): boolean {
    const idx = this.findHandIndex(engine, cardId);
    if (idx === -1) return false;
    return engine.players.red.elixir >= CARDS[cardId].cost;
  }

  private play(engine: ClashEngine, cardId: CardId, x: number, y: number): boolean {
    const idx = this.findHandIndex(engine, cardId);
    if (idx === -1) return false;
    // Try exact spot, then slight jitter if occupied by a tower/building
    if (engine.playCard('red', idx, x, y)) return true;
    const offsets = [
      [0.8, 0],
      [-0.8, 0],
      [0, -0.8],
      [0, 0.8],
      [1.2, -0.8],
      [-1.2, -0.8],
    ];
    for (const [ox, oy] of offsets) {
      if (engine.playCard('red', idx, x + ox, y + oy)) return true;
    }
    return false;
  }

  private tryLethalSpell(engine: ClashEngine, elixir: number): boolean {
    const blueTowers = engine.entities.filter((e) => !e.dead && e.team === 'blue' && e.kind === 'tower');
    for (const t of blueTowers) {
      // Arrows lethal (~110 tower dmg)
      if (t.hp <= 108 && elixir >= 3 && this.canAfford(engine, 'arrows')) {
        return this.play(engine, 'arrows', t.x, t.y);
      }
      // Fireball lethal (~206 tower dmg)
      if (t.hp <= 205 && elixir >= 4 && this.canAfford(engine, 'fireball')) {
        return this.play(engine, 'fireball', t.x, t.y);
      }
    }
    return false;
  }

  private tryDefend(engine: ClashEngine, elixir: number): boolean {
    // Identify threatening Blue troops near or past the river (y <= 18.5)
    const threats = engine.entities.filter(
      (e) => !e.dead && e.team === 'blue' && e.kind === 'troop' && e.y <= 18.8
    );
    if (threats.length === 0) return false;

    // A. Swarm check (Skeleton Army): instant Arrows or Valkyrie!
    const skeletons = threats.filter((e) => e.cardId === 'skeleton_army');
    if (skeletons.length >= 4) {
      const cx = skeletons.reduce((s, u) => s + u.x, 0) / skeletons.length;
      const cy = skeletons.reduce((s, u) => s + u.y, 0) / skeletons.length;
      if (this.canAfford(engine, 'arrows')) {
        return this.play(engine, 'arrows', cx, Math.max(2.5, cy - 1.0));
      }
      if (cy <= 14.5 && this.canAfford(engine, 'valkyrie')) {
        return this.play(engine, 'valkyrie', cx, Math.max(4.5, cy - 0.6));
      }
    }

    // B. Hog Rider incoming! Pull with optimal 4-3 center Cannon, or counter with Minions/Prince/Valkyrie
    const hog = threats.find((e) => e.cardId === 'hog_rider');
    if (hog) {
      const hasCannon = engine.entities.some(
        (e) => !e.dead && e.team === 'red' && e.cardId === 'cannon'
      );
      if (!hasCannon && this.canAfford(engine, 'cannon')) {
        // Optimal 4-3 anti-Hog center pull!
        const pullX = hog.x < ARENA_W / 2 ? 9.8 : 8.2;
        return this.play(engine, 'cannon', pullX, 10.6);
      }
      if (this.canAfford(engine, 'minions')) {
        return this.play(engine, 'minions', hog.x, Math.max(5.5, hog.y - 1.5));
      }
      if (this.canAfford(engine, 'prince') && elixir >= 5) {
        return this.play(engine, 'prince', hog.x, Math.max(5.0, hog.y - 2.0));
      }
      if (this.canAfford(engine, 'valkyrie')) {
        return this.play(engine, 'valkyrie', hog.x, Math.max(5.5, hog.y - 1.4));
      }
    }

    // C. Baby Dragon (Air threat) -> Archers or Minions!
    const dragon = threats.find((e) => e.cardId === 'baby_dragon' && e.y <= 15.8);
    if (dragon) {
      const defenders = engine.entities.filter(
        (e) =>
          !e.dead &&
          e.team === 'red' &&
          e.kind === 'troop' &&
          e.targets === 'air_ground' &&
          Math.hypot(e.x - dragon.x, e.y - dragon.y) < 6.0
      );
      if (defenders.length === 0) {
        if (this.canAfford(engine, 'archers')) {
          const safeX = dragon.x < ARENA_W / 2 ? Math.min(8.5, dragon.x + 2.5) : Math.max(9.5, dragon.x - 2.5);
          return this.play(engine, 'archers', safeX, Math.max(6.0, dragon.y - 2.6));
        }
        if (this.canAfford(engine, 'minions')) {
          return this.play(engine, 'minions', dragon.x, Math.max(5.5, dragon.y - 1.8));
        }
      }
    }

    // D. Musketeer / Knight crossing into Red territory -> drop Valkyrie / Prince / Minions right on them
    const closestThreat = [...threats].sort((a, b) => a.y - b.y)[0];
    if (closestThreat && closestThreat.y <= 14.8) {
      const nearbyRedDefenders = engine.entities.filter(
        (e) =>
          !e.dead &&
          e.team === 'red' &&
          e.kind === 'troop' &&
          Math.hypot(e.x - closestThreat.x, e.y - closestThreat.y) < 4.5
      );
      if (nearbyRedDefenders.length === 0) {
        if (closestThreat.cardId === 'musketeer' && this.canAfford(engine, 'valkyrie')) {
          return this.play(engine, 'valkyrie', closestThreat.x, Math.max(5.5, closestThreat.y - 0.8));
        }
        if (this.canAfford(engine, 'valkyrie')) {
          return this.play(engine, 'valkyrie', closestThreat.x, Math.max(5.5, closestThreat.y - 1.2));
        }
        if (this.canAfford(engine, 'prince')) {
          return this.play(engine, 'prince', closestThreat.x, Math.max(4.5, closestThreat.y - 2.2));
        }
        if (this.canAfford(engine, 'minions')) {
          return this.play(engine, 'minions', closestThreat.x, Math.max(5.5, closestThreat.y - 1.2));
        }
        if (this.canAfford(engine, 'archers')) {
          return this.play(engine, 'archers', 9.0, Math.max(6.2, closestThreat.y - 2.8));
        }
      }
    }

    return false;
  }

  private trySupportPush(engine: ClashEngine, elixir: number): boolean {
    if (elixir < 3.5) return false;
    const giant = engine.entities.find(
      (e) => !e.dead && e.team === 'red' && e.cardId === 'giant' && e.y >= 10.5 && e.y <= 19.5
    );
    if (!giant) return false;

    const existingSupport = engine.entities.filter(
      (e) =>
        !e.dead &&
        e.team === 'red' &&
        e.kind === 'troop' &&
        e.id !== giant.id &&
        Math.hypot(e.x - giant.x, e.y - giant.y) < 5.0
    );
    if (existingSupport.length >= 2) return false;

    const supportY = Math.min(RIVER_TOP - 0.6, Math.max(5.0, giant.y - 2.3));
    if (this.canAfford(engine, 'archers')) {
      return this.play(engine, 'archers', giant.x, supportY);
    }
    if (this.canAfford(engine, 'minions')) {
      return this.play(engine, 'minions', giant.x, supportY);
    }
    if (this.canAfford(engine, 'valkyrie')) {
      return this.play(engine, 'valkyrie', giant.x, supportY);
    }
    return false;
  }

  private tryValueFireball(engine: ClashEngine): boolean {
    if (!this.canAfford(engine, 'fireball')) return false;
    const musks = engine.entities.filter(
      (e) => !e.dead && e.team === 'blue' && (e.cardId === 'musketeer' || e.cardId === 'cannon')
    );
    for (const m of musks) {
      // Check if Fireball hits Musketeer/Cannon PLUS another enemy or Princess Tower
      let hits = 0;
      for (const other of engine.entities) {
        if (other.dead || other.team !== 'blue') continue;
        if (Math.hypot(other.x - m.x, other.y - m.y) <= 2.6) {
          hits++;
        }
      }
      if (hits >= 2) {
        return this.play(engine, 'fireball', m.x, m.y);
      }
    }
    return false;
  }

  private tryStartPush(engine: ClashEngine): boolean {
    // Pick lane targeting the lower-HP Blue Princess Tower
    const leftT = engine.getTower('blue', 'princess_left');
    const rightT = engine.getTower('blue', 'princess_right');
    if (leftT && rightT) {
      this.pushLane = leftT.hp <= rightT.hp ? 'left' : 'right';
    } else if (leftT) {
      this.pushLane = 'left';
    } else if (rightT) {
      this.pushLane = 'right';
    }

    const laneX = this.pushLane === 'left' ? LEFT_BRIDGE_X : RIGHT_BRIDGE_X;

    // 1. Giant in the back (classic beatdown start!)
    if (this.canAfford(engine, 'giant')) {
      return this.play(engine, 'giant', this.pushLane === 'left' ? 6.8 : 11.2, 2.5);
    }

    // 2. Opposite-lane Prince pressure or bridge push!
    if (this.canAfford(engine, 'prince')) {
      const oppX = this.pushLane === 'left' ? RIGHT_BRIDGE_X : LEFT_BRIDGE_X;
      return this.play(engine, 'prince', oppX, 11.5);
    }

    // 3. Valkyrie from the back
    if (this.canAfford(engine, 'valkyrie')) {
      return this.play(engine, 'valkyrie', laneX, 7.5);
    }

    // 4. Split Archers behind King Tower (classic CR pro move!)
    if (this.canAfford(engine, 'archers')) {
      return this.play(engine, 'archers', TOWER_POSITIONS.red.king.x, 4.6);
    }

    // 5. Minions at the bridge
    if (this.canAfford(engine, 'minions')) {
      return this.play(engine, 'minions', laneX, 13.8);
    }

    // 6. Defensive Cannon cycle in center
    if (this.canAfford(engine, 'cannon')) {
      return this.play(engine, 'cannon', 9.0, 10.6);
    }

    return false;
  }
}
