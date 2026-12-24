import { DEFAULT_RUNTIME_HAND_TUNING } from "../studio-recovery/hand.js";
import type { FreedomRuntimeTuning } from "../studio-recovery/runtime.js";
import { DEFAULT_MATERIAL, createEmptyFreedomSource } from "../studio-recovery/source.js";

// The numbers of the laboratory itself: how the world, the blocks, the drives and the Hand behave and look.
// They are not authored source. Nothing here is written into it, so New, Starter, STOP and Restart leave them alone.
// These values are the qualified R2 behaviour. Only the sliders of Jaskinia (the Owner's house for his worlds) move them.
const BLOCK_KG = DEFAULT_MATERIAL.densityKgM3 * createEmptyFreedomSource().matter.cellSizeM ** 3;

export const tuning = {
  time: 1,
  gravity: 0,
  floor: true, // there is one as soon as there is gravity; the weightless world never had any
  airDrag: 0,
  spinDrag: 0,
  blockKg: BLOCK_KG,
  grip: DEFAULT_MATERIAL.friction,
  bounce: 0,
  blockColor: DEFAULT_MATERIAL.displayColor,
  opacity: 40,
  power: 1,
  newTorque: 20,
  handStrength: DEFAULT_RUNTIME_HAND_TUNING.maxAccelerationMps2,
  handSpeed: DEFAULT_RUNTIME_HAND_TUNING.angularFrequencyRadps,
  handDamping: DEFAULT_RUNTIME_HAND_TUNING.dampingRatio,
  follow: 0,
  fieldOfView: 56.25,
  orbitSpeed: 1,
  zoomSpeed: 1,
  background: "#080b0d",
  grid: 8,
};

type Key = keyof typeof tuning;
const START: Readonly<typeof tuning> = Object.freeze({ ...tuning });

export function runtimeTuning(): FreedomRuntimeTuning {
  return {
    gravityMps2: tuning.gravity,
    floor: tuning.floor && tuning.gravity !== 0,
    linearDampingPerS: tuning.airDrag,
    angularDampingPerS: tuning.spinDrag,
    densityScale: tuning.blockKg / START.blockKg,
    frictionScale: tuning.grip / START.grip,
    restitution: tuning.bounce,
    torqueScale: tuning.power,
    hand: {
      angularFrequencyRadps: tuning.handSpeed,
      dampingRatio: tuning.handDamping,
      maxAccelerationMps2: tuning.handStrength,
    },
  };
}

/** Distance of the projection plane for a canvas of this height, in pixels. */
export function focalLength(canvasHeight: number): number {
  return canvasHeight / (2 * Math.tan(Math.PI / (180 / tuning.fieldOfView) / 2));
}

/** Below the starting opacity Matter turns to glass; above it, shading moves from transparency into colour, so solid blocks keep their form. */
export function blockPaint(displayColor: string, brightness: number): { readonly color: string; readonly alpha: number; readonly shade: number } {
  const color = tuning.blockColor === START.blockColor ? displayColor : tuning.blockColor;
  const alpha = 0.22 + brightness * 0.22;
  if (tuning.opacity <= START.opacity) return { color, alpha: alpha * (tuning.opacity / START.opacity), shade: 1 };
  const solid = (tuning.opacity - START.opacity) / (100 - START.opacity);
  return { color, alpha: alpha + (1 - alpha) * solid, shade: 1 + (brightness - 1) * solid };
}

// A value stops only where the laboratory would break: no mass, a Hand without strength, an endless frame, a lens that turns inside out.
// Whatever stops here, the slider shows, because Jaskinia reads the value back.
const MOST = 1_000_000;
const HARD: Readonly<Partial<Record<Key, readonly [number, number]>>> = {
  time: [0, 20],
  airDrag: [0, MOST],
  spinDrag: [0, MOST],
  blockKg: [0.1, MOST],
  grip: [0, MOST],
  bounce: [0, MOST],
  opacity: [0, 100],
  handStrength: [0.1, MOST],
  handSpeed: [0.1, MOST],
  handDamping: [0, MOST],
  follow: [0, 1],
  fieldOfView: [1, 170],
  grid: [0, 100],
};

function accept(key: Key, value: unknown): void {
  const now = tuning[key];
  if (typeof value !== typeof now || Number.isNaN(value)) return;
  if (typeof value === "string" && !/^#[0-9a-f]{6}$/iu.test(value)) return;
  const [low, high] = HARD[key] ?? [-MOST, MOST];
  Object.assign(tuning, { [key]: typeof value === "number" ? Math.min(high, Math.max(low, value)) : value });
}

// What the Owner reads in Jaskinia: Polish names and ranges wide enough to overdo it (od–do is the slider, poza lets it be dragged further).
interface Dial { readonly nazwa: string; readonly od?: number; readonly do?: number; readonly krok?: number; readonly jedn?: string; readonly poza?: true }
const PANEL: Readonly<Record<string, readonly [string, Partial<Record<Key, Dial>>]>> = {
  world: ["Świat", {
    time: { nazwa: "Tempo czasu", od: 0, do: 8, krok: 0.05, jedn: "×" },
    gravity: { nazwa: "Grawitacja", od: -20, do: 60, krok: 0.5, jedn: "m/s²", poza: true },
    floor: { nazwa: "Podłoga, gdy jest grawitacja" },
    airDrag: { nazwa: "Jak szybko gaśnie lot", od: 0, do: 10, krok: 0.05, poza: true },
    spinDrag: { nazwa: "Jak szybko gaśnie obrót", od: 0, do: 10, krok: 0.05, poza: true },
  }],
  matter: ["Klocki", {
    blockKg: { nazwa: "Ciężar klocka", od: 1, do: 3000, krok: 0.5, jedn: "kg", poza: true },
    grip: { nazwa: "Przyczepność", od: 0, do: 3, krok: 0.01, poza: true },
    bounce: { nazwa: "Jak mocno się odbijają", od: 0, do: 1, krok: 0.01, poza: true },
    blockColor: { nazwa: "Barwa klocków" },
    opacity: { nazwa: "Krycie klocków", od: 0, do: 100, krok: 1, jedn: "%" },
  }],
  drive: ["Napędy", {
    power: { nazwa: "Moc napędów", od: -50, do: 50, krok: 0.1, jedn: "×", poza: true },
    newTorque: { nazwa: "Siła nowego napędu (T)", od: -3000, do: 3000, krok: 5, jedn: "Nm", poza: true },
  }],
  hand: ["Ręka", {
    handStrength: { nazwa: "Siła ręki", od: 1, do: 1000, krok: 1, poza: true },
    handSpeed: { nazwa: "Szybkość ręki", od: 0.5, do: 40, krok: 0.5, poza: true },
    handDamping: { nazwa: "Ręka: od gumki do miodu", od: 0, do: 3, krok: 0.05, poza: true },
  }],
  view: ["Obraz", {
    follow: { nazwa: "Kamera idzie za maszyną", od: 0, do: 1, krok: 0.05 },
    fieldOfView: { nazwa: "Kąt widzenia", od: 10, do: 140, krok: 0.25, jedn: "°" },
    orbitSpeed: { nazwa: "Czułość obracania", od: 0.1, do: 5, krok: 0.05, jedn: "×", poza: true },
    zoomSpeed: { nazwa: "Czułość kółka", od: 0.1, do: 5, krok: 0.05, jedn: "×", poza: true },
    background: { nazwa: "Tło" },
    grid: { nazwa: "Siatka na ziemi", od: 0, do: 100, krok: 1, jedn: "%" },
  }],
};

/** The same numbers the way Jaskinia takes them: groups of get/set pairs, and what the Owner reads next to each. */
export function tuningPanel(): { readonly panel: Record<string, Record<string, unknown>>; readonly opis: Record<string, Partial<Dial> & { domyslna?: unknown }> } {
  const panel: Record<string, Record<string, unknown>> = {};
  const opis: Record<string, Partial<Dial> & { domyslna?: unknown }> = {};
  for (const [group, [nazwa, dials]] of Object.entries(PANEL)) {
    opis[group] = { nazwa };
    const values = (panel[group] = {});
    for (const [name, dial] of Object.entries(dials)) {
      const key = name as Key;
      opis[`${group}.${key}`] = { ...dial, domyslna: START[key] };
      Object.defineProperty(values, key, { enumerable: true, get: () => tuning[key], set: (value: unknown) => accept(key, value) });
    }
  }
  return { panel, opis };
}

declare global {
  interface Window { jk?: { podepnij(read: () => object, options: object): Promise<unknown> } }
}

const JASKINIA: string = "https://jaskinia.jozzpoly.workers.dev/jaskinia/jk.js";

/**
 * In a window of Jaskinia the numbers above become its sliders, steps with Ctrl+Z, a saved work with a link and an agent's hand.
 * Opened anywhere else the laboratory loads nothing from there. The contract: https://jaskinia.jozzpoly.workers.dev/umowa-okna
 */
export function connectJaskinia(live: () => Readonly<Record<string, number>> | null, again: () => void): void {
  if (window.parent === window) return;
  const { panel, opis } = tuningPanel();
  import(/* @vite-ignore */ JASKINIA)
    .then(() => window.jk?.podepnij(() => panel, { nazwa: "Warsztat ANVIL", format: "anvil-warsztat/1", opis, sygnaly: live, odNowa: again }))
    .catch(() => undefined);
}
