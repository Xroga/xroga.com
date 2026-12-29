// Adaptive worker capacity. There is no fixed number of workers: the limit starts from what this computer can hold, grows one step at a time
// while workers finish cleanly, and is halved the moment the machine or the service shows pressure (a worker that could not start, or one that
// ended in a failure). The only ceiling is the hardware measured on this computer, never a constant chosen in advance.

export interface Hardware { cores: number; memoryGb: number }

/** The most windows this computer can reasonably hold: from its processor threads and its (rounded, capped by the browser at 8) memory. */
export function hardwareCeiling(h: Hardware): number {
  const byCores = Math.max(1, Math.floor(h.cores)) * 4;
  const byMemory = Math.max(1, Math.floor(h.memoryGb)) * 8;
  return Math.max(2, Math.min(byCores, byMemory));
}

export function readHardware(): Hardware {
  const nav = (globalThis as { navigator?: { hardwareConcurrency?: number; deviceMemory?: number } }).navigator;
  return { cores: nav?.hardwareConcurrency ?? 4, memoryGb: nav?.deviceMemory ?? 4 };
}

/** Background pages open side by side: 12 on a PC that carries them, fewer on a small one, where 12 make every page slower than a few would be. */
export function tabsAtOnce(h: Hardware = { ...readHardware(), memoryGb: (globalThis as { navigator?: { deviceMemory?: number } }).navigator?.deviceMemory ?? 8 }): number {
  return Math.max(4, Math.min(12, h.cores * 2, h.memoryGb * 2));
}

export class AdaptiveCapacity {
  #limit: number;
  readonly #hardware: () => Hardware;
  constructor(hardware: () => Hardware = readHardware, initial?: number) {
    this.#hardware = hardware;
    // Start at half of the hardware ceiling (never below 3): fast at once, and halved the moment the machine or the service shows pressure.
    this.#limit = initial ?? Math.max(3, Math.floor(hardwareCeiling(hardware()) / 2));
  }
  /** Workers allowed to run at once right now. */
  limit(): number {
    this.#limit = Math.min(this.#limit, hardwareCeiling(this.#hardware()));
    return Math.max(1, this.#limit);
  }
  /** A worker ended cleanly: room for one more, up to the measured ceiling. */
  success(): void { this.#limit = Math.min(hardwareCeiling(this.#hardware()), this.#limit + 1); }
  /** A worker could not start or ended in a failure: halve, so the machine and the service recover; never below one. */
  pressure(): void { this.#limit = Math.max(1, Math.floor(this.#limit / 2)); }
}
