import "./style.css";
import type { GameState, GameMode, Player, PlayerIndex, HandCard, FieldMonster, Zone } from "./types";
import { createGame, endTurn, playMonster, castSpell, attack, resolveEnterDestroy, activateAbility, resolveMultiDestroy, pushFx, zoneSize } from "./game";
import { runAITurnPlanning, runAITurnAttacks } from "./ai";
import { runFx } from "./fx";

let state: GameState | null = null;
let mode: GameMode | null = null;
let selectedAttacker: { laneIdx: number; uid: string } | null = null;
let selectedHandUid: string | null = null;
let zoomActions: { label: string; primary?: boolean; run: () => void }[] = [];

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <div class="wrap">
    <div id="menuScreen" class="menu-screen">
      <div class="menu-glow"></div>
      <h1 class="title">ศึกสัญญามอนสเตอร์</h1>
      <div class="subtitle">เกมการ์ดปะทะพันธมิตรอสูร — เรียกร่างสัตว์ทรงพลัง ปะทะเดิมพันชีวิต</div>

      <div class="mode-cards" id="modeSelect">
        <button class="mode-card" data-mode="ai">
          <span class="mode-card-glyph">⚔</span>
          <span class="mode-card-title">ปะทะบอท AI</span>
          <span class="mode-card-desc">เล่นคนเดียว ดวลกับคู่ต่อสู้อัตโนมัติ</span>
        </button>
        <button class="mode-card" data-mode="hotseat">
          <span class="mode-card-glyph">⚡</span>
          <span class="mode-card-title">เล่นสองคน</span>
          <span class="mode-card-desc">ผลัดกันเล่นบนเครื่องเดียวกัน</span>
        </button>
      </div>
    </div>

    <div id="game" class="hidden">
      <div class="topbar"><div id="turnInfo">—</div></div>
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

  <div class="zoom-overlay hidden" id="cardZoomOverlay">
    <div class="zoom-card" id="cardZoomBody"></div>
  </div>

  <aside class="howto-panel" id="howtoPanel">
    <div class="howto-title">วิธีเล่นโดยย่อ</div>
    <ul>
      <li>คลิกการ์ดเพื่อดูรายละเอียดเต็ม แล้วกดปุ่มยืนยันเพื่อใช้งาน</li>
      <li>แต่ละโซนใส่มอนสเตอร์ได้ ไซส์รวมไม่เกิน 3 — การ์ดไซส์ 3 จะเคลียร์โซนนั้นทั้งหมดก่อนลง</li>
      <li>ช่องกลางของคู่ต่อสู้ถูกโจมตีไม่ได้เลย แต่มอนสเตอร์ในช่องกลางของคุณโจมตีออกซ้ายหรือขวาได้</li>
      <li>ปะทะกัน: พาวเวอร์สูงกว่าชนะ เท่ากันตายทั้งคู่</li>
      <li>ไม่มีมอนสเตอร์ขวาง = โดนคริติคอลเข้าชีวิตตรง</li>
    </ul>
  </aside>
`;

const $ = <T extends Element>(sel: string): T => document.querySelector<T>(sel)!;

function backToMenu(): void {
  state = null;
  mode = null;
  $<HTMLDivElement>("#game").classList.add("hidden");
  $<HTMLDivElement>("#menuScreen").classList.remove("hidden");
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
  if (def.image) {
    cls.push("has-art");
    return `<div class="${cls.join(" ")}" data-uid="${hc.uid}" style="background-image:url('${def.image}')">
      <div class="cost">${def.cost}</div>
    </div>`;
  }
  return `<div class="${cls.join(" ")}" data-uid="${hc.uid}">
    <div class="cost">${def.cost}</div>
    <div class="cname">${def.name}</div>
    <div class="ctype">เวทมนตร์</div>
    <div class="cdesc">${def.desc}</div>
  </div>`;
}

function canActivate(side: "opp" | "self", m: FieldMonster): boolean {
  if (!state || !m.activatedAbility || m.sick || state.pendingEnter || state.pendingMultiDestroy) return false;
  const isOwnTurnSide = (side === "self" && state.active === 0) || (side === "opp" && state.active === 1);
  if (!isOwnTurnSide) return false;
  return state.players[state.active].mana >= m.activatedAbility.cost;
}

function singleMonsterHTML(side: "opp" | "self", m: FieldMonster): string {
  const cls = ["mcard"];
  if (m.sick || m.attackedCount >= m.maxAttacks) cls.push("sick");
  if (side === "self" && selectedAttacker && selectedAttacker.uid === m.uid) cls.push("selected");
  const liveStats = `<div class="mcard-live-stats"><span class="pow">⚔ ${m.curPower.toLocaleString("th-TH")}</span><span class="crit">✦ ${m.curCritical}</span></div>`;
  const restLabel = m.sick ? " · พักตัว" : m.attackedCount >= m.maxAttacks ? " · โจมตีแล้ว" : "";
  const skillBtn =
    m.activatedAbility && canActivate(side, m)
      ? `<button type="button" class="mcard-skill-btn" data-uid="${m.uid}">⚡${m.activatedAbility.cost}</button>`
      : "";

  if (m.image) {
    cls.push("has-art");
    return `<div class="${cls.join(" ")}" data-uid="${m.uid}" style="background-image:url('${m.image}')">
      <div class="mcard-tag">${restLabel}</div>
      ${liveStats}
      ${skillBtn}
    </div>`;
  }
  cls.push("sigil");
  return `<div class="${cls.join(" ")}" data-uid="${m.uid}" style="--hue:${tribeHue(m.tribe)}">
    <div class="mcard-tag">${restLabel}</div>
    <span class="sigil-glyph">${tribeGlyph(m.tribe)}</span>
    ${skillBtn}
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

function zoomArtHTML(image: string | undefined, tribe: string): string {
  if (image) return `<div class="zoom-art has-art" style="background-image:url('${image}')"></div>`;
  return `<div class="zoom-art sigil" style="--hue:${tribeHue(tribe)}"><span class="sigil-glyph">${tribeGlyph(tribe)}</span></div>`;
}

function openZoom(artHtml: string, infoHtml: string, actions: { label: string; primary?: boolean; run: () => void }[]): void {
  zoomActions = actions;
  const buttonsHtml = actions
    .map((a, i) => `<button type="button" class="${a.primary ? "primary" : ""}" data-zoom-action="${i}">${a.label}</button>`)
    .join("");
  $("#cardZoomBody").innerHTML = `
    ${artHtml}
    <div class="zoom-info">
      ${infoHtml}
      <div class="zoom-actions">${buttonsHtml}<button type="button" data-zoom-action="cancel">ปิด</button></div>
    </div>
  `;
  $<HTMLDivElement>("#cardZoomOverlay").classList.remove("hidden");
  document.querySelectorAll<HTMLButtonElement>("#cardZoomBody [data-zoom-action]").forEach((btn) => {
    btn.onclick = () => {
      const idx = btn.dataset.zoomAction;
      if (idx === "cancel") {
        closeZoom();
        return;
      }
      const action = zoomActions[parseInt(idx!, 10)];
      closeZoom();
      action.run();
    };
  });
}

function closeZoom(): void {
  $<HTMLDivElement>("#cardZoomOverlay").classList.add("hidden");
  zoomActions = [];
}

function openZoomForHandCard(uid: string): void {
  if (!state) return;
  const p = state.players[state.active];
  const hc = p.hand.find((c) => c.uid === uid);
  if (!hc) return;
  const def = hc.def;
  const affordable = p.mana >= def.cost;

  if (def.type === "monster") {
    const info = `
      <div class="zoom-name">${def.name}</div>
      <div class="zoom-tribe">${def.tribe} · ไซส์ ${def.size} · ต้นทุน ${def.cost} มานา</div>
      <div class="zoom-stats">พาวเวอร์ ${def.power.toLocaleString("th-TH")} / คริติคอล ${def.critical}</div>
      ${def.skillText ? `<div class="zoom-skill">${def.skillText}</div>` : `<div class="zoom-skill zoom-skill-none">ไม่มีสกิลพิเศษ</div>`}
      ${!affordable ? `<div class="zoom-warn">มานาไม่พอ</div>` : ""}
    `;
    const actions = affordable
      ? [
          {
            label: "เลือกวางลงสนาม",
            primary: true,
            run: () => {
              selectedHandUid = uid;
              selectedAttacker = null;
              render();
            },
          },
        ]
      : [];
    openZoom(zoomArtHTML(def.image, def.tribe), info, actions);
    return;
  }

  const info = `
    <div class="zoom-name">${def.name}</div>
    <div class="zoom-tribe">เวทมนตร์ · ต้นทุน ${def.cost} มานา</div>
    <div class="zoom-skill">${def.desc}</div>
    ${!affordable ? `<div class="zoom-warn">มานาไม่พอ</div>` : ""}
  `;
  const instant = def.effect === "heal" || def.effect === "draw" || def.effect === "destroySweep" || def.effect === "manaDrain" || def.effect === "conditionalNameDamage";
  const actions = affordable
    ? [
        {
          label: instant ? "ร่ายทันที" : "เลือกใช้การ์ดนี้",
          primary: true,
          run: () => {
            if (!state) return;
            if (instant) {
              castSpell(state, state.active as PlayerIndex, uid, null);
              renderWithFx();
            } else {
              selectedHandUid = uid;
              selectedAttacker = null;
              render();
            }
          },
        },
      ]
    : [];
  openZoom(zoomArtHTML(def.image, "เวทมนตร์"), info, actions);
}

function openZoomForFieldMonster(side: "opp" | "self", laneIdx: number, uid: string): void {
  if (!state) return;
  const owner = side === "self" ? state.players[0] : state.players[1];
  const m = owner.field[laneIdx].find((mm) => mm.uid === uid);
  if (!m) return;
  const restLabel = m.sick ? "พักตัว (เพิ่งลงสนาม)" : m.attackedCount >= m.maxAttacks ? "โจมตีแล้วในเทิร์นนี้" : "พร้อมโจมตี";
  const info = `
    <div class="zoom-name">${m.name}</div>
    <div class="zoom-tribe">${m.tribe} · ไซส์ ${m.size} · ${restLabel}</div>
    <div class="zoom-stats">พาวเวอร์ ${m.curPower.toLocaleString("th-TH")} / คริติคอล ${m.curCritical}</div>
    ${m.skillText ? `<div class="zoom-skill">${m.skillText}</div>` : `<div class="zoom-skill zoom-skill-none">ไม่มีสกิลพิเศษ</div>`}
  `;
  const actions: { label: string; primary?: boolean; run: () => void }[] = [];
  const isOwnTurnSide = (side === "self" && state.active === 0) || (side === "opp" && state.active === 1);
  if (isOwnTurnSide && !m.sick && m.attackedCount < m.maxAttacks) {
    actions.push({
      label: "เลือกเป็นผู้โจมตี",
      primary: true,
      run: () => {
        selectedAttacker = { laneIdx, uid };
        render();
      },
    });
  }
  if (m.activatedAbility && canActivate(side, m)) {
    const cost = m.activatedAbility.cost;
    actions.push({
      label: `ใช้สกิล (จ่าย ${cost} มานา)`,
      run: () => onActivateSkill(laneIdx, uid),
    });
  }
  openZoom(zoomArtHTML(m.image, m.tribe), info, actions);
}

function hasAnyAction(s: GameState, actingIdx: PlayerIndex): boolean {
  const p = s.players[actingIdx];

  const canPlayAnyCard = p.hand.some((hc) => {
    if (p.mana < hc.def.cost) return false;
    if (hc.def.type === "monster") {
      const size = hc.def.size;
      return p.field.some((zone) => size === 3 || zoneSize(zone) + size <= 3);
    }
    return true; // every current spell effect can always be legally cast when affordable
  });
  if (canPlayAnyCard) return true;

  const canAttack = p.field.some((zone) => zone.some((m) => !m.sick && m.attackedCount < m.maxAttacks));
  if (canAttack) return true;

  const canActivateAny = p.field.some((zone) => zone.some((m) => m.activatedAbility && !m.sick && p.mana >= m.activatedAbility.cost));
  return canActivateAny;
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
  $<HTMLDivElement>("#menuScreen").classList.add("hidden");

  const top = state.players[1];
  const bottom = state.players[0];
  const activeName = state.players[state.active].name;
  $("#turnInfo").innerHTML = `เทิร์นที่ ${state.turn} — ตาของ <strong>${activeName}</strong>`;

  $("#oppBar").innerHTML = playerBarHTML(top);
  $("#selfBar").innerHTML = playerBarHTML(bottom);

  const curPlayer = state.players[state.active];
  const curHandCard = selectedHandUid ? curPlayer.hand.find((c) => c.uid === selectedHandUid) : null;
  const pendingEnter = state.pendingEnter;
  const pendingMulti = state.pendingMultiDestroy;
  const anyPending = !!pendingEnter || !!pendingMulti;

  // pendingEnter/pendingMultiDestroy always target the field belonging to the *other* player.
  const pendingCasterSide = pendingEnter?.side ?? pendingMulti?.casterSide ?? null;
  const pendingTargetsTop = pendingCasterSide === 0;
  const pendingTargetsBottom = pendingCasterSide === 1;
  const wantsCenterFace = !anyPending && !!curHandCard && curHandCard.def.type === "spell" && curHandCard.def.effect === "boltFace";

  $("#oppLanes").innerHTML = top.field
    .map((zone, i) => {
      let targetable = false;
      if (pendingCasterSide !== null) targetable = pendingTargetsTop && zone.length > 0;
      else if (wantsCenterFace) targetable = i === 1;
      else if (curHandCard && curHandCard.def.type === "spell" && curHandCard.def.effect === "destroySingle") targetable = zone.length > 0;
      else if (selectedAttacker && i !== 1) targetable = selectedAttacker.laneIdx === 1 || selectedAttacker.laneIdx === i;
      return `<div class="lane-slot ${targetable ? "targetable" : ""}" data-side="opp" data-lane="${i}">${zoneHTML("opp", i, zone)}</div>`;
    })
    .join("");

  $("#selfLanes").innerHTML = bottom.field
    .map((zone, i) => {
      let targetable = false;
      if (pendingCasterSide !== null) targetable = pendingTargetsBottom && zone.length > 0;
      else if (curHandCard && curHandCard.def.type === "spell" && curHandCard.def.effect === "buffPower") targetable = zone.length > 0;
      const fitsMonster = !anyPending && curHandCard && curHandCard.def.type === "monster" && (curHandCard.def.size === 3 || zoneSize(zone) + curHandCard.def.size <= 3);
      const canSelectAttacker = !anyPending && i !== 1 && zone.some((m) => !m.sick && m.attackedCount < m.maxAttacks);
      const cls = [canSelectAttacker ? "selectable" : "", targetable ? "targetable" : "", fitsMonster ? "targetable" : ""].filter(Boolean).join(" ");
      return `<div class="lane-slot ${cls}" data-side="self" data-lane="${i}">${zoneHTML("self", i, zone)}</div>`;
    })
    .join("");

  $("#handLabel").textContent = mode === "hotseat" ? `มือไพ่ของ${curPlayer.name}` : "มือไพ่ของคุณ";
  const showHand = !anyPending && (mode === "hotseat" ? true : state.active === 0);
  $("#hand").innerHTML = showHand
    ? curPlayer.hand.map((hc) => cardHTML(hc, curPlayer.mana >= hc.def.cost, selectedHandUid === hc.uid)).join("")
    : anyPending
    ? `<div class="hint">กำลังเลือกเป้าหมายทักษะ…</div>`
    : `<div class="hint">คู่ต่อสู้กำลังคิด…</div>`;

  ($("#endTurnBtn") as HTMLButtonElement).disabled = state.over || anyPending || (mode === "ai" && state.active === 1);

  $("#log").innerHTML = state.log
    .slice(0, 20)
    .map((l) => `<div>${l}</div>`)
    .join("");

  let hint = "";
  let suggestEndTurn = false;
  const isHumanTurnToAct = !state.over && !anyPending && (mode === "hotseat" || state.active === 0);
  if (pendingEnter) {
    hint = "เลือกการ์ดฝ่ายตรงข้ามที่ต้องการทำลายด้วยทักษะลงสนาม";
  } else if (pendingMulti) {
    hint = `เลือกเป้าหมายที่จะทำลายอีก ${pendingMulti.remaining} ใบ`;
  } else if (curHandCard) {
    if (curHandCard.def.type === "monster") hint = `เลือกโซนที่มีที่ว่างพอ (ไซส์รวมไม่เกิน 3) เพื่อเรียกลงสนาม — ไซส์ 3 จะเคลียร์โซนนั้นทั้งหมด`;
    else if (curHandCard.def.effect === "destroySingle") hint = "เลือกมอนสเตอร์ฝ่ายตรงข้ามที่จะทำลาย";
    else if (curHandCard.def.effect === "buffPower") hint = "เลือกมอนสเตอร์ของคุณเพื่อเสริมพลัง";
    else if (curHandCard.def.effect === "boltFace") hint = "คลิกช่องกลางฝั่งคู่ต่อสู้เพื่อยิงใส่ชีวิตโดยตรง";
  } else if (selectedAttacker) {
    hint =
      selectedAttacker.laneIdx === 1
        ? "จากช่องกลาง เลือกโจมตีฝั่งซ้ายหรือขวาของคู่ต่อสู้ได้ (ช่องกลางคู่ต่อสู้โจมตีไม่ได้)"
        : "คลิกโซนคู่ต่อสู้ในเลนเดียวกันเพื่อโจมตี";
  } else if (isHumanTurnToAct && !hasAnyAction(state, state.active)) {
    hint = "ไม่มีอะไรทำได้แล้วในเทิร์นนี้ — กด \"จบเทิร์น\" เพื่อไปต่อ";
    suggestEndTurn = true;
  }
  $("#hint").textContent = hint;
  $<HTMLElement>("#hint").classList.toggle("hint-suggest", suggestEndTurn);
  ($("#endTurnBtn") as HTMLButtonElement).classList.toggle("suggest", suggestEndTurn);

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
  document.querySelectorAll<HTMLButtonElement>(".mcard-skill-btn").forEach((el) => {
    el.onclick = (ev) => {
      ev.stopPropagation();
      const laneSlot = el.closest<HTMLElement>(".lane-slot");
      const laneIdx = laneSlot ? parseInt(laneSlot.dataset.lane!, 10) : -1;
      onActivateSkill(laneIdx, el.dataset.uid!);
    };
  });
}

function onActivateSkill(laneIdx: number, uid: string): void {
  if (!state || state.over || state.pendingEnter || state.pendingMultiDestroy || selectedHandUid || laneIdx < 0) return;
  activateAbility(state, state.active as PlayerIndex, laneIdx, uid);
  renderWithFx();
}

function onHandClick(uid: string): void {
  if (!state || state.over || state.pendingEnter || state.pendingMultiDestroy) return;
  const p = state.players[state.active];
  const card = p.hand.find((c) => c.uid === uid);
  if (!card) return;

  // Clicking the already-selected card again just cancels the selection — no need to re-open the zoom for that.
  if (selectedHandUid === uid) {
    selectedHandUid = null;
    render();
    return;
  }

  openZoomForHandCard(uid);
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

  if (state.pendingMultiDestroy) {
    const targetSide = state.pendingMultiDestroy.casterSide === 0 ? "opp" : "self";
    if (side === targetSide) {
      const oppIdx = (1 - state.pendingMultiDestroy.casterSide) as PlayerIndex;
      const zone = state.players[oppIdx].field[laneIdx];
      const resolvedUid = uid ?? zone[0]?.uid;
      if (resolvedUid) {
        resolveMultiDestroy(state, laneIdx, resolvedUid);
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
    if (!uid) return;
    // Clicking the already-selected attacker again just cancels it — no need to re-open the zoom.
    if (selectedAttacker && selectedAttacker.uid === uid) {
      selectedAttacker = null;
      render();
      return;
    }
    openZoomForFieldMonster("self", laneIdx, uid);
    return;
  }

  if (side === "opp") {
    if (selectedAttacker) {
      const validTarget = laneIdx !== 1 && (selectedAttacker.laneIdx === 1 || selectedAttacker.laneIdx === laneIdx);
      if (validTarget) {
        attack(state, acting, selectedAttacker.laneIdx, selectedAttacker.uid, laneIdx);
        selectedAttacker = null;
        renderWithFx();
        maybeRunAI();
      }
      return;
    }
    if (uid) openZoomForFieldMonster("opp", laneIdx, uid);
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
  if (!state || state.over || state.pendingEnter || state.pendingMultiDestroy) return;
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

$("#cardZoomOverlay").addEventListener("click", (ev) => {
  if (ev.target === ev.currentTarget) closeZoom();
});
