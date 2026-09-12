// Web Audio API Synthesizer - Self-contained zero-dependency audio generator

class SoundSynthesizer {
  constructor() {
    this.ctx = null;
    this.isMuted = false;
  }

  init() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  setMuted(muted) {
    this.isMuted = muted;
  }

  // Authentic crisp 3-tone ascending UPI success chime
  playSuccessChime() {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      // Musical notes: C5 (523.25Hz), E5 (659.25Hz), G5 (783.99Hz), C6 (1046.50Hz)
      const notes = [
        { freq: 523.25, time: now + 0.00, duration: 0.18, gain: 0.25 },
        { freq: 659.25, time: now + 0.12, duration: 0.18, gain: 0.30 },
        { freq: 783.99, time: now + 0.24, duration: 0.22, gain: 0.35 },
        { freq: 1046.50, time: now + 0.38, duration: 0.85, gain: 0.45 }
      ];

      notes.forEach(({ freq, time, duration, gain }) => {
        const osc = this.ctx.createOscillator();
        const gainNode = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, time);

        // Warm harmonic overtone
        const overtone = this.ctx.createOscillator();
        const overtoneGain = this.ctx.createGain();
        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(freq * 2, time);

        // Envelope
        gainNode.gain.setValueAtTime(0, time);
        gainNode.gain.linearRampToValueAtTime(gain, time + 0.02);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, time + duration);

        overtoneGain.gain.setValueAtTime(0, time);
        overtoneGain.gain.linearRampToValueAtTime(gain * 0.15, time + 0.02);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, time + duration * 0.6);

        osc.connect(gainNode);
        gainNode.connect(this.ctx.destination);

        overtone.connect(overtoneGain);
        overtoneGain.connect(this.ctx.destination);

        osc.start(time);
        osc.stop(time + duration);
        overtone.start(time);
        overtone.stop(time + duration);
      });
    } catch (e) {
      console.warn('Audio playback error:', e);
    }
  }

  // Soft tactile click for numeric keypad
  playKeypadClick() {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gainNode = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.04);

      gainNode.gain.setValueAtTime(0.12, now);
      gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

      osc.connect(gainNode);
      gainNode.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.04);
    } catch (e) {
      // ignore
    }
  }

  // Error buzzer for incorrect PIN
  playErrorBeep() {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      [0, 0.12].forEach((offset) => {
        const osc = this.ctx.createOscillator();
        const gainNode = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(150, now + offset);

        gainNode.gain.setValueAtTime(0.2, now + offset);
        gainNode.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);

        osc.connect(gainNode);
        gainNode.connect(this.ctx.destination);

        osc.start(now + offset);
        osc.stop(now + offset + 0.09);
      });
    } catch (e) {
      // ignore
    }
  }

  // Scanner capture beep
  playScanBeep() {
    if (this.isMuted) return;
    try {
      this.init();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gainNode = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, now); // A6 high chime

      gainNode.gain.setValueAtTime(0.25, now);
      gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      osc.connect(gainNode);
      gainNode.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.08);
    } catch (e) {
      // ignore
    }
  }
}

export const soundFx = new SoundSynthesizer();
