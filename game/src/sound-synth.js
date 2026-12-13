// sound-synth.js — every sound is synthesized with WebAudio: soft footsteps,
// the Sun Seed chime, the flare whoosh, the Warden's thorn sting, the gate bell.
// No audio files, nothing to load. M toggles mute.
'use strict';

const SoundSynth = (() => {
  let ctx = null, muted = false, ambientNodes = null;

  function ensureContext() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo, delay) {
    if (muted || !ensureContext()) return;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain || 0.08, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  function noiseBurst(dur, gain, filterFreq) {
    if (muted || !ensureContext()) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = filterFreq || 900;
    const g = ctx.createGain(); g.gain.value = gain;
    src.connect(filter).connect(g).connect(ctx.destination);
    src.start();
  }

  // A slow two-note pad under everything, quiet enough to forget.
  function startAmbient() {
    if (muted || ambientNodes || !ensureContext()) return;
    const g = ctx.createGain(); g.gain.value = 0.016;
    const oscs = [196, 294].map((f) => {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      o.connect(g); o.start(); return o;
    });
    const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
    lfo.frequency.value = 0.07; lfoGain.gain.value = 0.007;
    lfo.connect(lfoGain).connect(g.gain); lfo.start();
    g.connect(ctx.destination);
    ambientNodes = { oscs, lfo, g };
  }

  return {
    unlock() { ensureContext(); startAmbient(); },
    toggleMute() { muted = !muted; if (muted && ambientNodes) { ambientNodes.g.disconnect(); ambientNodes = null; } else startAmbient(); return muted; },
    isMuted() { return muted; },
    step() { noiseBurst(0.05, 0.025, 700); },
    bump() { tone(90, 0.09, 'sine', 0.06, 60); },
    seed() { tone(880, 0.35, 'sine', 0.09); tone(1318, 0.45, 'sine', 0.07, null, 0.09); },
    gateOpen() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.6, 'triangle', 0.09, null, i * 0.11)); },
    flare() { noiseBurst(0.5, 0.10, 2600); tone(1568, 0.4, 'sine', 0.04, 2093); },
    chalk() { noiseBurst(0.08, 0.05, 3200); },
    bramble() { tone(220, 0.22, 'sawtooth', 0.05, 110); noiseBurst(0.15, 0.06, 1400); },
    sting() { tone(740, 0.3, 'square', 0.05, 185); tone(110, 0.4, 'sine', 0.10, 55, 0.05); },
    win() { [659, 784, 988, 1318, 1568].forEach((f, i) => tone(f, 0.7, 'triangle', 0.09, null, i * 0.13)); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, 'triangle', 0.08, null, i * 0.16)); },
  };
})();
