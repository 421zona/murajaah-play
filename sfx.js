/**
 * sfx.js — Modul Efek Suara (SFX) Ringan Berbasis Web Audio API Murni
 * Zero asset eksternal (tanpa file MP3/WAV), mendukung iOS/iPadOS Safari & mode offline 100%.
 * - playTap()         : bunyi pop lembut saat tombol / pilihan kata ditekan.
 * - playCorrect()     : nada 'ding' ceria (C5 -> E5) saat tebakan kata benar.
 * - playWrong()       : nada 'buzz' rendah pendek saat salah pilih kata.
 * - playComplete()    : chime singkat saat 1 ayat selesai disusun.
 * - playCelebration() : melodi akor pendek saat 1 surah berhasil diselesaikan.
 */

const SFX = (() => {
  let audioCtx = null;
  let muted = false;

  function ensureContext() {
    if (muted || typeof window === 'undefined') return null;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;

      if (!audioCtx || audioCtx.state === 'closed') {
        audioCtx = new AudioCtx();
      }
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        Promise.resolve(audioCtx.resume()).catch(() => {});
      }
      return audioCtx;
    } catch {
      return null;
    }
  }

  function scheduleTone(ctx, options) {
    try {
      const {
        type = 'sine',
        freqStart,
        freqEnd = freqStart,
        startTime,
        duration,
        peakGain = 0.08,
        filterFreq = null,
      } = options;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, startTime);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, freqEnd),
          startTime + duration
        );
      }

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(
        peakGain,
        startTime + Math.min(0.012, duration * 0.25)
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      if (filterFreq) {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(filterFreq, startTime);
        osc.connect(filter);
        filter.connect(gain);
      } else {
        osc.connect(gain);
      }

      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + duration + 0.015);
    } catch {
      // Abaikan jika browser membatasi Web Audio di dalam iframe/background tab
    }
  }

  /**
   * 1. Bunyi pop lembut saat tombol atau opsi kata ditekan.
   */
  function playTap() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    scheduleTone(ctx, {
      type: 'sine',
      freqStart: 420,
      freqEnd: 620,
      startTime: now,
      duration: 0.045,
      peakGain: 0.065,
    });
  }

  /**
   * 2. Nada 'ding' ceria (dua nada C5 -> E5) saat tebakan kata benar.
   */
  function playCorrect() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    scheduleTone(ctx, {
      type: 'sine',
      freqStart: 523.25, // C5
      startTime: now,
      duration: 0.16,
      peakGain: 0.1,
    });
    scheduleTone(ctx, {
      type: 'sine',
      freqStart: 659.25, // E5
      startTime: now + 0.085,
      duration: 0.24,
      peakGain: 0.11,
    });
  }

  /**
   * 3. Nada 'buzz' rendah pendek saat salah pilih kata.
   */
  function playWrong() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    scheduleTone(ctx, {
      type: 'triangle',
      freqStart: 190,
      freqEnd: 138,
      startTime: now,
      duration: 0.18,
      peakGain: 0.1,
      filterFreq: 400,
    });
    scheduleTone(ctx, {
      type: 'sawtooth',
      freqStart: 146,
      freqEnd: 116,
      startTime: now + 0.015,
      duration: 0.15,
      peakGain: 0.045,
      filterFreq: 320,
    });
  }

  /**
   * Chime ringan saat satu ayat selesai disusun.
   */
  function playComplete() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const notes = [
      { freq: 523.25, delay: 0.0, dur: 0.18, gain: 0.085 }, // C5
      { freq: 659.25, delay: 0.08, dur: 0.2, gain: 0.09 }, // E5
      { freq: 783.99, delay: 0.16, dur: 0.3, gain: 0.095 }, // G5
    ];

    for (const note of notes) {
      scheduleTone(ctx, {
        type: 'sine',
        freqStart: note.freq,
        startTime: now + note.delay,
        duration: note.dur,
        peakGain: note.gain,
      });
    }
  }

  /**
   * 4. Melodi akor pendek ceria saat 1 surah berhasil diselesaikan sepenuhnya.
   */
  function playCelebration() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Arpeggio naik C5 -> E5 -> G5 -> C6
    const arpeggio = [
      { freq: 523.25, delay: 0.0, dur: 0.22, gain: 0.09 }, // C5
      { freq: 659.25, delay: 0.09, dur: 0.22, gain: 0.095 }, // E5
      { freq: 783.99, delay: 0.18, dur: 0.24, gain: 0.1 }, // G5
      { freq: 1046.5, delay: 0.27, dur: 0.55, gain: 0.11 }, // C6
    ];

    for (const note of arpeggio) {
      scheduleTone(ctx, {
        type: 'sine',
        freqStart: note.freq,
        startTime: now + note.delay,
        duration: note.dur,
        peakGain: note.gain,
      });
    }

    // Akor penutup hangat (C5 + E5 + G5) bersamaan dengan nada puncak
    const chordFreqs = [523.25, 659.25, 783.99];
    for (const freq of chordFreqs) {
      scheduleTone(ctx, {
        type: 'triangle',
        freqStart: freq,
        startTime: now + 0.27,
        duration: 0.58,
        peakGain: 0.05,
        filterFreq: 1600,
      });
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
  }

  function isMuted() {
    return muted;
  }

  return {
    playTap,
    playCorrect,
    playWrong,
    playComplete,
    playCelebration,
    setMuted,
    isMuted,
  };
})();

export { SFX };
