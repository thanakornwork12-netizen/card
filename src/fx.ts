import type { FxEvent } from "./types";

const FX_COLORS: Record<string, string> = {
  summon: "#d4a537",
  spellCast: "#7fb2e8",
  clash: "#ffcf6b",
  destroy: "#ff3b5c",
  directHit: "#ff3b5c",
  heal: "#5fd9a0",
  victory: "#ffd76a",
  defeat: "#ff3b5c",
};

function laneElement(side: "opp" | "self" | undefined, laneIdx: number | undefined): HTMLElement | null {
  if (side === undefined || laneIdx === undefined) return null;
  const container = side === "self" ? "#selfLanes" : "#oppLanes";
  return document.querySelector<HTMLElement>(`${container} [data-lane="${laneIdx}"]`);
}

function barElement(side: "opp" | "self" | undefined): HTMLElement | null {
  if (side === undefined) return null;
  return document.querySelector<HTMLElement>(side === "self" ? "#selfBar" : "#oppBar");
}

function centerOf(el: HTMLElement): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function burst(target: HTMLElement, color: string, count = 14, spread = 1): void {
  const { x, y } = centerOf(target);
  const holder = document.createElement("div");
  holder.className = "fx-particle-holder";
  document.body.appendChild(holder);
  for (let i = 0; i < count; i++) {
    const p = document.createElement("span");
    p.className = "fx-spark";
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
    const dist = (40 + Math.random() * 90) * spread;
    const size = 4 + Math.random() * 6;
    p.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    p.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
    p.style.setProperty("--c", color);
    p.style.width = `${size}px`;
    p.style.height = `${size}px`;
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    p.style.animationDelay = `${Math.random() * 60}ms`;
    holder.appendChild(p);
  }
  setTimeout(() => holder.remove(), 900);
}

function ring(target: HTMLElement, color: string, big = false): void {
  const { x, y } = centerOf(target);
  const el = document.createElement("div");
  el.className = big ? "fx-ring fx-ring-big" : "fx-ring";
  el.style.setProperty("--c", color);
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 700);
}

function slash(target: HTMLElement, color: string, angle = -18, delayMs = 0): void {
  const rect = target.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "fx-slash";
  el.style.setProperty("--c", color);
  el.style.setProperty("--angle", `${angle}deg`);
  el.style.left = `${rect.left - rect.width * 0.4}px`;
  el.style.top = `${rect.top + rect.height / 2 - 4}px`;
  el.style.width = `${rect.width * 1.8}px`;
  if (delayMs) el.style.animationDelay = `${delayMs}ms`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 500 + delayMs);
}

function impactStar(target: HTMLElement, color: string): void {
  const { x, y } = centerOf(target);
  const el = document.createElement("div");
  el.className = "fx-impact-star";
  el.style.setProperty("--c", color);
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 550);
}

function flashScreen(color: string, big = false): void {
  const el = document.createElement("div");
  el.className = big ? "fx-screen-flash fx-screen-flash-big" : "fx-screen-flash";
  el.style.setProperty("--c", color);
  document.body.appendChild(el);
  setTimeout(() => el.remove(), big ? 900 : 500);
}

function pulseClass(el: HTMLElement | null, cls: string, duration: number): void {
  if (!el) return;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), duration);
}

function turnBanner(isSelf: boolean, name: string): void {
  const wrap = document.createElement("div");
  wrap.className = `fx-turn-banner ${isSelf ? "fx-turn-banner-self" : "fx-turn-banner-opp"}`;
  wrap.innerHTML = `<span class="fx-turn-banner-text">ตาของ ${name}</span>`;
  document.body.appendChild(wrap);
  setTimeout(() => wrap.remove(), 1300);
}

export function runFx(events: FxEvent[]): void {
  for (const ev of events) {
    switch (ev.kind) {
      case "summon": {
        const el = laneElement(ev.side, ev.laneIdx);
        if (el) {
          const card = el.querySelector<HTMLElement>(".mcard") ?? el;
          pulseClass(el, "fx-summon", 700);
          pulseClass(card, "fx-summon-slam", 550);
          ring(el, FX_COLORS.summon);
          burst(el, FX_COLORS.summon, 20, 1.2);
        }
        break;
      }
      case "spellCast": {
        const el = laneElement(ev.side, ev.laneIdx);
        if (el) {
          pulseClass(el, "fx-spellcast", 600);
          ring(el, FX_COLORS.spellCast);
          burst(el, FX_COLORS.spellCast, 14);
        }
        break;
      }
      case "clash": {
        const el = laneElement(ev.side, ev.laneIdx);
        const field = document.querySelector<HTMLElement>(".battlefield");
        pulseClass(field, "fx-shake-hard", 450);
        pulseClass(field, "fx-punch-zoom", 300);
        flashScreen(FX_COLORS.clash);
        if (el) {
          pulseClass(el, "fx-clash-hit", 350);
          slash(el, "#ffffff", -22);
          slash(el, FX_COLORS.clash, 22, 70);
          impactStar(el, FX_COLORS.clash);
          ring(el, FX_COLORS.clash, true);
          burst(el, FX_COLORS.clash, 30, 1.5);
        }
        break;
      }
      case "destroy": {
        const el = laneElement(ev.side, ev.laneIdx);
        if (el) {
          const card = el.querySelector<HTMLElement>(".mcard") ?? el;
          pulseClass(card, "fx-destroy", 600);
          burst(el, FX_COLORS.destroy, 22, 1.3);
        }
        break;
      }
      case "directHit": {
        flashScreen(FX_COLORS.directHit, true);
        pulseClass(barElement(ev.side), "fx-hit", 500);
        pulseClass(document.querySelector<HTMLElement>(".wrap"), "fx-shake-hard", 400);
        const bar = barElement(ev.side);
        if (bar) {
          impactStar(bar, FX_COLORS.directHit);
          burst(bar, FX_COLORS.directHit, 20, 1.3);
        }
        break;
      }
      case "heal": {
        pulseClass(barElement(ev.side), "fx-heal-glow", 700);
        const el = barElement(ev.side);
        if (el) burst(el, FX_COLORS.heal, 10);
        break;
      }
      case "turnBanner": {
        turnBanner(ev.side === "self", ev.label ?? "");
        break;
      }
      case "victory": {
        flashScreen(FX_COLORS.victory, true);
        break;
      }
      case "defeat": {
        flashScreen(FX_COLORS.defeat, true);
        pulseClass(document.querySelector<HTMLElement>(".wrap"), "fx-shake-hard", 500);
        break;
      }
    }
  }
}
