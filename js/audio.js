// MINESWIN — 8-bit Audio (Web Audio API, no files)

class AudioManager {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
  }

  _tone(freq, duration, type, volume, startAt) {
    if (!this.enabled || !this.ctx) return;
    type = type || 'square';
    volume = volume || 0.12;
    startAt = startAt || 0;
    var t = this.ctx.currentTime + startAt;
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + duration);
  }

  _arpeggio(freqs, noteLen, type, volume) {
    type = type || 'square';
    volume = volume || 0.1;
    for (var i = 0; i < freqs.length; i++) {
      this._tone(freqs[i], noteLen + 0.02, type, volume, i * noteLen);
    }
  }

  _noise(duration, volume) {
    if (!this.enabled || !this.ctx) return;
    volume = volume || 0.05;
    var bufferSize = this.ctx.sampleRate * duration;
    var buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    var source = this.ctx.createBufferSource();
    source.buffer = buffer;
    var gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    source.connect(gain);
    gain.connect(this.ctx.destination);
    source.start();
  }

  click() {
    this._tone(900, 0.04, 'square', 0.08);
  }

  hover() {
    this._tone(1400, 0.015, 'square', 0.02);
  }

  /** Suspense — rapid ascending ticks during cell resolve */
  suspense() {
    for (var i = 0; i < 6; i++) {
      this._tone(400 + i * 80, 0.03, 'square', 0.03, i * 0.055);
    }
  }

  /** Empty cell — neutral tick */
  empty() {
    this._tone(300, 0.06, 'triangle', 0.04);
  }

  /** Diamond found — escalating arpeggio based on count */
  diamond(count) {
    var baseFreq = 523 + (count - 1) * 60;
    var freqs = [baseFreq, baseFreq * 1.26, baseFreq * 1.5, baseFreq * 2];
    this._arpeggio(freqs, 0.06, 'square', 0.08 + Math.min(count * 0.008, 0.06));
  }

  mine() {
    this._noise(0.2, 0.12);
    this._arpeggio([400, 250, 150, 80], 0.09, 'sawtooth', 0.15);
  }

  cashOut() {
    this._arpeggio([523, 659, 784, 1047, 1319], 0.1, 'square', 0.08);
    this._tone(1319, 0.3, 'sine', 0.04, 0.5);
  }

  milestone() {
    this._arpeggio([784, 988, 1175, 1568], 0.08, 'square', 0.1);
    this._tone(1568, 0.4, 'sine', 0.05, 0.35);
  }

  tierSelect() {
    this._tone(660, 0.06, 'square', 0.07);
    this._tone(880, 0.08, 'square', 0.07, 0.06);
  }

  gameOver() {
    this._arpeggio([400, 350, 300, 200, 150], 0.15, 'sawtooth', 0.12);
    this._noise(0.5, 0.04);
  }
}
