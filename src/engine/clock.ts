// Fixed-step simulation clock (Spec Section 2)
export class SimClock {
  public simTimeS = 0;
  private startOffsetS = 8 * 3600 + 30 * 60; // default 08:30

  reset(startClock = '08:30'): void {
    this.simTimeS = 0;
    const parts = startClock.split(':').map((n) => parseInt(n, 10));
    const h = Number.isFinite(parts[0]) ? parts[0] : 8;
    const m = Number.isFinite(parts[1]) ? parts[1] : 30;
    this.startOffsetS = h * 3600 + m * 60;
  }

  advance(dtS: number): void {
    // Round to 1 decimal place (0.1s ticks) to prevent floating drift
    this.simTimeS = Math.round((this.simTimeS + dtS) * 10) / 10;
  }

  get wallTimeS(): number {
    return this.startOffsetS + this.simTimeS;
  }

  get hourOfDay(): number {
    return Math.floor((this.wallTimeS % 86400) / 3600);
  }

  formatClock(includeSeconds = true): string {
    const total = Math.floor(this.wallTimeS) % 86400;
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const hh = String(h).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    if (!includeSeconds) return `${hh}:${mm}`;
    const ss = String(s).padStart(2, '0');
    return `${hh}:${mm}:${ss}`;
  }

  formatTimeAt(simTimeS: number): string {
    const total = Math.floor(this.startOffsetS + simTimeS) % 86400;
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}
