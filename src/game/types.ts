export type Team = 'blue' | 'red';

export type CardType = 'troop' | 'building' | 'spell';
export type TargetMode = 'ground' | 'air_ground' | 'buildings';
export type UnitLayer = 'ground' | 'air';
export type Rarity = 'common' | 'rare' | 'epic';

export type CardId =
  | 'knight'
  | 'musketeer'
  | 'hog_rider'
  | 'baby_dragon'
  | 'skeleton_army'
  | 'cannon'
  | 'fireball'
  | 'zap'
  | 'giant'
  | 'valkyrie'
  | 'prince'
  | 'archers'
  | 'minions'
  | 'arrows';

export interface CardDef {
  id: CardId;
  name: string;
  nameZh: string;
  cost: number;
  type: CardType;
  rarity: Rarity;
  color: string;
  accent: string;
  emoji: string;
  description: string;
  // Troop / Building stats
  count?: number;
  spawnSpread?: number;
  hp?: number;
  damage?: number;
  hitSpeed?: number;
  firstHitSpeed?: number;
  range?: number;
  sightRange?: number;
  speed?: number; // tiles per second
  radius?: number;
  mass?: number;
  layer?: UnitLayer;
  targets?: TargetMode;
  splashRadius?: number;
  selfSplash?: boolean; // Valkyrie 360 melee spin
  deployTime?: number;
  lifetime?: number; // building decay seconds
  projectileSpeed?: number; // tiles/sec if ranged
  projectileColor?: string;
  jumpRiver?: boolean;
  canCharge?: boolean;
  chargeDistance?: number;
  chargeSpeedMult?: number;
  chargeDamageMult?: number;
  knockbackResist?: boolean;
  // Spell stats
  spellRadius?: number;
  spellDamage?: number;
  spellTravelTime?: number;
  spellWaves?: number;
  spellWaveInterval?: number;
  stunDuration?: number;
  knockbackForce?: number;
}

export type TowerKind = 'princess_left' | 'princess_right' | 'king';

export interface Entity {
  id: number;
  team: Team;
  cardId: CardId | 'princess_tower' | 'king_tower';
  kind: 'troop' | 'building' | 'tower';
  towerKind?: TowerKind;
  x: number;
  y: number;
  z: number; // height (flying or jumping)
  vx: number;
  vy: number;
  facing: number; // radians
  hp: number;
  maxHp: number;
  damage: number;
  hitSpeed: number;
  firstHitSpeed: number;
  attackCooldown: number;
  hasAttackedTarget: boolean;
  range: number;
  sightRange: number;
  speed: number;
  radius: number;
  mass: number;
  layer: UnitLayer;
  targets: TargetMode;
  splashRadius: number;
  selfSplash: boolean;
  projectileSpeed: number;
  projectileColor: string;
  deployRemaining: number;
  deployTotal: number;
  lifetime?: number;
  maxLifetime?: number;
  targetId: number | null;
  stunTimer: number;
  hitFlash: number;
  attackAnim: number;
  walkPhase: number;
  // Special mechanics
  active: boolean; // King tower activation
  jumpRiver: boolean;
  jumpTimer: number; // >0 while leaping across river
  jumpStartY: number;
  jumpEndY: number;
  canCharge: boolean;
  chargeMoved: number;
  isCharging: boolean;
  chargeDistance: number;
  chargeSpeedMult: number;
  chargeDamageMult: number;
  knockbackResist: boolean;
  dead: boolean;
}

export interface Projectile {
  id: number;
  team: Team;
  sourceId: number;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  startZ: number;
  targetId: number | null;
  targetX: number;
  targetY: number;
  targetZ: number;
  speed: number;
  damage: number;
  splashRadius: number;
  color: string;
  kind: 'arrow' | 'bullet' | 'fire_orb' | 'cannonball';
  progress: number;
  arcHeight: number;
  done: boolean;
}

export interface ActiveSpell {
  id: number;
  team: Team;
  cardId: CardId;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  radius: number;
  damage: number;
  travelTime: number;
  elapsed: number;
  wavesTotal: number;
  wavesFired: number;
  waveInterval: number;
  stunDuration: number;
  knockbackForce: number;
  done: boolean;
}

export type GameEvent =
  | { type: 'deploy'; team: Team; cardId: CardId; x: number; y: number }
  | { type: 'attack'; entityId: number; cardId: string; x: number; y: number; team: Team; isCharge?: boolean }
  | { type: 'hit'; x: number; y: number; z: number; damage: number; splash: number; team: Team; color?: string }
  | { type: 'spell_impact'; cardId: CardId; x: number; y: number; radius: number; team: Team; wave?: number }
  | { type: 'tower_destroyed'; team: Team; towerKind: TowerKind; x: number; y: number }
  | { type: 'king_activated'; team: Team; x: number; y: number }
  | { type: 'charge_start'; entityId: number; x: number; y: number }
  | { type: 'banner'; text: string; sub?: string; tone: 'gold' | 'red' | 'purple' }
  | { type: 'countdown'; value: number }
  | { type: 'match_end'; winner: Team | 'draw'; reason: string };

export type MatchPhase = 'pregame' | 'playing' | 'overtime' | 'tiebreaker' | 'ended';

export interface PlayerState {
  team: Team;
  elixir: number;
  hand: CardId[]; // 4 cards
  queue: CardId[]; // 4 cards; queue[0] is "Next"
  crowns: number;
  elixirSpent: number;
  cardsPlayed: number;
  towerDamageDealt: number;
  unitsDefeated: number;
}
