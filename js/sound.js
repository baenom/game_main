/**
 * Web Audio API 기반 콘솔 UI 효과음 모듈
 * 외부 오디오 파일 없이 깔끔한 내비게이션 사운드를 합성합니다.
 */
class ConsoleSound {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  tone(freq, duration, type = "sine", volume = 0.08, freqEnd = null, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd !== null) {
      osc.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  move() {
    this.tone(420, 0.055, "triangle", 0.06, 520);
  }

  tab() {
    this.tone(520, 0.07, "sine", 0.065, 680);
  }

  confirm() {
    this.tone(523.25, 0.09, "triangle", 0.08);
    this.tone(783.99, 0.13, "triangle", 0.08, null, 0.055);
  }

  cancel() {
    this.tone(360, 0.09, "triangle", 0.07, 220);
  }

  launch() {
    this.tone(440, 0.1, "sine", 0.08);
    this.tone(554.37, 0.1, "sine", 0.08, null, 0.07);
    this.tone(659.25, 0.18, "triangle", 0.09, 880, 0.14);
  }

  favorite() {
    this.tone(660, 0.08, "sine", 0.07);
    this.tone(990, 0.12, "sine", 0.07, null, 0.05);
  }

  error() {
    this.tone(180, 0.12, "sawtooth", 0.05, 130);
  }
}

window.ConsoleSound = ConsoleSound;
