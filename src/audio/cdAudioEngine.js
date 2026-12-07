/**
 * Dual-mode CD Audio Engine:
 * 1. Built-in lush Web Audio polyphonic ambient/lo-fi synth (unique musical composition per album,
 *    zero external files needed so every CD plays real pleasant music out of the box!)
 * 2. Seamless user-uploaded real audio file playback (MP3 / WAV / M4A / OGG / FLAC via HTMLAudioElement
 *    routed into Web Audio Gain + Analyser for smooth lid-coupled fade-in/fade-out and live visualizer pulse!)
 * 3. Subtle physical CD jewel-case click & spin-up foley when opening/closing the lid.
 */
export class CdAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.analyser = null;
    this.freqData = null;

    this.currentAlbum = null;
    this.isPlaying = false;
    this.mode = 'synth'; // 'synth' | 'file'

    // Map of albumId -> { url, filename, audioEl, sourceNode }
    this.customTracks = new Map();

    // Synth loop scheduler state
    this.synthInterval = null;
    this.synthStep = 0;
    this.synthStartTime = 0;
    this.synthElapsed = 0;
    this.synthDuration = 96; // 1:36 looping showcase duration
    this.activeVoices = new Set();
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 128;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  /**
   * Plays a crisp, tactile polycarbonate snap + subtle disc spin-up click
   */
  playCaseClick(isOpen = true) {
    try {
      this._ensureContext();
      const now = this.ctx.currentTime;

      // Short filtered noise burst (plastic jewel-case latch click)
      const bufSize = Math.floor(this.ctx.sampleRate * 0.035);
      const buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.22));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = isOpen ? 2600 : 1850;
      filter.Q.value = 2.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.034);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
    } catch {
      // Ignore audio errors prior to user gesture
    }
  }

  /**
   * Plays a crisp tactile Japanese washi paper tear foley (~290ms) when peeling a blind-box seal
   */
  playPaperTear() {
    try {
      this._ensureContext();
      const now = this.ctx.currentTime;
      const dur = 0.29;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);

      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Organic tearing envelope: quick grab -> textured flutter rip -> crisp tail snap
        const env =
          Math.sin(Math.min(1, t * 5) * Math.PI * 0.5) *
          Math.pow(1 - t, 1.15) *
          (0.65 + 0.35 * Math.sin(t * 95) * Math.cos(t * 43));
        data[i] = (Math.random() * 2 - 1) * env;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1900, now);
      bp.frequency.exponentialRampToValueAtTime(3400, now + dur * 0.72);
      bp.frequency.exponentialRampToValueAtTime(1400, now + dur);
      bp.Q.value = 1.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch {
      // Ignore prior to user gesture
    }
  }

  /**
   * Plays a tactile mechanical double-click latch rattle when tapping a date-locked Advent CD
   */
  playLockedLatch() {
    try {
      this._ensureContext();
      const now = this.ctx.currentTime;
      [0, 0.082].forEach((offset, idx) => {
        const start = now + offset;
        const bufSize = Math.floor(this.ctx.sampleRate * 0.026);
        const buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.18));
        }
        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = idx === 0 ? 1550 : 1280;
        filter.Q.value = 3.2;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(idx === 0 ? 0.19 : 0.14, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.025);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        noise.start(start);
      });
    } catch {
      // Ignore prior to user gesture
    }
  }

  /**
   * Attaches a user-supplied MP3/WAV/M4A file to a specific album
   */
  /**
   * Registers a static audio URL (e.g. public/audio/01.mp3) to be attached lazily on first play,
   * so no AudioContext is created before a user gesture.
   */
  registerAudioUrl(albumId, url, displayName = '') {
    if (!this.pendingUrls) this.pendingUrls = new Map();
    if (!this.customTracks.has(albumId)) {
      this.pendingUrls.set(albumId, { url, displayName });
    }
  }

  _attachPendingUrl(albumId) {
    const pending = this.pendingUrls && this.pendingUrls.get(albumId);
    if (!pending || this.customTracks.has(albumId)) return;
    this.pendingUrls.delete(albumId);
    const audioEl = new Audio(pending.url);
    audioEl.loop = true;
    audioEl.crossOrigin = 'anonymous';
    audioEl.preload = 'auto';
    const sourceNode = this.ctx.createMediaElementSource(audioEl);
    sourceNode.connect(this.masterGain);
    this.customTracks.set(albumId, {
      url: pending.url,
      filename: pending.displayName || '',
      audioEl,
      sourceNode,
      isStatic: true,
    });
  }

  setCustomAudioFile(albumId, file) {
    this._ensureContext();
    if (this.pendingUrls) this.pendingUrls.delete(albumId);
    const existing = this.customTracks.get(albumId);
    if (existing) {
      existing.audioEl.pause();
      if (!existing.isStatic) URL.revokeObjectURL(existing.url);
    }

    const url = URL.createObjectURL(file);
    const audioEl = new Audio(url);
    audioEl.loop = true;
    audioEl.crossOrigin = 'anonymous';
    const sourceNode = this.ctx.createMediaElementSource(audioEl);
    sourceNode.connect(this.masterGain);

    const cleanName = file.name.replace(/\.[^/.]+$/, '');
    this.customTracks.set(albumId, {
      url,
      filename: cleanName,
      audioEl,
      sourceNode,
    });

    // If this album is currently playing, switch immediately to the uploaded track
    if (this.currentAlbum && this.currentAlbum.id === albumId && this.isPlaying) {
      this._stopSynth();
      this.mode = 'file';
      audioEl.currentTime = 0;
      audioEl.play().catch(() => {});
    }

    return cleanName;
  }

  getTrackDisplayName(album) {
    const custom = this.customTracks.get(album.id);
    return custom ? custom.filename : album.trackTitle;
  }

  /**
   * Starts playing the given album smoothly (fade-in coupled to lid open)
   */
  playAlbum(album) {
    this._ensureContext();

    if (this.currentAlbum && this.currentAlbum.id !== album.id) {
      this._stopImmediate();
    }
    this.currentAlbum = album;
    this.isPlaying = true;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(0.72, now + 0.65);

    this._attachPendingUrl(album.id);
    const custom = this.customTracks.get(album.id);
    if (custom) {
      this.mode = 'file';
      this._stopSynth();
      const startSec = Number(album.chorusStartSec) || 0;
      if (
        startSec > 0 &&
        custom.audioEl.currentTime < 1 &&
        (!custom.audioEl.duration || startSec < custom.audioEl.duration - 2)
      ) {
        try {
          custom.audioEl.currentTime = startSec;
        } catch {
          // ignore if metadata not loaded yet
        }
      }
      custom.audioEl.play().catch(() => {});
    } else {
      this.mode = 'synth';
      this._startSynth(album);
    }
  }

  /**
   * Smoothly fades out & pauses audio (coupled to closing the lid or clicking Back)
   */
  stopSmooth(fadeSeconds = 0.55) {
    if (!this.ctx || !this.isPlaying) {
      this.isPlaying = false;
      return;
    }
    this.isPlaying = false;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(0.0001, now + fadeSeconds);

    const albumAtStop = this.currentAlbum;
    setTimeout(() => {
      if (!this.isPlaying) {
        this._stopSynth();
        if (albumAtStop) {
          const custom = this.customTracks.get(albumAtStop.id);
          if (custom) custom.audioEl.pause();
        }
      }
    }, Math.round(fadeSeconds * 1000) + 60);
  }

  togglePlayPause() {
    if (!this.currentAlbum) return false;
    if (this.isPlaying) {
      this.stopSmooth(0.28);
      return false;
    } else {
      this.playAlbum(this.currentAlbum);
      return true;
    }
  }

  seekToFraction(frac) {
    if (!this.currentAlbum) return;
    const clamped = Math.max(0, Math.min(1, frac));
    const custom = this.customTracks.get(this.currentAlbum.id);
    if (custom && custom.audioEl.duration && Number.isFinite(custom.audioEl.duration)) {
      custom.audioEl.currentTime = clamped * custom.audioEl.duration;
    } else {
      this.synthElapsed = clamped * this.synthDuration;
      if (this.ctx) {
        this.synthStartTime = this.ctx.currentTime - this.synthElapsed;
      }
    }
  }

  getProgress() {
    if (!this.currentAlbum) return { current: 0, duration: 90, fraction: 0 };
    const custom = this.customTracks.get(this.currentAlbum.id);
    if (custom && custom.audioEl.duration && Number.isFinite(custom.audioEl.duration)) {
      const current = custom.audioEl.currentTime;
      const duration = custom.audioEl.duration;
      return { current, duration, fraction: duration > 0 ? current / duration : 0 };
    }
    if (this.isPlaying && this.ctx) {
      this.synthElapsed = (this.ctx.currentTime - this.synthStartTime) % this.synthDuration;
    }
    return {
      current: this.synthElapsed,
      duration: this.synthDuration,
      fraction: this.synthElapsed / this.synthDuration,
    };
  }

  /**
   * Returns 0..1 normalized real-time audio energy for subtle visual shimmer
   */
  getAudioPulse() {
    if (!this.analyser || !this.isPlaying) return 0;
    this.analyser.getByteFrequencyData(this.freqData);
    let sum = 0;
    const bins = Math.min(20, this.freqData.length);
    for (let i = 0; i < bins; i++) sum += this.freqData[i];
    return Math.min(1, sum / (bins * 170));
  }

  _stopImmediate() {
    this._stopSynth();
    this.customTracks.forEach((entry) => entry.audioEl.pause());
  }

  _stopSynth() {
    if (this.synthInterval) {
      clearInterval(this.synthInterval);
      this.synthInterval = null;
    }
    this.activeVoices.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    });
    this.activeVoices.clear();
  }

  /**
   * Warm Rhodes-like ambient chord + delicate arpeggio + sub-bass generator
   */
  _startSynth(album) {
    this._stopSynth();
    const { bpm, chords, arpNotes, waveform, padTone } = album.music;
    const stepMs = (60 / bpm / 2) * 1000; // eighth-note pulse
    this.synthStep = 0;
    this.synthStartTime = this.ctx.currentTime - this.synthElapsed;

    const triggerStep = () => {
      if (!this.isPlaying || !this.ctx) return;
      const now = this.ctx.currentTime;
      const barIndex = Math.floor(this.synthStep / 8) % chords.length;
      const beatInBar = this.synthStep % 8;
      const chord = chords[barIndex];

      // On beat 0 of each bar, swell a warm lush 4-note chord pad + soft sub bass
      if (beatInBar === 0) {
        const barDuration = (stepMs * 8) / 1000;
        this._playPadChord(chord, now, barDuration * 1.12, padTone);
        this._playSubBass(chord[0] * 0.5, now, barDuration * 0.95);
      }

      // Delicate syncopated Rhodes / bell melody notes
      if (beatInBar === 0 || beatInBar === 3 || beatInBar === 5 || beatInBar === 6) {
        const noteFreq = arpNotes[(this.synthStep + barIndex) % arpNotes.length];
        this._playPluck(noteFreq, now, 1.35, waveform, beatInBar === 0 ? 0.13 : 0.085);
      }

      // Soft warm lo-fi brush tick on beats 2 & 6
      if (beatInBar === 2 || beatInBar === 6) {
        this._playSoftPerc(now, beatInBar === 2 ? 0.025 : 0.018);
      }

      this.synthStep++;
    };

    triggerStep();
    this.synthInterval = setInterval(triggerStep, stepMs);
  }

  _playPadChord(freqs, startTime, duration, cutoffFreq) {
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffFreq * 0.7, startTime);
    filter.frequency.linearRampToValueAtTime(cutoffFreq * 1.35, startTime + duration * 0.45);
    filter.frequency.linearRampToValueAtTime(cutoffFreq * 0.65, startTime + duration);

    const chordGain = this.ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, startTime);
    chordGain.gain.linearRampToValueAtTime(0.11, startTime + 0.45);
    chordGain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    filter.connect(chordGain);
    chordGain.connect(this.masterGain);

    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.value = f;
      osc.detune.value = (idx - 1.5) * 4.5; // gentle analog chorus warmth
      osc.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.05);
      this.activeVoices.add(osc);
      osc.onended = () => this.activeVoices.delete(osc);
    });
  }

  _playSubBass(freq, startTime, duration) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(0.15, startTime + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
    this.activeVoices.add(osc);
    osc.onended = () => this.activeVoices.delete(osc);
  }

  _playPluck(freq, startTime, duration, waveform, volume) {
    const osc = this.ctx.createOscillator();
    osc.type = waveform;
    osc.frequency.value = freq;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, startTime);
    filter.frequency.exponentialRampToValueAtTime(520, startTime + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.05);
    this.activeVoices.add(osc);
    osc.onended = () => this.activeVoices.delete(osc);
  }

  _playSoftPerc(startTime, volume) {
    const len = Math.floor(this.ctx.sampleRate * 0.028);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.3));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 4800;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0005, startTime + 0.028);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.masterGain);
    src.start(startTime);
  }
}
