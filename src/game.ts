import type { GameState, Player, HandCard, PlayerIndex, SpellTarget, GameMode, FxEvent, FieldMonster } from "./types";
import { MONSTERS, SPELLS } from "./cards";

let uidCounter = 0;
function nextUid(): string {
  uidCounter += 1;
  return `c${uidCounter}`;
}

function buildDeck(): HandCard[] {
  const deck: HandCard[] = [];
  // Cards with real uploaded artwork get more copies, so they show up in hand far more
  // often than the generic filler monsters/spells that only have a procedural emblem.
  for (const m of MONSTERS) {
    const copies = m.image ? 3 : 1;
    for (let i = 0; i < copies; i++) deck.push({ uid: nextUid(), def: m });
  }
  for (const s of SPELLS) {
    const copies = s.image ? 3 : 1;
    for (let i = 0; i < copies; i++) deck.push({ uid: nextUid(), def: s });
  }
  return shuffle(deck);
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function newPlayer(name: string, isAI: boolean): Player {
  return {
    name,
    isAI,
    life: 10,
    maxLife: 10,
    mana: 0,
    maxMana: 0,
    deck: buildDeck(),
    hand: [],
    field: [[], [], []],
  };
}

export function zoneSize(zone: FieldMonster[]): number {
  return zone.reduce((sum, m) => sum + m.size, 0);
}

export function drawCards(p: Player, n: number): void {
  for (let i = 0; i < n; i++) {
    if (p.deck.length === 0) continue;
    if (p.hand.length >= 9) continue;
    const card = p.deck.pop();
    if (card) p.hand.push(card);
  }
}

export function addLog(state: GameState, msg: string): void {
  state.log.unshift(msg);
  if (state.log.length > 40) state.log.pop();
}

export function pushFx(state: GameState, fx: FxEvent): void {
  state.fx.push(fx);
}

export function createGame(mode: GameMode): GameState {
  const state: GameState = {
    active: 0,
    turn: 1,
    players: [newPlayer("คุณ", false), newPlayer(mode === "ai" ? "คู่ต่อสู้" : "ผู้เล่น 2", mode === "ai")],
    log: [],
    over: false,
    pendingEnter: null,
    pendingMultiDestroy: null,
    fx: [],
  };
  for (const p of state.players) drawCards(p, 4);
  startTurn(state, true);
  return state;
}

export function startTurn(state: GameState, firstTurnOfGame: boolean): void {
  const p = state.players[state.active];
  p.maxMana = firstTurnOfGame ? 1 : Math.min(10, p.maxMana + 1);
  p.mana = Math.min(p.maxMana, p.mana + 2);
  p.field.forEach((zone) => {
    zone.forEach((m) => {
      m.sick = false;
      m.attackedCount = 0;
    });
  });
  drawCards(p, 1);
  addLog(state, `<strong>${p.name}</strong> เริ่มเทิร์นของตน`);
  pushFx(state, { kind: "turnBanner", side: state.active === 0 ? "self" : "opp", label: p.name });
}

export function endTurn(state: GameState): void {
  if (state.over) return;
  const endingPlayer = state.players[state.active];
  endingPlayer.field.forEach((zone) => {
    zone.forEach((m) => {
      if (m.buffUntilEndOfTurn) {
        m.curPower -= m.buffUntilEndOfTurn;
        m.buffUntilEndOfTurn = 0;
      }
    });
  });
  state.active = (1 - state.active) as PlayerIndex;
  if (state.active === 0) state.turn++;
  startTurn(state, false);
}

export function checkGameOver(state: GameState): boolean {
  const [a, b] = state.players;
  if (a.life <= 0 || b.life <= 0) {
    state.over = true;
    return true;
  }
  return false;
}

/** Returns true if the monster was placed (an onEnter effect may still be pending a target). */
export function playMonster(state: GameState, playerIdx: PlayerIndex, handUid: string, laneIdx: number): boolean {
  const p = state.players[playerIdx];
  const handIdx = p.hand.findIndex((c) => c.uid === handUid);
  if (handIdx < 0) return false;
  const card = p.hand[handIdx];
  if (card.def.type !== "monster") return false;
  if (p.mana < card.def.cost) return false;

  const def = card.def;
  const zone = p.field[laneIdx];
  const occupied = zoneSize(zone);

  if (def.size === 3) {
    if (zone.length > 0) {
      zone.forEach((m) => addLog(state, `${m.name} ถูกทำลายเพื่อเปิดทางให้ ${def.name} (ไซส์ 3) ลงสนาม`));
      zone.length = 0;
    }
  } else if (occupied + def.size > 3) {
    return false;
  }

  p.mana -= def.cost;
  p.hand.splice(handIdx, 1);
  const monster: FieldMonster = {
    uid: card.uid,
    name: def.name,
    tribe: def.tribe,
    size: def.size,
    curPower: def.power,
    curCritical: def.critical,
    basePower: def.power,
    skillText: def.skillText,
    image: def.image,
    doubleAttack: def.doubleAttack,
    activatedAbility: def.activatedAbility,
    sick: true,
    attackedCount: 0,
    maxAttacks: def.doubleAttack ? 2 : 1,
    buffUntilEndOfTurn: 0,
  };
  zone.push(monster);
  addLog(state, `${p.name} เรียก <strong>${def.name}</strong> ลงสนาม`);
  pushFx(state, { kind: "summon", side: playerIdx === 0 ? "self" : "opp", laneIdx });

  if (def.onEnter?.type === "destroyEnemyMonster") {
    const oppIdx = (1 - playerIdx) as PlayerIndex;
    const opp = state.players[oppIdx];
    const hasTarget = opp.field.some((z) => z.length > 0);
    if (hasTarget) {
      state.pendingEnter = { side: playerIdx, laneIdx };
      addLog(state, `ทักษะของ ${def.name} กำลังรอเลือกเป้าหมายที่จะทำลาย`);
      return true;
    } else {
      addLog(state, `ทักษะของ ${def.name} ไม่มีเป้าหมาย จึงไม่มีผล`);
    }
  } else if (def.onEnter?.type === "drawCard") {
    drawCards(p, def.onEnter.val);
    addLog(state, `ทักษะของ ${def.name} จั่วการ์ด ${def.onEnter.val} ใบ`);
  } else if (def.onEnter?.type === "damageOpponent") {
    const oppIdx = (1 - playerIdx) as PlayerIndex;
    const opp = state.players[oppIdx];
    opp.life -= def.onEnter.val;
    addLog(state, `ทักษะของ ${def.name} ทำให้ ${opp.name} เสียชีวิต ${def.onEnter.val} หน่วย`);
    pushFx(state, { kind: "directHit", side: playerIdx === 0 ? "opp" : "self" });
    checkGameOver(state);
  } else if (def.onEnter?.type === "healSelf") {
    p.maxLife += def.onEnter.val;
    p.life += def.onEnter.val;
    addLog(state, `ทักษะของ ${def.name} เพิ่มพลังชีวิตสูงสุด +${def.onEnter.val} หน่วย`);
    pushFx(state, { kind: "heal", side: playerIdx === 0 ? "self" : "opp" });
  }
  return true;
}

export function resolveEnterDestroy(state: GameState, targetLaneIdx: number, targetUid: string): boolean {
  if (!state.pendingEnter) return false;
  const casterIdx = state.pendingEnter.side;
  const oppIdx = (1 - casterIdx) as PlayerIndex;
  const opp = state.players[oppIdx];
  const zone = opp.field[targetLaneIdx];
  const idx = zone.findIndex((m) => m.uid === targetUid);
  if (idx < 0) return false;
  const target = zone[idx];
  addLog(state, `${target.name} ถูกทำลายด้วยทักษะลงสนาม`);
  pushFx(state, { kind: "destroy", side: casterIdx === 0 ? "opp" : "self", laneIdx: targetLaneIdx });
  zone.splice(idx, 1);
  state.pendingEnter = null;
  checkGameOver(state);
  return true;
}

/** Pays the monster's activated-ability cost and opens targeting for its effect. */
export function activateAbility(state: GameState, playerIdx: PlayerIndex, laneIdx: number, monsterUid: string): boolean {
  const p = state.players[playerIdx];
  const monster = p.field[laneIdx].find((m) => m.uid === monsterUid);
  if (!monster || !monster.activatedAbility || monster.sick) return false;
  const ability = monster.activatedAbility;
  if (p.mana < ability.cost) return false;

  if (ability.type === "destroyMultiple") {
    const oppIdx = (1 - playerIdx) as PlayerIndex;
    const opp = state.players[oppIdx];
    const hasTarget = opp.field.some((zone) => zone.length > 0);
    p.mana -= ability.cost;
    addLog(state, `${p.name} ใช้ทักษะของ ${monster.name} จ่ายมานา ${ability.cost}`);
    if (hasTarget) {
      state.pendingMultiDestroy = { casterSide: playerIdx, remaining: ability.count };
      addLog(state, `กำลังรอเลือกเป้าหมายที่จะทำลาย ${ability.count} ใบ`);
    } else {
      addLog(state, `ไม่มีเป้าหมาย ทักษะจึงไม่มีผล`);
    }
  }
  return true;
}

export function resolveMultiDestroy(state: GameState, targetLaneIdx: number, targetUid: string): boolean {
  if (!state.pendingMultiDestroy) return false;
  const casterIdx = state.pendingMultiDestroy.casterSide;
  const oppIdx = (1 - casterIdx) as PlayerIndex;
  const opp = state.players[oppIdx];
  const zone = opp.field[targetLaneIdx];
  const idx = zone.findIndex((m) => m.uid === targetUid);
  if (idx < 0) return false;
  const target = zone[idx];
  addLog(state, `${target.name} ถูกทำลายด้วยทักษะ`);
  pushFx(state, { kind: "destroy", side: casterIdx === 0 ? "opp" : "self", laneIdx: targetLaneIdx });
  zone.splice(idx, 1);
  state.pendingMultiDestroy.remaining--;
  checkGameOver(state);
  const stillHasTarget = opp.field.some((z) => z.length > 0);
  if (state.pendingMultiDestroy.remaining <= 0 || !stillHasTarget) {
    state.pendingMultiDestroy = null;
  }
  return true;
}

export function castSpell(state: GameState, playerIdx: PlayerIndex, handUid: string, target: SpellTarget | null): boolean {
  const p = state.players[playerIdx];
  const oppIdx = (1 - playerIdx) as PlayerIndex;
  const opp = state.players[oppIdx];
  const handIdx = p.hand.findIndex((c) => c.uid === handUid);
  if (handIdx < 0) return false;
  const card = p.hand[handIdx];
  if (card.def.type !== "spell") return false;
  if (p.mana < card.def.cost) return false;
  const def = card.def;

  switch (def.effect) {
    case "boltFace": {
      if (!target || target.kind !== "face") return false;
      opp.life -= def.val;
      addLog(state, `${p.name} ใช้ ${def.name} สร้างความเสียหาย ${def.val} ให้ ${opp.name}`);
      pushFx(state, { kind: "directHit", side: playerIdx === 0 ? "opp" : "self" });
      break;
    }
    case "heal":
      p.life = Math.min(p.maxLife, p.life + def.val);
      addLog(state, `${p.name} ใช้ ${def.name} ฟื้นฟูชีวิต ${def.val}`);
      pushFx(state, { kind: "heal", side: playerIdx === 0 ? "self" : "opp" });
      break;
    case "draw":
      drawCards(p, def.val);
      addLog(state, `${p.name} ใช้ ${def.name} จั่วการ์ด ${def.val} ใบ`);
      break;
    case "buffPower": {
      if (!target || target.kind !== "monster" || target.laneIdx === undefined || !target.monsterUid) return false;
      const m = p.field[target.laneIdx].find((mm) => mm.uid === target.monsterUid);
      if (!m) return false;
      m.basePower += def.val;
      m.curPower += def.val;
      addLog(state, `${p.name} ใช้ ${def.name} เพิ่มพาวเวอร์ ${m.name} +${def.val}`);
      pushFx(state, { kind: "spellCast", side: playerIdx === 0 ? "self" : "opp", laneIdx: target.laneIdx });
      break;
    }
    case "destroySingle": {
      if (!target || target.kind !== "monster" || target.laneIdx === undefined || !target.monsterUid) return false;
      const zone = opp.field[target.laneIdx];
      const idx = zone.findIndex((m) => m.uid === target.monsterUid);
      if (idx < 0 || zone[idx].curPower > def.val) return false;
      addLog(state, `${p.name} ใช้ ${def.name} ทำลาย ${zone[idx].name}`);
      pushFx(state, { kind: "destroy", side: playerIdx === 0 ? "opp" : "self", laneIdx: target.laneIdx });
      zone.splice(idx, 1);
      break;
    }
    case "destroySweep": {
      let any = false;
      opp.field.forEach((zone, i) => {
        const survivors = zone.filter((m) => {
          if (m.curPower > def.val) return true;
          addLog(state, `${m.name} ถูกทำลายด้วย ${def.name}`);
          pushFx(state, { kind: "destroy", side: playerIdx === 0 ? "opp" : "self", laneIdx: i });
          any = true;
          return false;
        });
        zone.length = 0;
        zone.push(...survivors);
      });
      if (any) addLog(state, `${p.name} ร่าย ${def.name}`);
      break;
    }
    case "manaDrain": {
      const drained = Math.min(opp.mana, def.val);
      opp.mana -= drained;
      addLog(state, `${p.name} ใช้ ${def.name} ลบมานาของ ${opp.name} ${drained} หน่วย`);
      pushFx(state, { kind: "spellCast", side: playerIdx === 0 ? "opp" : "self" });
      break;
    }
    case "conditionalNameDamage": {
      const hasTarget = opp.field.some((zone) => zone.some((m) => def.nameContains && m.name.includes(def.nameContains)));
      if (hasTarget) {
        opp.life -= def.val;
        addLog(state, `${p.name} ใช้ ${def.name} ทำลายพลังชีวิต ${opp.name} ${def.val} หน่วย`);
        pushFx(state, { kind: "directHit", side: playerIdx === 0 ? "opp" : "self" });
      } else {
        addLog(state, `${p.name} ใช้ ${def.name} แต่ไม่มีการ์ดชื่อ "${def.nameContains}" บนสนามคู่ต่อสู้ จึงไม่มีผล`);
      }
      break;
    }
  }

  p.mana -= def.cost;
  p.hand.splice(handIdx, 1);
  checkGameOver(state);
  return true;
}

/**
 * Every monster can attack, including ones stationed in the center zone. Left/right attackers
 * are locked to the mirrored enemy zone; a center attacker may swing at either enemy flank.
 * The enemy's center zone itself is always safe — it can never be the target of an attack.
 */
export function attack(state: GameState, playerIdx: PlayerIndex, sourceLaneIdx: number, attackerUid: string, targetLaneIdx: number): boolean {
  if (targetLaneIdx === 1) return false; // the enemy's center zone can never be attacked
  if (sourceLaneIdx !== 1 && targetLaneIdx !== sourceLaneIdx) return false; // left/right must hit the mirrored lane

  const p = state.players[playerIdx];
  const oppIdx = (1 - playerIdx) as PlayerIndex;
  const opp = state.players[oppIdx];
  const ownZone = p.field[sourceLaneIdx];
  const attacker = ownZone.find((m) => m.uid === attackerUid);
  if (!attacker || attacker.sick || attacker.attackedCount >= attacker.maxAttacks) return false;

  const defenders = opp.field[targetLaneIdx];
  const attackerSide = playerIdx === 0 ? "self" : "opp";
  const defenderSide = playerIdx === 0 ? "opp" : "self";
  let attackerSurvived = true;

  if (defenders.length > 0) {
    const defenderPower = defenders.reduce((sum, m) => sum + m.curPower, 0);
    const names = defenders.map((m) => m.name).join(", ");
    pushFx(state, { kind: "clash", side: attackerSide, laneIdx: sourceLaneIdx });
    if (attacker.curPower === defenderPower) {
      addLog(state, `${attacker.name} ปะทะ ${names} พาวเวอร์เท่ากัน ทั้งหมดถูกทำลาย`);
      pushFx(state, { kind: "destroy", side: attackerSide, laneIdx: sourceLaneIdx });
      pushFx(state, { kind: "destroy", side: defenderSide, laneIdx: targetLaneIdx });
      opp.field[targetLaneIdx] = [];
      ownZone.splice(ownZone.indexOf(attacker), 1);
      attackerSurvived = false;
    } else if (attacker.curPower > defenderPower) {
      addLog(state, `${attacker.name} (${attacker.curPower}) ชนะ ${names} (${defenderPower}) และทำลายได้ทั้งโซน`);
      pushFx(state, { kind: "destroy", side: defenderSide, laneIdx: targetLaneIdx });
      opp.field[targetLaneIdx] = [];
      attacker.attackedCount++;
    } else {
      addLog(state, `${names} (${defenderPower}) ต้านทาน ${attacker.name} (${attacker.curPower}) ได้ และทำลายมันกลับ`);
      pushFx(state, { kind: "destroy", side: attackerSide, laneIdx: sourceLaneIdx });
      ownZone.splice(ownZone.indexOf(attacker), 1);
      attackerSurvived = false;
    }
  } else {
    opp.life -= attacker.curCritical;
    addLog(state, `${attacker.name} โจมตีตรงใส่ ${opp.name} คริติคอล ${attacker.curCritical} หน่วย`);
    pushFx(state, { kind: "directHit", side: defenderSide, laneIdx: targetLaneIdx });
    attacker.attackedCount++;
  }

  if (attackerSurvived && attacker.doubleAttack && p.mana >= 5 && attacker.attackedCount < attacker.maxAttacks) {
    p.mana -= 5;
    attacker.curPower += 2000;
    attacker.buffUntilEndOfTurn += 2000;
    addLog(state, `${attacker.name} จ่ายมานา 5 ลูก เพื่อโจมตีซ้ำและเพิ่มพาวเวอร์ +2000 จนจบเทิร์น`);
  }

  checkGameOver(state);
  return true;
}
