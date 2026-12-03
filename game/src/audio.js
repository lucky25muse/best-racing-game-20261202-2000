// Sound, synthesized live with WebAudio — no assets. An engine note
// that tracks the player's revs, a skid hiss while drifting, kerb
// scrapes, countdown beeps and a little finish fanfare. Everything
// is created on the first user gesture, as browsers require.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineGain = null;
  let skidGain = null;
  let skidFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 900;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();

    const noiseLen = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    skidFilter = ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1400;
    skidFilter.Q.value = 1.4;
    skidGain = ctx.createGain();
    skidGain.gain.value = 0;
    noise.connect(skidFilter).connect(skidGain).connect(master);
    noise.start();
    return true;
  }

  function beep(freq, dur, type = 'square', vol = 0.16, when = 0) {
    if (!ensure()) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    get muted() { return muted; },
    /** Engine pitch from speed; skid hiss from lateral slide. */
    drive(speedFrac, drifting, throttle) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const revs = 55 + speedFrac * 165 + (throttle > 0 ? 18 : 0);
      engineOsc.frequency.setTargetAtTime(revs, t, 0.05);
      engineGain.gain.setTargetAtTime(0.05 + speedFrac * 0.05, t, 0.08);
      // Drift screech: louder and higher the faster the slide.
      skidGain.gain.setTargetAtTime(drifting ? 0.16 : 0, t, 0.05);
      if (skidFilter) skidFilter.frequency.setTargetAtTime(1050 + speedFrac * 850, t, 0.06);
    },
    engineOff() {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineGain.gain.setTargetAtTime(0, t, 0.1);
      skidGain.gain.setTargetAtTime(0, t, 0.05);
    },
    countdownBeep(final) { beep(final ? 880 : 440, final ? 0.45 : 0.16); },
    lap() { beep(660, 0.12); beep(990, 0.18, 'square', 0.14, 0.1); },
    scrape() { beep(180, 0.09, 'sawtooth', 0.1); },
    finish() {
      [523, 659, 784, 1047].forEach((f, i) => beep(f, 0.22, 'triangle', 0.18, i * 0.13));
    },
  };
}
