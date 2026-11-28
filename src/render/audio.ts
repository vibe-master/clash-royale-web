/**
 * Procedural Web Audio synthesizer for Clash Royale sound effects.
 * Zero external audio files needed — instant, crisp, tactile feedback.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  public unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private tone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0
  ): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, gainPeak: number, filterFreq = 1200, delay = 0): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * duration);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
  }

  public playBattleStart(): void {
    // Royal horn triad
    this.tone(261.6, 261.6, 0.25, 'sawtooth', 0.08, 0.0);
    this.tone(329.6, 329.6, 0.25, 'sawtooth', 0.08, 0.14);
    this.tone(392.0, 392.0, 0.45, 'sawtooth', 0.10, 0.28);
    this.tone(523.2, 523.2, 0.55, 'triangle', 0.11, 0.42);
  }

  public playDeploy(): void {
    this.tone(220, 110, 0.14, 'triangle', 0.14);
    this.tone(540, 760, 0.09, 'sine', 0.07, 0.03);
  }

  public playCardSelect(): void {
    this.tone(480, 640, 0.06, 'sine', 0.06);
  }

  public playError(): void {
    this.tone(180, 120, 0.14, 'sawtooth', 0.07);
  }

  public playAttack(cardId: string, isCharge?: boolean): void {
    if (isCharge) {
      this.tone(320, 90, 0.22, 'sawtooth', 0.14);
      this.noise(0.18, 0.12, 900);
      return;
    }
    if (cardId === 'musketeer' || cardId === 'cannon' || cardId === 'king_tower') {
      this.noise(0.11, 0.09, 1400);
      this.tone(180, 60, 0.11, 'triangle', 0.09);
    } else if (cardId === 'archers' || cardId === 'princess_tower') {
      this.tone(680, 320, 0.07, 'triangle', 0.045);
    } else if (cardId === 'baby_dragon') {
      this.noise(0.14, 0.07, 800);
      this.tone(320, 140, 0.13, 'sawtooth', 0.05);
    } else {
      this.tone(260, 110, 0.08, 'triangle', 0.05);
    }
  }

  public playSpellImpact(cardId: string): void {
    if (cardId === 'fireball') {
      this.noise(0.45, 0.22, 650);
      this.tone(140, 38, 0.42, 'sawtooth', 0.16);
    } else if (cardId === 'zap') {
      this.noise(0.16, 0.16, 4200);
      this.tone(1200, 260, 0.16, 'square', 0.09);
    } else if (cardId === 'arrows') {
      this.noise(0.18, 0.1, 2800);
      this.tone(820, 400, 0.12, 'triangle', 0.05);
    }
  }

  public playChargeHorn(): void {
    this.tone(392, 440, 0.14, 'sawtooth', 0.07, 0);
    this.tone(523, 587, 0.22, 'sawtooth', 0.08, 0.12);
  }

  public playKingActivate(): void {
    this.tone(220, 330, 0.18, 'sawtooth', 0.11, 0);
    this.tone(330, 440, 0.28, 'sawtooth', 0.11, 0.14);
  }

  public playTowerDestroy(): void {
    this.noise(0.65, 0.26, 480);
    this.tone(110, 32, 0.6, 'sawtooth', 0.18);
    this.tone(523, 659, 0.25, 'triangle', 0.12, 0.22);
    this.tone(784, 1046, 0.35, 'triangle', 0.12, 0.36);
  }

  public playCountdown(sec: number): void {
    const pitch = sec <= 3 ? 880 : 620;
    this.tone(pitch, pitch, 0.09, 'sine', 0.09);
  }

  public playBanner(): void {
    this.tone(440, 554, 0.18, 'triangle', 0.1, 0);
    this.tone(659, 880, 0.32, 'triangle', 0.1, 0.14);
  }

  public playVictory(won: boolean): void {
    if (won) {
      this.tone(523.2, 523.2, 0.18, 'triangle', 0.12, 0.0);
      this.tone(659.2, 659.2, 0.18, 'triangle', 0.12, 0.15);
      this.tone(784.0, 784.0, 0.22, 'triangle', 0.13, 0.30);
      this.tone(1046.5, 1046.5, 0.6, 'triangle', 0.14, 0.48);
    } else {
      this.tone(392, 349, 0.25, 'sawtooth', 0.09, 0.0);
      this.tone(330, 293, 0.25, 'sawtooth', 0.09, 0.22);
      this.tone(261, 196, 0.55, 'sawtooth', 0.1, 0.45);
    }
  }
}
