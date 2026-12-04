// Procedural soundtrack adapted from Nate Herk’s MIT-licensed upstream project.
const Music = (() => {
  let ctx, master, comp, verbIn, delayIn, noise, step = 0, nextT = 0, energy = 0, muted = true, started = false;
  const BPM = 112, SPB = 60 / BPM / 4, VOL = 0.25;
  const f = n => 440 * Math.pow(2, (n - 69) / 12);
  const CH = [[53,57,60,64],[52,55,60,62],[50,53,57,60],[50,53,58,62]]; // Fmaj7, C(add9), Dm7, Bbmaj7
  const BASS = [41,36,38,34];
  function init() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
    master = ctx.createGain(); master.gain.value = 0; master.connect(comp); comp.connect(ctx.destination);
    const conv = ctx.createConvolver(); const len = ctx.sampleRate * 2.6; const ib = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ib.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random()*2-1) * Math.pow(1 - i/len, 3); }
    conv.buffer = ib; verbIn = ctx.createGain(); const vg = ctx.createGain(); vg.gain.value = .32; verbIn.connect(conv); conv.connect(vg); vg.connect(master);
    const dl = ctx.createDelay(1); dl.delayTime.value = SPB * 3; const fb = ctx.createGain(); fb.gain.value = .3; const dg = ctx.createGain(); dg.gain.value = .22;
    delayIn = ctx.createGain(); delayIn.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(dg); dg.connect(master);
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random()*2-1;
    return true;
  }
  const env = (g, t, a, peak, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };
  function noiseSrc(t, dur) { const s = ctx.createBufferSource(); s.buffer = noise; s.start(t, Math.random()); s.stop(t + dur); return s; }
  function kick(t, v = 1, long = 0) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + .13 + long*.2); env(g, t, .003, .9*v, .32 + long); o.connect(g); g.connect(master); o.start(t); o.stop(t + .5 + long); }
  function clap(t) { const s = noiseSrc(t, .3), bp = ctx.createBiquadFilter(), g = ctx.createGain(); bp.type='bandpass'; bp.frequency.value=1600; bp.Q.value=.9; env(g, t, .002, .35, .16); s.connect(bp); bp.connect(g); g.connect(master); g.connect(verbIn); }
  function hat(t, v = 1) { const s = noiseSrc(t, .1), hp = ctx.createBiquadFilter(), g = ctx.createGain(); hp.type='highpass'; hp.frequency.value=7500; env(g, t, .001, .12*v, .045); s.connect(hp); hp.connect(g); g.connect(master); }
  function bass(t, n, dur) { const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); o.type='sawtooth'; o.frequency.value=f(n); lp.type='lowpass'; lp.frequency.setValueAtTime(1300,t); lp.frequency.exponentialRampToValueAtTime(380,t+dur); env(g, t, .006, .2, dur); o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t+dur+.05); }
  function pad(t, notes, dur, cut) { const lp = ctx.createBiquadFilter(), g = ctx.createGain(); lp.type='lowpass'; lp.frequency.value=cut; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(.06,t+.7); g.gain.setValueAtTime(.06,t+dur-.3); g.gain.exponentialRampToValueAtTime(0.0001,t+dur+.6); lp.connect(g); g.connect(master); g.connect(verbIn);
    notes.forEach(n => [-7, 7].forEach(dc => { const o = ctx.createOscillator(); o.type='sawtooth'; o.frequency.value=f(n); o.detune.value=dc; o.connect(lp); o.start(t); o.stop(t+dur+.7); })); }
  function pluck(t, n, v = 1) { const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); o.type='triangle'; o.frequency.value=f(n); lp.type='lowpass'; lp.frequency.setValueAtTime(4200,t); lp.frequency.exponentialRampToValueAtTime(700,t+.25); env(g, t, .004, .11*v, .26); o.connect(lp); lp.connect(g); g.connect(master); g.connect(delayIn); o.start(t); o.stop(t+.35); }
  function schedule(s, t) {
    const bar = Math.floor(s/16) % 4, i = s % 16, E = energy;
    if (E <= 0) return;
    if (i === 0) pad(t, CH[bar], 16*SPB, 500 + E*650);
    if (i % 2 === 0) { const ch = CH[bar]; pluck(t, ch[(i/2) % ch.length] + 12, E >= 3 ? .9 : .55); }
    if (E >= 2 && (i === 0 || i === 8 || (E >= 3 && (i === 4 || i === 12)))) kick(t);
    if (E >= 3 && (i === 4 || i === 12)) clap(t);
    if (E >= 2 && i % 4 === 2) hat(t);
    if (E >= 4 && i % 2 === 1) hat(t, .45);
    if (E >= 2 && [0,3,6,8,11,14].includes(i)) bass(t, BASS[bar], SPB*1.7);
  }
  function tick() { if (!ctx) return; while (nextT < ctx.currentTime + .14) { schedule(step, nextT); nextT += SPB; step++; } }
  return {
    start() {
      if (!started) { if (!init()) return; started = true; nextT = ctx.currentTime + .08; setInterval(tick, 25); }
      ctx.resume(); this.applyVol();
    },
    applyVol() { if (!ctx) return; const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setValueAtTime(master.gain.value, t); master.gain.linearRampToValueAtTime(muted ? 0 : VOL, t + .4); },
    toggle() { muted = !muted; if (muted) this.suspend(); else this.start(); return muted; },
    suspend() { ctx && ctx.suspend(); }, resume() { ctx && started && ctx.resume(); },
    setEnergy(e) { energy = e; },
  };
})();
