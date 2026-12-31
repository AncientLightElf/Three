/** Trades resolution for frame rate. Fed with the average fps twice a second. */
export class DynamicResolution {
  scale = 1;
  private min: number;
  private low: number;
  private high: number;
  private slow = 0;
  private drops = 0;
  private before = 0;
  private rest = 0;
  /** samples until the next try, 30 s at first */
  private pause = 60;

  constructor(min: number, low: number, high: number) { this.min = min; this.low = low; this.high = high; }

  /** true when `scale` changed */
  update(fps: number): boolean {
    if (this.rest > 0) { this.rest--; return false; }
    this.slow = fps < this.low ? Math.max(0, this.slow) + 1 : fps > this.high ? Math.min(0, this.slow) - 0.34 : 0;
    if (this.slow > -4 && this.slow < 3) return false;
    const from = this.scale, down = this.slow > 0;
    this.slow = 0;
    if (!down) { this.drops = 0; this.scale = Math.min(1, from + 0.06); return this.scale !== from; }
    if (this.drops === 0) this.before = fps;
    // three steps without a gain: the GPU is not what holds the game back, so do not blur the picture for nothing
    if (this.drops >= 3 && fps < this.before * 1.1) { this.drops = 0; this.rest = this.pause; this.pause *= 2; this.scale = 1; return from !== 1; }
    this.drops++;
    this.scale = Math.max(this.min, from - 0.12);
    return this.scale !== from;
  }
}
