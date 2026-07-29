import "./style.css";
import type { GameState, GameMode, Player, PlayerIndex, HandCard, FieldMonster, Zone } from "./types";
import { createGame, endTurn, playMonster, castSpell, attack, resolveEnterDestroy, pushFx, zoneSize } from "./game";
import { runAITurnPlanning, runAITurnAttacks } from "./ai";
import { runFx } from "./fx";

let state: GameState | null = null;
let mode: GameMode | null = null;
let selectedAttacker: { laneIdx: number; uid: string } | null = null;
let selectedHandUid: string | null = null;

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <div class="wrap">
    <h1 class="title">ศึกสัญญามอนสเตอร์</h1>
    <div class="subtitle">เกมการ์ดปะทะพันธมิตรอสูร</div>

    <div class="topbar">
      <div id="turnInfo">—</div>
      <div class="mode-select" id="modeSelect">
        <button data-mode="ai">ปะทะบอท AI</button>
        <button data-mode="hotseat">เล่นสองคน (ผลัดเครื่อง)</button>
      </div>
    </div>

    <div id="game" class="hidden">
      <div class="player-bar" id="oppBar"></div>
      <div class="battlefield">
        <div class="lanes" id="oppLanes"></div>
        <div class="lane-divider"></div>
        <div class="lanes" id="selfLanes"></div>
      </div>
      <div class="player-bar" id="selfBar"></div>
      <div class="hint" id="hint"></div>
      <div class="hand-area">
        <div class="hand-label" id="handLabel">มือไพ่</div>
        <div class="hand" id="hand"></div>
      </div>
      <div class="actions">
        <button class="primary" id="endTurnBtn">จบเทิร์น</button>
        <button id="restartBtn">เริ่มใหม่</button>
      </div>
      <div class="log" id="log"></div>
    </div>
  </div>

  <div class="overlay hidden" id="overlay">
    <div class="box" id="overBox">
      <h2 id="overTitle">ชัยชนะ</h2>
      <p id="overText">จบเกมแล้ว</p>
      <button class="primary" id="overRestart">เล่นอีกครั้ง</button>
    </div>
  </div>
`;

const $ = <T extends Element>(sel: string): T => document.querySelector<T>(sel)!;

function backToMenu(): void {
  state = null;
  mode = null;
  $<HTMLDivElement>("#game").classList.add("hidden");
  $<HTMLDivElement>("#modeSelect").classList.remove("hidden");
}

function startGame(m: GameMode): void {
  mode = m;
  state = createGame(m);
  selectedAttacker = null;
  selectedHandUid = null;
  renderWithFx();
  maybeRunAI();
}

function maybeRunAI(): void {
  if (!state || state.over) return;
  const acting = state.players[state.active];
  if (!acting.isAI) return;
  setTimeout(() => {
    if (!state) return;
    try {
      runAITurnPlanning(state);
    } catch (e) {
      console.error("AI planning error:", e);
    }
    renderWithFx();
    setTimeout(() => {
      if (!state) return;
      try {
        runAITurnAttacks(state);
      } catch (e) {
        console.error("AI attack error:", e);
      }
      renderWithFx();
      setTimeout(() => {
        if (!state || state.over) return;
        endTurn(state);
        renderWithFx();
        maybeRunAI();
      }, 500);
    }, 550);
  }, 650);
}

function tribeHue(tribe: string): number {
  let hash = 0;
  for (let i = 0; i < tribe.length; i++) hash = (hash * 31 + tribe.charCodeAt(i)) >>> 0;
  return hash % 360;
}

function tribeGlyph(tribe: string): string {
  return tribe.charAt(0);
}

function cardHTML(hc: HandCard, affordable: boolean, selected: boolean): string {
  const def = hc.def;
  const cls = ["card"];
  if (!affordable) cls.push("unaffordable");
  if (selected) cls.push("selected");
  if (def.type === "monster") {
    const sizeBadge = `<div class="size-badge">S${def.size}</div>`;
    if (def.image) {
      cls.push("monster-card", "has-art");
      return `<div class="${cls.join(" ")}" data-uid="${hc.uid}" style="background-image:url('${def.image}')">
        <div class="cost">${def.cost}</div>
        ${sizeBadge}
      </div>`;
    }
    cls.push("monster-card", "sigil");
    return `<div class="${cls.join(" ")}" data-uid="${hc.uid}" style="--hue:${tribeHue(def.tribe)}">
      <div class="cost">${def.cost}</div>
      ${sizeBadge}
      <span class="sigil-glyph">${tribeGlyph(def.tribe)}</span>
      <div class="card-footer">
        <div class="cname">${def.name}</div>
        <div class="ctribe">${def.tribe}</div>
        <div class="cdesc">พาวเวอร์ ${def.power.toLocaleString("th-TH")} / คริติคอล ${def.critical}</div>
        ${def.skillText ? `<div class="cskill">${def.skillText}</div>` : ""}
      </div>
    </div>`;
  }
  return `<div class="${cls.join(" ")}" data-uid="${hc.uid}">
    <div class="cost">${def.cost}</div>
    <div class="cname">${def.name}</div>
    <div class="ctype">เวทมนตร์</div>
    <div class="cdesc">${def.desc}</div>
  </div>`;
}

function singleMonsterHTML(side: "opp" | "self", m: FieldMonster): string {
  const cls = ["mcard"];
  if (m.sick || m.attackedCount >= m.maxAttacks) cls.push("sick");
  if (side === "self" && selectedAttacker && selectedAttacker.uid === m.uid) cls.push("selected");
  const liveStats = `<div class="mcard-live-stats"><span class="pow">⚔ ${m.curPower.toLocaleString("th-TH")}</span><span class="crit">✦ ${m.curCritical}</span></div>`;
  const restLabel = m.sick ? " · พักตัว" : m.attackedCount >= m.maxAttacks ? " · โจมตีแล้ว" : "";

  if (m.image) {
    cls.push("has-art");
    return `<div class="${cls.join(" ")}" data-uid="${m.uid}" style="background-image:url('${m.image}')">
      <div class="mcard-tag">${restLabel}</div>
      ${liveStats}
    </div>`;
  }
  cls.push("sigil");
  return `<div class="${cls.join(" ")}" data-uid="${m.uid}" style="--hue:${tribeHue(m.tribe)}">
    <div class="mcard-tag">${restLabel}</div>
    <span class="sigil-glyph">${tribeGlyph(m.tribe)}</span>
    <div class="card-footer">
      <div class="cname">${m.name}</div>
      <div class="ctribe">${m.tribe}</div>
      ${liveStats}
    </div>
  </div>`;
}

function zoneHTML(side: "opp" | "self", laneIdx: number, zone: Zone): string {
  const label = ["ซ้าย", "กลาง", "ขวา"][laneIdx];
  if (zone.length === 0) return `<div class="lane-empty-label">${label}</div>`;
  const sizeBadge = `<div class="zone-size-badge">${zoneSize(zone)}/3</div>`;
  const cards = zone.map((m) => singleMonsterHTML(side, m)).join("");
  return `${sizeBadge}<div class="lane-label">${label}</div>${cards}`;
}

function playerBarHTML(p: Player): string {
  const manaDots = Array.from({ length: 10 }, (_, i) => `<span class="dot ${i < p.mana ? "on" : ""}"></span>`).join("");
  const hpPct = Math.max(0, (p.life / p.maxLife) * 100);
  return `
    <div class="name">${p.name}</div>
    <div class="stat"><span class="life-icon"></span><div class="bar-track"><div class="bar-fill hp" style="width:${hpPct}%"></div></div> ${p.life}/${p.maxLife}</div>
    <div class="spacer"></div>
    <div class="stat">มานา ${p.mana}/${p.maxMana} <div class="dot-mana">${manaDots}</div></div>
  `;
}

function render(): void {
  if (!state) return;
  $<HTMLDivElement>("#game").classList.remove("hidden");
  $<HTMLDivElement>("#modeSelect").classList.add("hidden");

  const top = state.players[1];
  const bottom = state.players[0];
  const activeName = state.players[state.active].name;
  $("#turnInfo").innerHTML = `เทิร์นที่ ${state.turn} — ตาของ <strong>${activeName}</strong>`;

  $("#oppBar").innerHTML = playerBarHTML(top);
  $("#selfBar").innerHTML = playerBarHTML(bottom);

  const curPlayer = state.players[state.active];
  const curHandCard = selectedHandUid ? curPlayer.hand.find((c) => c.uid === selectedHandUid) : null;
  const pendingEnter = state.pendingEnter;

  // pendingEnter always targets the field belonging to the *other* player.
  const enterTargetsTop = pendingEnter !== null && pendingEnter.side === 0;
  const enterTargetsBottom = pendingEnter !== null && pendingEnter.side === 1;
  const wantsCenterFace = !pendingEnter && !!curHandCard && curHandCard.def.type === "spell" && curHandCard.def.effect === "boltFace";

  $("#oppLanes").innerHTML = top.field
    .map((zone, i) => {
      let targetable = false;
      if (enterTargetsTop) targetable = zone.length > 0;
      else if (wantsCenterFace) targetable = i === 1;
      else if (!pendingEnter && curHandCard && curHandCard.def.type === "spell" && curHandCard.def.effect === "destroySingle") targetable = zone.length > 0;
      else if (!pendingEnter && selectedAttacker && selectedAttacker.laneIdx === i) targetable = true;
      return `<div class="lane-slot ${targetable ? "targetable" : ""}" data-side="opp" data-lane="${i}">${zoneHTML("opp", i, zone)}</div>`;
    })
    .join("");

  $("#selfLanes").innerHTML = bottom.field
    .map((zone, i) => {
      let targetable = false;
      if (enterTargetsBottom) targetable = zone.length > 0;
      else if (!pendingEnter && curHandCard && curHandCard.def.type === "spell" && curHandCard.def.effect === "buffPower") targetable = zone.length > 0;
      const fitsMonster = !pendingEnter && curHandCard && curHandCard.def.type === "monster" && (curHandCard.def.size === 3 || zoneSize(zone) + curHandCard.def.size <= 3);
      const canSelectAttacker = !pendingEnter && i !== 1 && zone.some((m) => !m.sick && m.attackedCount < m.maxAttacks);
      const cls = [canSelectAttacker ? "selectable" : "", targetable ? "targetable" : "", fitsMonster ? "targetable" : ""].filter(Boolean).join(" ");
      return `<div class="lane-slot ${cls}" data-side="self" data-lane="${i}">${zoneHTML("self", i, zone)}</div>`;
    })
    .join("");

  $("#handLabel").textContent = mode === "hotseat" ? `มือไพ่ของ${curPlayer.name}` : "มือไพ่ของคุณ";
  const showHand = !pendingEnter && (mode === "hotseat" ? true : state.active === 0);
  $("#hand").innerHTML = showHand
    ? curPlayer.hand.map((hc) => cardHTML(hc, curPlayer.mana >= hc.def.cost, selectedHandUid === hc.uid)).join("")
    : pendingEnter
    ? `<div class="hint">กำลังเลือกเป้าหมายทักษะ…</div>`
    : `<div class="hint">คู่ต่อสู้กำลังคิด…</div>`;

  ($("#endTurnBtn") as HTMLButtonElement).disabled = state.over || !!pendingEnter || (mode === "ai" && state.active === 1);

  $("#log").innerHTML = state.log
    .slice(0, 20)
    .map((l) => `<div>${l}</div>`)
    .join("");

  let hint = "";
  if (pendingEnter) {
    hint = "เลือกการ์ดฝ่ายตรงข้ามที่ต้องการทำลายด้วยทักษะลงสนาม";
  } else if (curHandCard) {
    if (curHandCard.def.type === "monster") hint = `เลือกโซนที่มีที่ว่างพอ (ไซส์รวมไม่เกิน 3) เพื่อเรียกลงสนาม — ไซส์ 3 จะเคลียร์โซนนั้นทั้งหมด`;
    else if (curHandCard.def.effect === "destroySingle") hint = "เลือกมอนสเตอร์ฝ่ายตรงข้ามที่จะทำลาย";
    else if (curHandCard.def.effect === "buffPower") hint = "เลือกมอนสเตอร์ของคุณเพื่อเสริมพลัง";
    else if (curHandCard.def.effect === "boltFace") hint = "คลิกช่องกลางฝั่งคู่ต่อสู้เพื่อยิงใส่ชีวิตโดยตรง";
  } else if (selectedAttacker) {
    hint = "คลิกโซนคู่ต่อสู้ในเลนเดียวกันเพื่อโจมตี";
  }
  $("#hint").textContent = hint;

  attachHandlers();
}

function renderWithFx(): void {
  if (!state) return;
  (window as any).__debugState = state;
  render();
  const events = state.fx;
  if (events.length) {
    state.fx = [];
    requestAnimationFrame(() => runFx(events));
  }
  if (state.over) {
    const [a, b] = state.players;
    const winner = a.life <= 0 ? b : a;
    const loser = a.life <= 0 ? a : b;
    const humanWon = winner === state.players[0];
    showOverlay(humanWon ? `${winner.name} ชนะ!` : `${winner.name} ชนะ!`, `${loser.name} หมดชีวิต — จบเกม`, humanWon);
  }
}

function attachHandlers(): void {
  document.querySelectorAll<HTMLDivElement>("#hand .card").forEach((el) => {
    el.onclick = () => onHandClick(el.dataset.uid!);
  });
  document.querySelectorAll<HTMLDivElement>(".lane-slot").forEach((el) => {
    el.onclick = (ev) => {
      const side = el.dataset.side as "opp" | "self";
      const laneIdx = parseInt(el.dataset.lane!, 10);
      const mcardEl = (ev.target as HTMLElement).closest<HTMLElement>(".mcard[data-uid]");
      onLaneClick(side, laneIdx, mcardEl?.dataset.uid ?? null);
    };
  });
}

function onHandClick(uid: string): void {
  if (!state || state.over || state.pendingEnter) return;
  const acting = state.active;
  const p = state.players[acting];
  const card = p.hand.find((c) => c.uid === uid);
  if (!card || p.mana < card.def.cost) return;

  if (card.def.type === "monster") {
    selectedHandUid = selectedHandUid === uid ? null : uid;
    selectedAttacker = null;
    render();
    return;
  }

  if (card.def.effect === "heal" || card.def.effect === "draw" || card.def.effect === "destroySweep") {
    castSpell(state, acting, uid, null);
    selectedHandUid = null;
    renderWithFx();
    return;
  }

  selectedHandUid = selectedHandUid === uid ? null : uid;
  selectedAttacker = null;
  render();
}

function onLaneClick(side: "opp" | "self", laneIdx: number, uid: string | null): void {
  if (!state || state.over) return;

  if (state.pendingEnter) {
    const targetSide = state.pendingEnter.side === 0 ? "opp" : "self";
    if (side === targetSide) {
      const oppIdx = (1 - state.pendingEnter.side) as PlayerIndex;
      const zone = state.players[oppIdx].field[laneIdx];
      const resolvedUid = uid ?? zone[0]?.uid;
      if (resolvedUid) {
        resolveEnterDestroy(state, laneIdx, resolvedUid);
        renderWithFx();
      }
    }
    return;
  }

  const acting = state.active as PlayerIndex;
  const p = state.players[acting];
  const oppIdx = (1 - acting) as PlayerIndex;

  if (selectedHandUid) {
    const card = p.hand.find((c) => c.uid === selectedHandUid);
    if (!card) {
      selectedHandUid = null;
      render();
      return;
    }

    if (card.def.type === "monster") {
      if (side === "self") {
        const zone = p.field[laneIdx];
        const fits = card.def.size === 3 || zoneSize(zone) + card.def.size <= 3;
        if (fits) {
          playMonster(state, acting, selectedHandUid, laneIdx);
          selectedHandUid = null;
        }
      }
      renderWithFx();
      return;
    }

    if (card.def.effect === "boltFace") {
      if (side === "opp" && laneIdx === 1) {
        castSpell(state, acting, selectedHandUid, { kind: "face", playerIdx: oppIdx });
        selectedHandUid = null;
      }
      renderWithFx();
      return;
    }

    if (card.def.effect === "destroySingle") {
      if (side === "opp" && uid) {
        castSpell(state, acting, selectedHandUid, { kind: "monster", playerIdx: oppIdx, laneIdx, monsterUid: uid });
        selectedHandUid = null;
      }
      renderWithFx();
      return;
    }

    if (card.def.effect === "buffPower") {
      if (side === "self" && uid) {
        castSpell(state, acting, selectedHandUid, { kind: "monster", playerIdx: acting, laneIdx, monsterUid: uid });
        selectedHandUid = null;
      }
      renderWithFx();
      return;
    }
    return;
  }

  if (side === "self") {
    if (!uid || laneIdx === 1) return;
    const m = p.field[laneIdx].find((mm) => mm.uid === uid);
    if (m && !m.sick && m.attackedCount < m.maxAttacks) {
      selectedAttacker = selectedAttacker && selectedAttacker.uid === uid ? null : { laneIdx, uid };
      render();
    }
    return;
  }

  if (side === "opp" && selectedAttacker) {
    if (laneIdx === selectedAttacker.laneIdx) {
      attack(state, acting, selectedAttacker.laneIdx, selectedAttacker.uid);
      selectedAttacker = null;
      renderWithFx();
      maybeRunAI();
    }
  }
}

function showOverlay(title: string, text: string, humanWon: boolean): void {
  $("#overTitle").textContent = title;
  $("#overText").textContent = text;
  const box = $<HTMLDivElement>("#overBox");
  box.classList.remove("victory", "defeat");
  box.classList.add(humanWon ? "victory" : "defeat");
  $<HTMLDivElement>("#overlay").classList.remove("hidden");
  if (state) pushFx(state, { kind: humanWon ? "victory" : "defeat" });
  const events = state ? state.fx.splice(0) : [];
  if (events.length) requestAnimationFrame(() => runFx(events));
}
function hideOverlay(): void {
  $<HTMLDivElement>("#overlay").classList.add("hidden");
}

$("#endTurnBtn").addEventListener("click", () => {
  if (!state || state.over || state.pendingEnter) return;
  endTurn(state);
  renderWithFx();
  maybeRunAI();
});

$("#restartBtn").addEventListener("click", backToMenu);
$("#overRestart").addEventListener("click", () => {
  hideOverlay();
  backToMenu();
});

document.querySelectorAll<HTMLButtonElement>("#modeSelect button").forEach((btn) => {
  btn.addEventListener("click", () => startGame(btn.dataset.mode as GameMode));
});
