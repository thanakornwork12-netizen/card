export type CardType = "monster" | "spell";
export type SpellEffect =
  | "boltFace"
  | "heal"
  | "draw"
  | "buffPower"
  | "destroySingle"
  | "destroySweep"
  | "manaDrain"
  | "conditionalNameDamage";
export type EnterEffect =
  | { type: "destroyEnemyMonster" }
  | { type: "drawCard"; val: number }
  | { type: "damageOpponent"; val: number }
  | { type: "healSelf"; val: number };

export interface ActivatedAbility {
  cost: number;
  type: "destroyMultiple";
  count: number;
}

export interface MonsterDef {
  type: "monster";
  name: string;
  cost: number;
  size: 1 | 2 | 3;
  power: number;
  critical: number;
  tribe: string;
  skillText?: string;
  onEnter?: EnterEffect;
  doubleAttack?: boolean;
  activatedAbility?: ActivatedAbility;
  image?: string;
}

export interface SpellDef {
  type: "spell";
  name: string;
  cost: number;
  effect: SpellEffect;
  desc: string;
  val: number;
  /** Only for conditionalNameDamage: the opponent must control a monster whose name contains this substring. */
  nameContains?: string;
  image?: string;
}

export type CardDef = MonsterDef | SpellDef;

export interface HandCard {
  uid: string;
  def: CardDef;
}

export interface FieldMonster {
  uid: string;
  name: string;
  tribe: string;
  size: 1 | 2 | 3;
  curPower: number;
  curCritical: number;
  basePower: number;
  skillText?: string;
  image?: string;
  doubleAttack?: boolean;
  activatedAbility?: ActivatedAbility;
  sick: boolean;
  attackedCount: number;
  maxAttacks: number;
  buffUntilEndOfTurn: number;
}

/** A zone can hold multiple monsters as long as their sizes sum to at most 3. */
export type Zone = FieldMonster[];

export interface Player {
  name: string;
  isAI: boolean;
  life: number;
  maxLife: number;
  mana: number;
  maxMana: number;
  deck: HandCard[];
  hand: HandCard[];
  field: [Zone, Zone, Zone];
}

export type PlayerIndex = 0 | 1;

export interface SpellTarget {
  kind: "face" | "monster";
  playerIdx: PlayerIndex;
  laneIdx?: number;
  monsterUid?: string;
}

export type FxKind =
  | "summon"
  | "spellCast"
  | "clash"
  | "destroy"
  | "directHit"
  | "heal"
  | "victory"
  | "defeat"
  | "turnBanner";

export interface FxEvent {
  kind: FxKind;
  side?: "opp" | "self";
  laneIdx?: number;
  label?: string;
}

export interface GameState {
  active: PlayerIndex;
  turn: number;
  players: [Player, Player];
  log: string[];
  over: boolean;
  pendingEnter: { side: PlayerIndex; laneIdx: number } | null;
  pendingMultiDestroy: { casterSide: PlayerIndex; remaining: number } | null;
  fx: FxEvent[];
}

export type GameMode = "ai" | "hotseat";
