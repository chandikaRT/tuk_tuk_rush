'use strict';
// Tuk Tuk Rush — sound. Everything is synthesised with Web Audio, so the game makes noise with no files.
// To use recorded sounds instead, list them in assets/sounds/sounds.json (see assets/README.md):
//   { "crash": ["sounds/crash1.ogg", "sounds/crash2.ogg"], "hit": ["sounds/punch.ogg"], ... }
// Any event with files plays a random one of them; the rest stay synthesised.

const Sound = (() => {
  let ac = null, master = null, muted = localStorage.getItem('tuk.muted') === '1';
  let engine = null, ambience = null;
  const buffers = {};          // event name -> [AudioBuffer]
  let manifest = null;

  function init() {
    if (ac) return;
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.8;
    master.connect(ac.destination);
    loadManifest();
  }
  // Browsers only allow audio after the player presses something.
  addEventListener('keydown', () => { init(); if (ac.state === 'suspended') ac.resume(); }, { capture: true });

  async function loadManifest() {
    try {
      const res = await fetch('assets/sounds/sounds.json', { cache: 'no-store' });
      if (!res.ok) return;
      manifest = await res.json();
      for (const [name, files] of Object.entries(manifest)) {
        if (name.startsWith('_') || !Array.isArray(files)) continue;
        buffers[name] = [];
        for (const f of files) {
          try {
            const data = await (await fetch(`assets/${f}`)).arrayBuffer();
            buffers[name].push(await ac.decodeAudioData(data));
          } catch (e) { console.warn('Sound file failed to load:', f, e); }
        }
      }
    } catch (e) { /* no manifest: synth only */ }
  }

  // ----- building blocks -----
  function noiseBuffer(seconds) {
    const b = ac.createBuffer(1, Math.floor(ac.sampleRate * seconds), ac.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  let noise = null;
  function noiseSource() {
    noise = noise || noiseBuffer(2);
    const s = ac.createBufferSource(); s.buffer = noise; s.loop = true;
    s.loopStart = Math.random(); return s;
  }
  function env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  function tone(type, f0, f1, dur, vol, t = ac.currentTime) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, 0.005, vol, dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function hiss(filterType, freq, q, dur, vol, t = ac.currentTime, sweepTo) {
    const s = noiseSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = filterType; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    env(g, t, 0.005, vol, dur); s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur + 0.05);
  }

  const SYNTH = {
    whoosh: v => hiss('bandpass', 600, 1.2, 0.22, 0.35 * v, undefined, 2400),
    hit: v => { tone('sine', 140, 55, 0.18, 0.9 * v); hiss('lowpass', 1800, 0.7, 0.12, 0.5 * v); },
    thud: v => { tone('sine', 90, 45, 0.15, 0.6 * v); hiss('lowpass', 500, 0.7, 0.1, 0.3 * v); },
    crash: v => {
      const t = ac.currentTime;
      tone('sine', 110, 35, 0.4, 0.9 * v, t);
      hiss('lowpass', 2500, 0.5, 0.6, 0.7 * v, t, 300);
      for (let i = 0; i < 4; i++) tone('square', 800 + Math.random() * 1600, 300, 0.12, 0.08 * v, t + 0.05 + i * 0.07);
    },
    wreck: v => { SYNTH.crash(v); tone('sawtooth', 220, 40, 0.9, 0.2 * v, ac.currentTime + 0.15); },
    beep: v => tone('square', 660, 660, 0.18, 0.25 * v),
    go: v => tone('square', 990, 990, 0.45, 0.28 * v),
    finish: v => {
      const t = ac.currentTime;
      [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.25, 0.3 * v, t + i * 0.12));
    },
    buy: v => {                                    // cash-register "ka-ching"
      const t = ac.currentTime;
      tone('square', 1320, 1320, 0.08, 0.18 * v, t); tone('square', 1760, 1760, 0.25, 0.2 * v, t + 0.08);
      hiss('highpass', 6000, 0.7, 0.12, 0.15 * v, t + 0.05);
    },
    nope: v => tone('square', 180, 140, 0.22, 0.2 * v),
    horn: v => { const t = ac.currentTime; tone('square', 420, 410, 0.35, 0.15 * v, t); tone('square', 520, 505, 0.35, 0.12 * v, t); },
  };

  function play(name, vol = 1) {
    if (!ac || muted) return;
    const list = buffers[name];
    if (list && list.length) {
      const s = ac.createBufferSource(), g = ac.createGain();
      s.buffer = list[Math.floor(Math.random() * list.length)];
      s.playbackRate.value = 0.92 + Math.random() * 0.16;
      g.gain.value = vol; s.connect(g).connect(master); s.start();
      return;
    }
    if (SYNTH[name]) SYNTH[name](vol);
  }

  // ----- the two-stroke engine: a buzzy saw, chopped by a fast "putt-putt" -----
  function startEngine() {
    const osc = ac.createOscillator(), sub = ac.createOscillator();
    const chop = ac.createOscillator(), chopGain = ac.createGain();
    const amp = ac.createGain(), filt = ac.createBiquadFilter(), out = ac.createGain();
    osc.type = 'sawtooth'; sub.type = 'square';
    chop.type = 'square'; chopGain.gain.value = 0.5;
    amp.gain.value = 0.5;
    chop.connect(chopGain).connect(amp.gain);
    filt.type = 'lowpass'; filt.frequency.value = 600; filt.Q.value = 3;
    osc.connect(amp); sub.connect(amp);
    amp.connect(filt).connect(out).connect(master);
    out.gain.value = 0;
    osc.start(); sub.start(); chop.start();
    engine = { osc, sub, chop, filt, out };
    if (buffers.engine && buffers.engine.length) {       // a recorded loop replaces the synth
      const s = ac.createBufferSource(); s.buffer = buffers.engine[0]; s.loop = true;
      const g = ac.createGain(); g.gain.value = 0; s.connect(g).connect(master); s.start();
      engine.loop = s; engine.loopGain = g;
    }
  }
  function startAmbience() {
    if (buffers.ambience && buffers.ambience.length) {
      const s = ac.createBufferSource(); s.buffer = buffers.ambience[0]; s.loop = true;
      const g = ac.createGain(); g.gain.value = 0.25; s.connect(g).connect(master); s.start();
      ambience = g; return;
    }
    // Synth street hum: filtered noise with the odd distant horn.
    const s = noiseSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    f.type = 'lowpass'; f.frequency.value = 350; g.gain.value = 0.05;
    s.connect(f).connect(g).connect(master); s.start();
    ambience = g;
  }
  let hornT = 3;

  // Called every frame by world3d.js. throttle01: 0..1 of top speed; running: engine on.
  function update(dt, speed01, running, inRace) {
    if (!ac) return;
    if (!engine) startEngine();
    if (!ambience) startAmbience();
    const t = ac.currentTime, v = Math.max(0, Math.min(1.2, speed01));
    const rpm = 0.25 + v * 0.75;
    engine.osc.frequency.setTargetAtTime(45 + rpm * 85, t, 0.08);
    engine.sub.frequency.setTargetAtTime(22 + rpm * 42, t, 0.08);
    engine.chop.frequency.setTargetAtTime(9 + rpm * 26, t, 0.08);
    engine.filt.frequency.setTargetAtTime(350 + rpm * 900, t, 0.1);
    engine.out.gain.setTargetAtTime(running ? 0.06 + v * 0.07 : 0, t, 0.15);
    if (engine.loop) {
      engine.loop.playbackRate.setTargetAtTime(0.7 + rpm * 0.8, t, 0.1);
      engine.loopGain.gain.setTargetAtTime(running ? 0.5 : 0, t, 0.15);
      engine.out.gain.setTargetAtTime(0, t, 0.05);
    }
    if (inRace) {
      hornT -= dt;
      if (hornT <= 0) { hornT = 4 + Math.random() * 7; play('horn', 0.25 + Math.random() * 0.3); }
    }
  }

  function toggleMute() {
    muted = !muted;
    localStorage.setItem('tuk.muted', muted ? '1' : '0');
    if (master) master.gain.value = muted ? 0 : 0.8;
  }

  return { play, update, toggleMute, get muted() { return muted; }, get manifest() { return manifest; } };
})();
window.Sound = Sound;
