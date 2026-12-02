/**
 * Tone.js 戲院擬真音效與溫馨環境音樂引擎
 * 100% Web Audio / Tone.js 即時合成，無外部音檔失效風險，且於影片播放時自動柔和避讓 (Ducking)
 */
window.CinemaAudio = (function () {
  let initialized = false;
  let sfxEnabled = true;
  let loungePlaying = false;
  let projectorHumActive = false;
  let videoIsPlaying = false;

  let masterGain = null;
  let loungeGain = null;
  let polySynth = null;
  let bellSynth = null;
  let popSynth = null;
  let catSynth = null;
  let noiseSynth = null;
  let loungeLoop = null;
  let projectorLoop = null;

  const LOUNGE_CHORDS = [
    ['C4', 'E4', 'G4', 'B4'],
    ['A3', 'C4', 'E4', 'G4'],
    ['F3', 'A3', 'C4', 'E4'],
    ['G3', 'B3', 'D4', 'F4'],
    ['E3', 'G3', 'B3', 'D4'],
    ['A3', 'C4', 'F4', 'A4'],
    ['D3', 'F3', 'A3', 'C4'],
    ['G3', 'B3', 'D4', 'A4']
  ];
  let chordIndex = 0;

  async function ensureInit() {
    if (initialized || typeof window.Tone === 'undefined') return initialized;
    try {
      await Tone.start();
      masterGain = new Tone.Gain(0.8).toDestination();
      loungeGain = new Tone.Gain(0.18).connect(masterGain);

      const reverb = new Tone.Reverb({ decay: 2.8, wet: 0.35 }).connect(masterGain);
      const loungeFilter = new Tone.Filter(1100, 'lowpass').connect(loungeGain);

      polySynth = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.08, decay: 0.4, sustain: 0.35, release: 1.4 }
      }).connect(reverb);
      polySynth.volume.value = -10;

      const warmPad = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.45, decay: 0.8, sustain: 0.5, release: 2.2 }
      }).connect(loungeFilter);
      warmPad.volume.value = -8;

      bellSynth = new Tone.PolySynth(Tone.FMSynth, {
        harmonicity: 3.01,
        modulationIndex: 6,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.01, decay: 1.2, sustain: 0.1, release: 1.8 },
        modulation: { type: 'triangle' }
      }).connect(reverb);
      bellSynth.volume.value = -9;

      popSynth = new Tone.MembraneSynth({
        pitchDecay: 0.025,
        octaves: 3,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.001, decay: 0.09, sustain: 0, release: 0.05 }
      }).connect(masterGain);
      popSynth.volume.value = -8;

      catSynth = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.04, decay: 0.25, sustain: 0.2, release: 0.35 }
      }).connect(reverb);
      catSynth.volume.value = -7;

      noiseSynth = new Tone.NoiseSynth({
        noise: { type: 'pink' },
        envelope: { attack: 0.18, decay: 0.55, sustain: 0.1, release: 0.45 }
      });
      const curtainFilter = new Tone.Filter(650, 'bandpass').connect(masterGain);
      noiseSynth.connect(curtainFilter);
      noiseSynth.volume.value = -16;

      loungeLoop = new Tone.Loop((time) => {
        if (!loungePlaying || !sfxEnabled) return;
        const chord = LOUNGE_CHORDS[chordIndex % LOUNGE_CHORDS.length];
        chordIndex++;
        warmPad.triggerAttackRelease(chord, '2n', time, videoIsPlaying ? 0.12 : 0.45);
      }, '2m');

      projectorLoop = new Tone.Loop((time) => {
        if (!projectorHumActive || !sfxEnabled) return;
        popSynth.triggerAttackRelease('C2', '64n', time, 0.06);
      }, '16n');

      Tone.Transport.bpm.value = 74;
      Tone.Transport.start();
      loungeLoop.start(0);
      projectorLoop.start(0);

      initialized = true;
      return true;
    } catch (err) {
      console.warn('Tone.js init skipped:', err);
      return false;
    }
  }

  function updateLoungeDucking() {
    if (!loungeGain || typeof Tone === 'undefined') return;
    const target = !loungePlaying ? 0 : (videoIsPlaying ? 0.03 : 0.2);
    loungeGain.gain.rampTo(target, 0.6);
  }

  return {
    ensureInit,

    isSfxEnabled() {
      return sfxEnabled;
    },

    isLoungePlaying() {
      return loungePlaying;
    },

    async setSfxEnabled(val) {
      sfxEnabled = !!val;
      await ensureInit();
      if (masterGain) {
        masterGain.gain.rampTo(sfxEnabled ? 0.8 : 0, 0.2);
      }
      return sfxEnabled;
    },

    async toggleLoungeMusic(forceState) {
      await ensureInit();
      loungePlaying = typeof forceState === 'boolean' ? forceState : !loungePlaying;
      updateLoungeDucking();
      if (loungePlaying && sfxEnabled && polySynth) {
        polySynth.triggerAttackRelease(['C4', 'E4', 'G4', 'B4'], '8n');
      }
      return loungePlaying;
    },

    setVideoPlayingState(playing) {
      videoIsPlaying = !!playing;
      updateLoungeDucking();
    },

    setProjectorWhir(active) {
      projectorHumActive = !!active;
    },

    async playUIClick(note = 'E5') {
      if (!sfxEnabled) return;
      await ensureInit();
      if (bellSynth) bellSynth.triggerAttackRelease(note, '32n', undefined, 0.25);
    },

    async playCurtainSweep(opening = true) {
      if (!sfxEnabled) return;
      await ensureInit();
      if (noiseSynth) noiseSynth.triggerAttackRelease('0.7');
      if (bellSynth) {
        const notes = opening ? ['C4', 'G4', 'E5'] : ['E5', 'G4', 'C4'];
        const now = Tone.now();
        notes.forEach((n, i) => bellSynth.triggerAttackRelease(n, '16n', now + i * 0.11, 0.28));
      }
    },

    async playPopcornBurst() {
      if (!sfxEnabled) return;
      await ensureInit();
      if (!popSynth) return;
      const now = Tone.now();
      const pitches = ['G4', 'C5', 'E5', 'A4', 'D5', 'F5', 'B4', 'G5'];
      for (let i = 0; i < 8; i++) {
        const pitch = pitches[Math.floor(Math.random() * pitches.length)];
        popSynth.triggerAttackRelease(pitch, '32n', now + i * 0.055 + Math.random() * 0.02, 0.55);
      }
    },

    async playCharacterGreeting(index = 0) {
      if (!sfxEnabled) return;
      await ensureInit();
      if (!polySynth) return;
      const scales = [
        ['C4', 'E4', 'G4'],
        ['D4', 'F#4', 'A4'],
        ['F4', 'A4', 'C5'],
        ['G4', 'B4', 'D5'],
        ['A3', 'E4', 'A4'],
        ['E4', 'G#4', 'B4']
      ];
      const chord = scales[index % scales.length];
      const now = Tone.now();
      chord.forEach((n, i) => polySynth.triggerAttackRelease(n, '16n', now + i * 0.07, 0.45));
    },

    async playCatMeow() {
      if (!sfxEnabled) return;
      await ensureInit();
      if (!catSynth) return;
      const now = Tone.now();
      catSynth.triggerAttack('F5', now, 0.65);
      catSynth.frequency.exponentialRampToValueAtTime(780, now + 0.12);
      catSynth.frequency.exponentialRampToValueAtTime(520, now + 0.38);
      catSynth.triggerRelease(now + 0.4);
    },

    async playMoodChord(chord = ['C4', 'E4', 'G4', 'B4']) {
      if (!sfxEnabled) return;
      await ensureInit();
      if (bellSynth) bellSynth.triggerAttackRelease(chord, '2n', undefined, 0.42);
    },

    async playQuizFeedback(correct = true) {
      if (!sfxEnabled) return;
      await ensureInit();
      if (!bellSynth) return;
      const now = Tone.now();
      if (correct) {
        bellSynth.triggerAttackRelease('E5', '16n', now, 0.45);
        bellSynth.triggerAttackRelease('A5', '8n', now + 0.11, 0.55);
      } else {
        bellSynth.triggerAttackRelease('D4', '16n', now, 0.35);
        bellSynth.triggerAttackRelease('C4', '8n', now + 0.12, 0.35);
      }
    },

    async playTimerBell() {
      if (!sfxEnabled) return;
      await ensureInit();
      if (!bellSynth) return;
      const now = Tone.now();
      bellSynth.triggerAttackRelease(['C5', 'G5'], '1n', now, 0.6);
      bellSynth.triggerAttackRelease(['E5', 'C6'], '1n', now + 0.45, 0.65);
    }
  };
})();
