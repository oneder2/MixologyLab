/** Limit realtime fill cost independently of the 900 x 1600 photograph. */
export class RenderBudget {
  private samples = 0;
  private elapsed = 0;
  private quality = 1;
  private base = 1;

  resize(width: number, height: number, dpr: number, touch: boolean) {
    const budget = touch ? 1_000_000 : 2_300_000;
    this.base = Math.min(dpr, touch ? 1.5 : 2, Math.sqrt(budget / (width * height)));
    this.samples = this.elapsed = 0;
    return this.base * this.quality;
  }

  // Use sustained frame times and hysteresis so one large shader compile
  // or photo capture never causes a resolution change.
  sample(ms: number): number | undefined {
    if (ms <= 0 || ms > 250) return;
    this.elapsed += ms;
    if (++this.samples < 90) return;
    const mean = this.elapsed / this.samples;
    this.samples = this.elapsed = 0;
    const next = mean > 22 ? Math.max(0.7, this.quality - 0.15)
      : mean < 17.5 ? Math.min(1, this.quality + 0.05) : this.quality;
    if (this.quality === next) return;
    this.quality = next;
    return this.base * next;
  }
}
