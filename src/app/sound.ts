// @ts-nocheck
// Copyright (c) 2026 Shuyang Fei. All rights reserved. Not licensed for use, copying or distribution; see LICENSE.
/* app.js: sound (split from app.js). */
import { ls } from './base';
import { S } from './state';

// ---------- sound: a small synthesized kit, no files. Every event has a tier; bigger events get more layers. ----------
S.actx = null;
export function sfx(kind, v) {
  if (!ls('sideline.sound', true)) return;
  try {
    S.actx = S.actx || new (window.AudioContext || window.webkitAudioContext)(); if (S.actx.state !== 'running') S.actx.resume(); // iPhones leave it 'interrupted', not 'suspended', after a call or the app going to the background
    var t = S.actx.currentTime, out = S.actx.destination;
    var tone = function (f, at, dur, type, vol, f2) { var o = S.actx.createOscillator(), g = S.actx.createGain(); o.type = type || 'triangle'; o.frequency.setValueAtTime(f, t + at); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + at + dur); g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(vol || 0.1, t + at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur); o.connect(g); g.connect(out); o.start(t + at); o.stop(t + at + dur + 0.03); };
    var hiss = function (at, dur, type, freq, vol, q) { var n = Math.floor(S.actx.sampleRate * dur), buf = S.actx.createBuffer(1, n, S.actx.sampleRate), d = buf.getChannelData(0); for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; var src = S.actx.createBufferSource(), fl = S.actx.createBiquadFilter(), g = S.actx.createGain(); src.buffer = buf; fl.type = type; fl.frequency.value = freq; fl.Q.value = q || 0.8; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(vol, t + at + dur * 0.25); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur); src.connect(fl); fl.connect(g); g.connect(out); src.start(t + at); };
    if (kind === 'tap') tone(660, 0, 0.045, 'triangle', 0.05, 880);
    else if (kind === 'pick') { tone(520, 0, 0.06, 'triangle', 0.07, 780); }
    else if (kind === 'catch') tone(150, 0, 0.07, 'sine', 0.16, 90);
    else if (kind === 'shot') hiss(0, 0.16, 'bandpass', 900, 0.05, 1.2);
    else if (kind === 'block') { tone(110, 0, 0.16, 'sine', 0.3, 50); hiss(0, 0.1, 'lowpass', 500, 0.18); }
    else if (kind === 'make') { hiss(0, 0.3, 'highpass', 2600, 0.12); tone(523, 0.08, 0.16, 'triangle', 0.1); tone(v >= 3 ? 1047 : 784, 0.2, 0.3, 'triangle', 0.11); hiss(0.1, 0.9, 'bandpass', 1300, v >= 3 ? 0.06 : 0.035, 0.4); }
    else if (kind === 'miss') { tone(410, 0, 0.11, 'square', 0.05, 380); tone(633, 0.005, 0.09, 'square', 0.035); tone(150, 0.02, 0.12, 'sine', 0.12, 100); }
    else if (kind === 'whistle') { tone(2300, 0, 0.2, 'sine', 0.06, 2150); tone(2420, 0, 0.2, 'sine', 0.04, 2300); }
    else if (kind === 'swing') hiss(0, 0.32, 'bandpass', 500, 0.05, 0.6);
    else if (kind === 'good') { tone(523, 0, 0.14, 'triangle', 0.1); tone(784, 0.11, 0.24, 'triangle', 0.1); }
    else if (kind === 'bad') { tone(233, 0, 0.16, 'triangle', 0.09); tone(175, 0.12, 0.3, 'triangle', 0.09); }
    else if (kind === 'win') { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.11, 0.26, 'triangle', 0.11); }); hiss(0.2, 1.4, 'bandpass', 1300, 0.07, 0.4); }
    else if (kind === 'buzzer') { tone(196, 0, 0.7, 'sawtooth', 0.07); tone(199, 0, 0.7, 'square', 0.04); }
  } catch (e) { /* no audio */ }
}
