import type { GameState } from "./types";
import { playMonster, castSpell, attack, resolveEnterDestroy, activateAbility, resolveMultiDestroy, zoneSize } from "./game";

function strongestHumanTarget(human: GameState["players"][0]): { lane: number; uid: string } | null {
  let bestLane = -1;
  let bestUid = "";
  let bestPower = -1;
  human.field.forEach((zone, i) => {
    zone.forEach((m) => {
      if (m.curPower > bestPower) {
        bestPower = m.curPower;
        bestLane = i;
        bestUid = m.uid;
      }
    });
  });
  return bestLane >= 0 ? { lane: bestLane, uid: bestUid } : null;
}

export function runAITurnPlanning(state: GameState): void {
  const ai = state.players[1];
  const human = state.players[0];

  let progressed = true;
  let guard = 0;
  while (progressed && guard < 20) {
    progressed = false;
    guard++;

    if (state.pendingEnter && state.pendingEnter.side === 1) {
      const target = strongestHumanTarget(human);
      if (target) resolveEnterDestroy(state, target.lane, target.uid);
      progressed = true;
      continue;
    }

    if (state.pendingMultiDestroy && state.pendingMultiDestroy.casterSide === 1) {
      const target = strongestHumanTarget(human);
      if (target) resolveMultiDestroy(state, target.lane, target.uid);
      else state.pendingMultiDestroy = null;
      progressed = true;
      continue;
    }

    const activatable = ai.field
      .flatMap((zone, laneIdx) => zone.map((m) => ({ m, laneIdx })))
      .find(({ m }) => m.activatedAbility && !m.sick && ai.mana >= m.activatedAbility.cost && human.field.some((z) => z.length > 0));
    if (activatable) {
      activateAbility(state, 1, activatable.laneIdx, activatable.m.uid);
      progressed = true;
      continue;
    }

    const monsterCards = ai.hand.filter((c) => c.def.type === "monster" && ai.mana >= c.def.cost);
    const laneForCard = (size: number): number => {
      if (size === 3) {
        const empty = ai.field.findIndex((z) => z.length === 0);
        return empty >= 0 ? empty : 0; // no empty lane left: clear lane 0 to make room
      }
      // Prefer spreading into a fully empty zone before stacking onto an occupied one.
      const empty = ai.field.findIndex((z) => z.length === 0);
      if (empty >= 0) return empty;
      return ai.field.findIndex((z) => zoneSize(z) + size <= 3);
    };
    if (monsterCards.length) {
      monsterCards.sort((a, b) => (b.def as any).cost - (a.def as any).cost);
      const chosen = monsterCards.find((c) => c.def.type === "monster" && laneForCard(c.def.size) >= 0);
      if (chosen && chosen.def.type === "monster") {
        const lane = laneForCard(chosen.def.size);
        if (lane >= 0 && playMonster(state, 1, chosen.uid, lane)) {
          progressed = true;
          continue;
        }
      }
    }

    const destroySingle = ai.hand.find((c) => c.def.type === "spell" && c.def.effect === "destroySingle" && ai.mana >= c.def.cost);
    if (destroySingle && destroySingle.def.type === "spell") {
      const threshold = destroySingle.def.val;
      let bestLane = -1;
      let bestUid = "";
      let bestPower = -1;
      human.field.forEach((zone, i) => {
        zone.forEach((m) => {
          if (m.curPower <= threshold && m.curPower > bestPower) {
            bestPower = m.curPower;
            bestLane = i;
            bestUid = m.uid;
          }
        });
      });
      if (bestLane >= 0) {
        castSpell(state, 1, destroySingle.uid, { kind: "monster", playerIdx: 0, laneIdx: bestLane, monsterUid: bestUid });
        progressed = true;
        continue;
      }
    }

    const sweep = ai.hand.find((c) => c.def.type === "spell" && c.def.effect === "destroySweep" && ai.mana >= c.def.cost);
    if (sweep && sweep.def.type === "spell") {
      const hits = human.field.reduce((n, zone) => n + zone.filter((m) => m.curPower <= (sweep.def as any).val).length, 0);
      if (hits >= 2) {
        castSpell(state, 1, sweep.uid, null);
        progressed = true;
        continue;
      }
    }

    const nameDmg = ai.hand.find((c) => c.def.type === "spell" && c.def.effect === "conditionalNameDamage" && ai.mana >= c.def.cost);
    if (nameDmg && nameDmg.def.type === "spell") {
      const hasTarget = human.field.some((z) => z.some((m) => nameDmg.def.type === "spell" && nameDmg.def.nameContains && m.name.includes(nameDmg.def.nameContains)));
      if (hasTarget) {
        castSpell(state, 1, nameDmg.uid, null);
        progressed = true;
        continue;
      }
    }

    const drainCard = ai.hand.find((c) => c.def.type === "spell" && c.def.effect === "manaDrain" && ai.mana >= c.def.cost);
    if (drainCard && human.mana >= 2) {
      castSpell(state, 1, drainCard.uid, null);
      progressed = true;
      continue;
    }

    const boltCard = ai.hand.find((c) => c.def.type === "spell" && c.def.effect === "boltFace" && ai.mana >= c.def.cost);
    if (boltCard && boltCard.def.type === "spell" && human.life <= boltCard.def.val) {
      castSpell(state, 1, boltCard.uid, { kind: "face", playerIdx: 0 });
      progressed = true;
      continue;
    }

    const healCard = ai.hand.find((c) => c.def.type === "spell" && c.def.effect === "heal" && ai.mana >= c.def.cost);
    if (healCard && ai.life <= 6) {
      castSpell(state, 1, healCard.uid, null);
      progressed = true;
      continue;
    }

    const drawCard = ai.hand.find((c) => c.def.type === "spell" && c.def.effect === "draw" && ai.mana >= c.def.cost);
    if (drawCard && ai.mana >= ai.maxMana) {
      castSpell(state, 1, drawCard.uid, null);
      progressed = true;
      continue;
    }

    if (boltCard && ai.mana >= ai.maxMana) {
      castSpell(state, 1, boltCard.uid, { kind: "face", playerIdx: 0 });
      progressed = true;
      continue;
    }
  }
}

/** A center-zone attacker can swing at either enemy flank; pick whichever is open or winnable. */
function pickTargetLane(sourceLaneIdx: number, power: number, human: GameState["players"][0]): number {
  if (sourceLaneIdx !== 1) return sourceLaneIdx;
  const flanks = [0, 2];
  const empty = flanks.find((l) => human.field[l].length === 0);
  if (empty !== undefined) return empty;
  const winnable = flanks.find((l) => power >= human.field[l].reduce((sum, d) => sum + d.curPower, 0));
  return winnable ?? -1;
}

export function runAITurnAttacks(state: GameState): void {
  const ai = state.players[1];
  const human = state.players[0];

  ai.field.forEach((zoneAtStart, sourceLaneIdx) => {
    const uids = zoneAtStart.map((m) => m.uid);
    uids.forEach((uid) => {
      // A monster attacks at most maxAttacks (<=2) times; the guard is just a hard safety cap.
      for (let guard = 0; guard < 3; guard++) {
        if (state.over) return;
        const current = ai.field[sourceLaneIdx].find((m) => m.uid === uid);
        if (!current || current.sick || current.attackedCount >= current.maxAttacks) break;
        const targetLaneIdx = pickTargetLane(sourceLaneIdx, current.curPower, human);
        if (targetLaneIdx < 0) break;
        const defenders = human.field[targetLaneIdx];
        if (defenders.length === 0) {
          attack(state, 1, sourceLaneIdx, uid, targetLaneIdx);
          continue;
        }
        const defenderPower = defenders.reduce((sum, d) => sum + d.curPower, 0);
        if (current.curPower >= defenderPower) {
          attack(state, 1, sourceLaneIdx, uid, targetLaneIdx);
        } else {
          break;
        }
      }
    });
  });
}
