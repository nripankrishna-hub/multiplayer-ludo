/**
 * Web Audio API Sound Synthesizer for LAN Ludo
 * Generates custom sound effects with zero external file dependencies.
 */

class SoundSynthesizer {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicPlaying = false;
    this.musicTimer = null;
    this.musicStep = 0;
    this.currentTrackIndex = 0;
    this.tracks = [
      {
        name: 'Jingle Bells',
        notes: [
          [659.25, 280], [659.25, 280], [659.25, 560],
          [659.25, 280], [659.25, 280], [659.25, 560],
          [659.25, 280], [783.99, 280], [523.25, 420], [587.33, 180],
          [659.25, 900],
          [698.46, 280], [698.46, 280], [698.46, 400], [698.46, 180],
          [698.46, 280], [659.25, 280], [659.25, 280], [659.25, 160], [659.25, 160],
          [659.25, 280], [587.33, 280], [587.33, 280], [659.25, 280],
          [587.33, 520], [783.99, 560],
          [659.25, 280], [659.25, 280], [659.25, 560],
          [659.25, 280], [659.25, 280], [659.25, 560],
          [659.25, 280], [783.99, 280], [523.25, 420], [587.33, 180],
          [659.25, 900],
          [698.46, 280], [698.46, 280], [698.46, 400], [698.46, 180],
          [698.46, 280], [659.25, 280], [659.25, 280], [659.25, 160], [659.25, 160],
          [783.99, 280], [783.99, 280], [698.46, 280], [587.33, 280],
          [523.25, 950], [0, 450]
        ]
      },
      {
        name: 'We Wish You a Merry Xmas',
        notes: [
          [587.33, 320], [783.99, 320], [783.99, 170], [880.00, 170], [783.99, 170], [739.99, 170],
          [659.25, 320], [659.25, 320], [659.25, 320],
          [880.00, 320], [880.00, 170], [987.77, 170], [880.00, 170], [783.99, 170],
          [739.99, 320], [587.33, 320], [587.33, 320],
          [987.77, 320], [987.77, 170], [1046.50, 170], [987.77, 170], [880.00, 170],
          [783.99, 320], [659.25, 320], [587.33, 170], [587.33, 170],
          [659.25, 320], [880.00, 320], [739.99, 320],
          [783.99, 850], [0, 400]
        ]
      },
      {
        name: 'Silent Night',
        notes: [
          [783.99, 520], [880.00, 190], [783.99, 360], [659.25, 920],
          [783.99, 520], [880.00, 190], [783.99, 360], [659.25, 920],
          [1174.66, 650], [1174.66, 330], [987.77, 920],
          [1046.50, 650], [1046.50, 330], [783.99, 920],
          [880.00, 650], [880.00, 330], [1046.50, 500], [987.77, 190], [880.00, 340],
          [783.99, 500], [880.00, 190], [783.99, 340], [659.25, 950], [0, 450]
        ]
      },
      {
        name: 'Deck the Halls',
        notes: [
          [783.99, 440], [698.46, 170], [659.25, 320], [587.33, 320],
          [523.25, 320], [587.33, 320], [659.25, 320], [523.25, 320],
          [587.33, 170], [659.25, 170], [698.46, 170], [587.33, 170],
          [659.25, 440], [587.33, 170], [523.25, 320], [493.88, 320],
          [523.25, 760], [0, 280],
          [587.33, 440], [659.25, 170], [698.46, 320], [587.33, 320],
          [659.25, 440], [698.46, 170], [783.99, 320], [587.33, 320],
          [659.25, 170], [739.99, 170], [783.99, 320], [880.00, 170], [987.77, 170],
          [1046.50, 320], [987.77, 320], [880.00, 320], [783.99, 850], [0, 450]
        ]
      }
    ];
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  // Dice Roll Sound
  playDiceRoll() {
    if (this.muted) return;
    this.init();

    const duration = 0.5;
    const now = this.ctx.currentTime;

    for (let i = 0; i < 6; i++) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      const freq = 150 + Math.random() * 200;
      osc.frequency.setValueAtTime(freq, now + i * 0.07);

      gain.gain.setValueAtTime(0.3, now + i * 0.07);
      gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.07 + 0.05);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.05);
    }
  }

  // Token Hop Step Sound
  playTokenStep() {
    if (this.muted) return;
    this.init();

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.08);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + 0.08);
  }

  // Capture / Knock-back Sound
  playCapture() {
    if (this.muted) return;
    this.init();

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(600, now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.25);

    gain.gain.setValueAtTime(0.4, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + 0.25);
  }

  // Reaching Goal Chime
  playGoal() {
    if (this.muted) return;
    this.init();

    const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
    const now = this.ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);

      gain.gain.setValueAtTime(0.25, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.08 + 0.2);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.2);
    });
  }

  // Victory Fanfare
  playVictory() {
    if (this.muted) return;
    this.init();

    const notes = [440, 554.37, 659.25, 880];
    const now = this.ctx.currentTime;

    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);

      gain.gain.setValueAtTime(0.4, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.01, now + idx * 0.12 + 0.4);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.4);
    });
  }

  // Helper: white-noise burst for blasts / impacts / lip-smacks
  _playNoiseBurst(durationSec, filterFreqStart, filterFreqEnd, volume = 0.25) {
    const bufferSize = Math.floor(this.ctx.sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const now = this.ctx.currentTime;
    filter.frequency.setValueAtTime(filterFreqStart, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, filterFreqEnd), now + durationSec);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.005, now + durationSec);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    noise.start(now);
    noise.stop(now + durationSec);
  }

  // Emote Pop — Distinguished animated sounds per emoticon type
  playEmote(emote = '') {
    if (this.muted) return;
    this.init();

    const now = this.ctx.currentTime;

    // 1. Bomb / Blast / Fire
    if (['💣', '💥', '🔥', '🧨'].includes(emote)) {
      this._playNoiseBurst(0.45, 1400, 90, 0.35);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(150, now);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.42);
      gain.gain.setValueAtTime(0.45, now);
      gain.gain.exponentialRampToValueAtTime(0.005, now + 0.45);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.45);
      return;
    }

    // 2. Kiss / Love / Hug
    if (['💋', '❤️', '🌹', '🫂', '🥂'].includes(emote)) {
      this._playNoiseBurst(0.06, 2600, 900, 0.12);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(360, now + 0.18);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.005, now + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
      return;
    }

    // 3. Crying / Sad / Coffin
    if (['😭', '😢', '😿', '💔', '⚰️'].includes(emote)) {
      const sobs = [520, 440, 370, 290];
      sobs.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.13;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.82, t + 0.11);
        gain.gain.setValueAtTime(0.22, t);
        gain.gain.exponentialRampToValueAtTime(0.005, t + 0.12);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.12);
      });
      return;
    }

    // 4. Laugh / Party
    if (['😂', '🤣', '🥳', '🎉', '🤩', '😎', '🍿'].includes(emote)) {
      const giggles = [440, 554, 659, 880];
      giggles.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.075;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.15, t + 0.055);
        gain.gain.setValueAtTime(0.22, t);
        gain.gain.exponentialRampToValueAtTime(0.005, t + 0.065);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.065);
      });
      return;
    }

    // 5. Gun / Knife / Lightning
    if (['🔫', '🔪', '⚡'].includes(emote)) {
      this._playNoiseBurst(0.14, 3200, 300, 0.28);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.14);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.005, now + 0.15);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
      return;
    }

    // 6. Rage / Taunts / Buzzer
    if (['🤬', '👿', '🖕', '👊', '👎', '🤮', '❌', '🧂', '💀'].includes(emote)) {
      [145, 152].forEach((freq) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(88, now + 0.28);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.005, now + 0.3);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.3);
      });
      return;
    }

    // 7. Xmas / Sleigh Bells & Holiday Chime
    if (['🎅', '🤶', '🎄', '🎁', '⛄', '❄️', '🦌', '🔔', '🕯️', '🧦', '🍪', '🥛', '🌟', '🛷'].includes(emote)) {
      const bells = [1318.5, 1975.5, 2637.0];
      bells.forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.045;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.002, t + 0.35);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.36);
      });
      return;
    }

    // 8. Pranks / Funny Boing
    if (['🤡', '🤪', '💩', '👻', '🐔', '🍌', '🍆', '🗿', '💃', '🥸', '🐽', '🦄', '🙈', '🦖', '🎃', '🧻'].includes(emote)) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.24);
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.005, now + 0.26);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
      return;
    }

    // 9. Luck / Trophy / Sparkle Arpeggio
    if (['🍀', '🔮', '🎯', '🎰', '🏆', '👑', '💰', '🎲', '🧿', '✨', '💎', '🌈', '🥇', '👍', '🚀'].includes(emote)) {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t = now + i * 0.055;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.16, t);
        gain.gain.exponentialRampToValueAtTime(0.003, t + 0.18);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.19);
      });
      return;
    }

    // Default Pop
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(400, now);
    osc.frequency.exponentialRampToValueAtTime(800, now + 0.05);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + 0.05);
  }

  // Soft Music-Box Note for Background Christmas Melody
  _playMusicNote(freq, durationSec) {
    if (!this.ctx || !this.musicPlaying || !freq) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, now);

    const hGain = this.ctx.createGain();
    hGain.gain.setValueAtTime(0.012, now);
    hGain.gain.exponentialRampToValueAtTime(0.0005, now + durationSec);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

    osc.connect(gain);
    harmonic.connect(hGain);
    hGain.connect(this.ctx.destination);
    gain.connect(this.ctx.destination);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + durationSec + 0.02);
    harmonic.stop(now + durationSec + 0.02);
  }

  _scheduleNextMusicNote() {
    if (!this.musicPlaying) return;

    const track = this.tracks[this.currentTrackIndex] || this.tracks[0];
    const melody = track.notes;
    const [freq, durMs] = melody[this.musicStep % melody.length];
    this.musicStep++;

    if (freq > 0) {
      this._playMusicNote(freq, (durMs / 1000) * 1.15);
    }

    this.musicTimer = setTimeout(() => this._scheduleNextMusicNote(), durMs);
  }

  getCurrentTrackName() {
    return (this.tracks[this.currentTrackIndex] || this.tracks[0]).name;
  }

  startChristmasMusic() {
    if (this.musicPlaying) return true;
    this.init();
    this.musicPlaying = true;
    this._scheduleNextMusicNote();
    return true;
  }

  stopChristmasMusic() {
    this.musicPlaying = false;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    return false;
  }

  toggleChristmasMusic() {
    if (this.musicPlaying) {
      return this.stopChristmasMusic();
    }
    return this.startChristmasMusic();
  }

  nextTrack() {
    this.currentTrackIndex = (this.currentTrackIndex + 1) % this.tracks.length;
    this.musicStep = 0;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    if (!this.musicPlaying) {
      this.startChristmasMusic();
    } else {
      this._scheduleNextMusicNote();
    }
    return this.getCurrentTrackName();
  }

  prevTrack() {
    this.currentTrackIndex = (this.currentTrackIndex - 1 + this.tracks.length) % this.tracks.length;
    this.musicStep = 0;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    if (!this.musicPlaying) {
      this.startChristmasMusic();
    } else {
      this._scheduleNextMusicNote();
    }
    return this.getCurrentTrackName();
  }
}

const sounds = new SoundSynthesizer();
