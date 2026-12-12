// Generated WebAudio sound for The Lantern Cartographer — no audio files.
// The context is created lazily on the first user interaction, as browsers
// require. Every effect is a few oscillators with short envelopes.
(function () {
  'use strict';

  var ctx = null;
  var muted = false;

  function ensure() {
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function tone(freq, start, dur, type, gain, slideTo) {
    if (muted || !ensure()) return;
    var t = ctx.currentTime + start;
    var osc = ctx.createOscillator();
    var amp = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(gain || 0.12, t + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  var sounds = {
    step: function () { tone(190 + Math.random() * 40, 0, 0.07, 'triangle', 0.025, 130); },
    bump: function () { tone(96, 0, 0.1, 'sine', 0.07, 70); },
    crumb: function () { tone(740, 0, 0.09, 'sine', 0.06); tone(1108, 0.05, 0.1, 'sine', 0.05); },
    hint: function () { tone(880, 0, 0.35, 'sine', 0.05, 1320); },
    star: function () {
      [659.25, 783.99, 987.77, 1318.5].forEach(function (f, i) {
        tone(f, i * 0.07, 0.32, 'sine', 0.09);
      });
    },
    unlock: function () {
      [392, 523.25, 659.25, 783.99].forEach(function (f, i) {
        tone(f, i * 0.1, 0.5, 'triangle', 0.11);
      });
      tone(1567.98, 0.42, 0.7, 'sine', 0.07);
    },
    locked: function () { tone(220, 0, 0.16, 'square', 0.035, 185); tone(220, 0.18, 0.16, 'square', 0.035, 185); },
    shade: function () {
      tone(440, 0, 0.45, 'sawtooth', 0.06, 110);
      tone(466, 0, 0.45, 'sawtooth', 0.05, 117);
    },
    descend: function () { tone(523.25, 0, 0.6, 'triangle', 0.1, 261.63); tone(783.99, 0.15, 0.6, 'sine', 0.06, 392); },
    win: function () {
      [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
        tone(f, i * 0.14, 0.55, 'triangle', 0.11);
      });
      tone(2093, 1.0, 0.9, 'sine', 0.06);
    },
  };

  window.LC = window.LC || {};
  window.LC.audio = {
    unlock: ensure,
    play: function (name) { if (sounds[name]) sounds[name](); },
    toggleMute: function () { muted = !muted; return muted; },
    isMuted: function () { return muted; },
  };
})();
