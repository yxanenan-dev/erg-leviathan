import { LeviathanState } from '../../core/GameState.js';

/**
 * Generates seamless looped procedural noise buffers (Brown, Pink, White)
 * for 100% physical foley synthesis with zero external audio files.
 * @param {AudioContext} ctx
 */
function createNoiseBuffers(ctx) {
  const sr = ctx.sampleRate;

  // 4-second seamless looped Brown Noise (deep wind & seismic earth rumble)
  const brownLen = sr * 4;
  const brownBuf = ctx.createBuffer(1, brownLen, sr);
  const brown = brownBuf.getChannelData(0);
  let lastBrown = 0;
  for (let i = 0; i < brownLen; i++) {
    const white = Math.random() * 2 - 1;
    lastBrown = (lastBrown + 0.028 * white) / 1.028;
    brown[i] = lastBrown * 3.1;
  }
  // Crossfade loop seam (last 2048 samples into first 2048) to prevent clicks
  const fade = Math.min(2048, brownLen >> 3);
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    brown[i] = brown[i] * t + brown[brownLen - fade + i] * (1 - t);
  }

  // 4-second seamless looped Pink Noise (Paul Kellet 7-pole filter: gritty desert sand shear & avalanches)
  const pinkLen = sr * 4;
  const pinkBuf = ctx.createBuffer(1, pinkLen, sr);
  const pink = pinkBuf.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < pinkLen; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    pink[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
    b6 = w * 0.115926;
  }
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    pink[i] = pink[i] * t + pink[pinkLen - fade + i] * (1 - t);
  }

  // 1.5-second White Noise (crisp metallic transients, impact clicks, chitin scraping)
  const whiteLen = Math.floor(sr * 1.5);
  const whiteBuf = ctx.createBuffer(1, whiteLen, sr);
  const white = whiteBuf.getChannelData(0);
  for (let i = 0; i < whiteLen; i++) {
    white[i] = Math.random() * 2 - 1;
  }

  return { brownBuf, pinkBuf, whiteBuf };
}

/**
 * Generates a warm soft-clip saturation curve for tectonic seismic rumble
 * (never harsh digital clipping or buzzy sawtooth tones).
 */
function createSoftClipCurve(samples = 512) {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * 2.4);
  }
  return curve;
}

/**
 * 100% Physical-Foley Procedural Web Audio Soundscape for The Erg.
 * Strictly ZERO retro/arcade synth beeps, sci-fi lasers, bare sawtooth buzz, or cartoon boings.
 *
 * Continuous Dynamic Beds:
 * - Desert Wind (Brown noise -> modulated bandpass + lowpass, muffles when diving under sand)
 * - Sand-Parting Shear (Pink noise -> speed & turn-carving modulated sweeping bandpass)
 * - Tectonic Seismic Tremor (Ultra-lowpass brown noise + soft-clipped WaveShaper + deep sub-harmonic)
 * - Dorsal Scale Pry Grate (Twin resonant chitin/stone bandpass filters driven by active ScaleHook pry)
 *
 * Physical Foley One-Shots:
 * - PulseStake seismic thud (filtered noise impact click + damped 54->31 Hz lowpass sub-body + sand tail)
 * - ScaleHook launch (pneumatic snap + braided hemp whip) & latch (forged steel clank <75ms + chitin thud)
 * - Breach eruption & re-entry slam (wide-band sand avalanche roar + chest-thump sub-bass)
 * - Dismount unlatch & gritty sand landing slide-thud
 */
export class DesertAudio {
  constructor() {
    this._ctx = null;
    this._masterGain = null;
    this._submergeLP = null;
    this._buffers = null;

    // Continuous bed nodes
    this._windBP = null;
    this._windLP = null;
    this._windGain = null;

    this._shearBP = null;
    this._shearLP = null;
    this._shearGain = null;

    this._tremorLP = null;
    this._tremorGain = null;
    this._subOsc = null;
    this._subGain = null;

    this._pryBP1 = null;
    this._pryBP2 = null;
    this._pryGain = null;

    this._events = null;
    this._state = null;
    this._unsubs = [];
    this._unlocked = false;
    this._muted = false;
    this._windLfoPhase = 0;

    this._onGesture = this._onGesture.bind(this);
  }

  /**
   * Standard module lifecycle: init(scene, context).
   * @param {any} _scene
   * @param {{ events: any, state: any }} context
   */
  init(_scene, context) {
    this._events = context.events;
    this._state = context.state;

    window.addEventListener('pointerdown', this._onGesture, { passive: true });
    window.addEventListener('keydown', this._onGesture, { passive: true });

    this._unsubs.push(
      this._events.on('pulseStake:thump', (p) => this._playThump(p?.intensity ?? 0.38)),
      this._events.on('leviathan:breach', (p) => this._playBreachRoar(p?.intensity ?? 1.0)),
      this._events.on('leviathan:porpoiseBreach', (p) =>
        this._playBreachRoar((p?.intensity ?? 0.85) * 0.92)
      ),
      this._events.on('leviathan:breachSlam', (p) => this._playBreachSlam(p?.intensity ?? 0.9)),
      this._events.on('leviathan:diveStart', () => this._playDiveSubmerge()),
      this._events.on('leviathan:diveCrater', () => this._playDiveSubmerge(1.15)),
      this._events.on('leviathan:mesaScrape', (p) => this._playMesaScrape(p?.intensity ?? 0.65)),
      this._events.on('leviathan:mountStart', () => this._playHookLaunch()),
      this._events.on('leviathan:mounted', () => this._playHookLatch()),
      this._events.on('leviathan:dismount', () => this._playDismount()),
      this._events.on('nomad:landed', (p) => this._playSandLand(p?.impactSpeed ?? 8.0)),
      this._events.on('nomad:driftScuff', (p) => this._playDriftScuff(p?.intensity ?? 0.65)),
      this._events.on('nomad:stagger', (p) => this._playStagger(p?.intensity ?? 0.8)),
      this._events.on('nomad:footstep', (p) =>
        this._playSandFootstep(p?.intensity ?? 0.55, Boolean(p?.sprint))
      ),
      this._events.on('nomad:jump', () => this._playSandJump()),
      this._events.on('nomad:hooksToggle', (p) => this._playHooksToggle(Boolean(p?.drawn))),
      this._events.on('nomad:stakePlant', () => this._playStakeDrive(true)),
      this._events.on('nomad:stakeRetrieve', () => this._playStakeDrive(false)),
      this._events.on('audio:muteChanged', ({ muted }) => this.setMuted(muted))
    );
  }

  _onGesture() {
    if (this._unlocked) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this._ctx = ctx;

      // Gentle master dynamics compressor prevents clipping during intense breaches
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.008;
      comp.release.value = 0.18;
      comp.connect(ctx.destination);

      this._submergeLP = ctx.createBiquadFilter();
      this._submergeLP.type = 'lowpass';
      this._submergeLP.frequency.value = 18000;
      this._submergeLP.Q.value = 0.7;
      this._submergeLP.connect(comp);

      this._masterGain = ctx.createGain();
      this._masterGain.gain.value = this._muted ? 0 : 0.62;
      this._masterGain.connect(this._submergeLP);

      this._buffers = createNoiseBuffers(ctx);
      const { brownBuf, pinkBuf } = this._buffers;

      // 1. CONTINUOUS BED A: Eerie Dry Desert Wind (Brown noise -> bandpass + lowpass)
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = brownBuf;
      windSrc.loop = true;

      this._windBP = ctx.createBiquadFilter();
      this._windBP.type = 'bandpass';
      this._windBP.frequency.value = 260;
      this._windBP.Q.value = 1.35;

      this._windLP = ctx.createBiquadFilter();
      this._windLP.type = 'lowpass';
      this._windLP.frequency.value = 950;

      this._windGain = ctx.createGain();
      this._windGain.gain.value = 0.09;

      windSrc.connect(this._windBP);
      this._windBP.connect(this._windLP);
      this._windLP.connect(this._windGain);
      this._windGain.connect(this._masterGain);
      windSrc.start();

      // 2. CONTINUOUS BED B: Gritty Sand-Parting Shear (Pink noise -> sweeping bandpass + lowpass)
      const shearSrc = ctx.createBufferSource();
      shearSrc.buffer = pinkBuf;
      shearSrc.loop = true;

      this._shearBP = ctx.createBiquadFilter();
      this._shearBP.type = 'bandpass';
      this._shearBP.frequency.value = 620;
      this._shearBP.Q.value = 0.75;

      this._shearLP = ctx.createBiquadFilter();
      this._shearLP.type = 'lowpass';
      this._shearLP.frequency.value = 2400;

      this._shearGain = ctx.createGain();
      this._shearGain.gain.value = 0.001;

      shearSrc.connect(this._shearBP);
      this._shearBP.connect(this._shearLP);
      this._shearLP.connect(this._shearGain);
      this._shearGain.connect(this._masterGain);
      shearSrc.start();

      // 3. CONTINUOUS BED C: Tectonic Seismic Tremor (Ultra-lowpass brown noise -> soft-clip WaveShaper)
      const tremorSrc = ctx.createBufferSource();
      tremorSrc.buffer = brownBuf;
      tremorSrc.loop = true;

      this._tremorLP = ctx.createBiquadFilter();
      this._tremorLP.type = 'lowpass';
      this._tremorLP.frequency.value = 68;
      this._tremorLP.Q.value = 1.6;

      const shaper = ctx.createWaveShaper();
      shaper.curve = createSoftClipCurve();
      shaper.oversample = '2x';

      const tremorPostLP = ctx.createBiquadFilter();
      tremorPostLP.type = 'lowpass';
      tremorPostLP.frequency.value = 88;

      this._tremorGain = ctx.createGain();
      this._tremorGain.gain.value = 0.0005;

      tremorSrc.connect(this._tremorLP);
      this._tremorLP.connect(shaper);
      shaper.connect(tremorPostLP);
      tremorPostLP.connect(this._tremorGain);
      this._tremorGain.connect(this._masterGain);
      tremorSrc.start();

      // Sub-harmonic deep tectonic weight (heavily lowpassed 36 Hz pure sine blended quietly under noise)
      this._subOsc = ctx.createOscillator();
      this._subOsc.type = 'sine';
      this._subOsc.frequency.value = 36;
      const subLP = ctx.createBiquadFilter();
      subLP.type = 'lowpass';
      subLP.frequency.value = 62;
      this._subGain = ctx.createGain();
      this._subGain.gain.value = 0.0005;
      this._subOsc.connect(subLP);
      subLP.connect(this._subGain);
      this._subGain.connect(this._masterGain);
      this._subOsc.start();

      // 4. CONTINUOUS BED D: Dorsal Plate Chitin-on-Stone Grating Pry Sound (modulated by A/D pry)
      const prySrc = ctx.createBufferSource();
      prySrc.buffer = pinkBuf;
      prySrc.loop = true;

      this._pryBP1 = ctx.createBiquadFilter();
      this._pryBP1.type = 'bandpass';
      this._pryBP1.frequency.value = 285;
      this._pryBP1.Q.value = 4.2;

      this._pryBP2 = ctx.createBiquadFilter();
      this._pryBP2.type = 'bandpass';
      this._pryBP2.frequency.value = 720;
      this._pryBP2.Q.value = 3.6;

      this._pryGain = ctx.createGain();
      this._pryGain.gain.value = 0.0005;

      prySrc.connect(this._pryBP1);
      prySrc.connect(this._pryBP2);
      this._pryBP1.connect(this._pryGain);
      this._pryBP2.connect(this._pryGain);
      this._pryGain.connect(this._masterGain);
      prySrc.start();

      this._unlocked = true;
      window.removeEventListener('pointerdown', this._onGesture);
      window.removeEventListener('keydown', this._onGesture);
    } catch {
      // Audio unavailable in headless or restricted context
    }
  }

  /** @param {boolean} muted */
  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this._masterGain && this._ctx) {
      this._masterGain.gain.setTargetAtTime(
        this._muted ? 0 : 0.62,
        this._ctx.currentTime,
        0.04
      );
    }
  }

  _ready() {
    if (!this._ctx || !this._masterGain || !this._buffers || this._muted) return false;
    if (this._ctx.state === 'suspended') this._ctx.resume().catch(() => {});
    return true;
  }

  /**
   * PulseStake seismic thump: tight mechanical noise click + damped 54->31 Hz
   * lowpassed sub-bass thud (zero tonal beep!) + distant desert sand-reverb tail.
   * @param {number} intensity
   */
  _playThump(intensity) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const level = Math.max(0.45, Math.min(1.0, intensity));

    // Layer 1: Tight bronze-on-iron impact transient click (short filtered noise burst, <35ms)
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = this._buffers.whiteBuf;
    const clickBP = ctx.createBiquadFilter();
    clickBP.type = 'bandpass';
    clickBP.frequency.value = 880 + Math.random() * 140;
    clickBP.Q.value = 2.6;
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.linearRampToValueAtTime(0.28 * level, now + 0.004);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    clickSrc.connect(clickBP);
    clickBP.connect(clickGain);
    clickGain.connect(this._masterGain);
    clickSrc.start(now, Math.random() * 0.8, 0.045);

    // Layer 2: Warm damped sub-bass seismic body (54 Hz -> 31 Hz through 90 Hz lowpass)
    const bodyOsc = ctx.createOscillator();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(55, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(31, now + 0.22);

    const bodyLP = ctx.createBiquadFilter();
    bodyLP.type = 'lowpass';
    bodyLP.frequency.value = 92;

    const bodyGain = ctx.createGain();
    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(0.72 * level, now + 0.012);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    bodyOsc.connect(bodyLP);
    bodyLP.connect(bodyGain);
    bodyGain.connect(this._masterGain);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.36);

    // Layer 3: Subtle distant desert sand-reverb tail (filtered brown noise bloom)
    const tailSrc = ctx.createBufferSource();
    tailSrc.buffer = this._buffers.brownBuf;
    const tailLP = ctx.createBiquadFilter();
    tailLP.type = 'lowpass';
    tailLP.frequency.setValueAtTime(220, now);
    tailLP.frequency.exponentialRampToValueAtTime(85, now + 0.55);
    const tailGain = ctx.createGain();
    tailGain.gain.setValueAtTime(0.001, now);
    tailGain.gain.linearRampToValueAtTime(0.26 * level, now + 0.025);
    tailGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    tailSrc.connect(tailLP);
    tailLP.connect(tailGain);
    tailGain.connect(this._masterGain);
    tailSrc.start(now, Math.random() * 2.0, 0.62);
  }

  /**
   * ScaleHooks firing: pneumatic toggle snap + braided hemp cable whip (NO laser pew!).
   */
  _playHookLaunch() {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;

    // Crisp mechanical release click (<32ms)
    const snapSrc = ctx.createBufferSource();
    snapSrc.buffer = this._buffers.whiteBuf;
    const snapBP = ctx.createBiquadFilter();
    snapBP.type = 'bandpass';
    snapBP.frequency.value = 2650;
    snapBP.Q.value = 5.5;
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.001, now);
    snapGain.gain.linearRampToValueAtTime(0.32, now + 0.003);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    snapSrc.connect(snapBP);
    snapBP.connect(snapGain);
    snapGain.connect(this._masterGain);
    snapSrc.start(now, Math.random() * 0.8, 0.04);

    // Braided cable air-whip whoosh (high-passed noise burst, 110ms)
    const whipSrc = ctx.createBufferSource();
    whipSrc.buffer = this._buffers.pinkBuf;
    const whipHP = ctx.createBiquadFilter();
    whipHP.type = 'highpass';
    whipHP.frequency.setValueAtTime(1100, now);
    whipHP.frequency.exponentialRampToValueAtTime(2400, now + 0.09);
    const whipGain = ctx.createGain();
    whipGain.gain.setValueAtTime(0.001, now);
    whipGain.gain.linearRampToValueAtTime(0.28, now + 0.018);
    whipGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    whipSrc.connect(whipHP);
    whipHP.connect(whipGain);
    whipGain.connect(this._masterGain);
    whipSrc.start(now, Math.random() * 2.0, 0.15);
  }

  /**
   * ScaleHooks latching into dorsal carapace: crisp forged steel clank (<75ms)
   * + tight cable tension snap + dull chitin thud.
   */
  _playHookLatch() {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;

    // Two narrow inharmonic bandpass noise pings for authentic forged steel clank (<72ms)
    const clangFreqs = [1720, 2940];
    for (let i = 0; i < clangFreqs.length; i++) {
      const src = ctx.createBufferSource();
      src.buffer = this._buffers.whiteBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = clangFreqs[i] + (Math.random() - 0.5) * 90;
      bp.Q.value = 14.0;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.36 - i * 0.1, now + 0.003);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
      src.connect(bp);
      bp.connect(g);
      g.connect(this._masterGain);
      src.start(now, Math.random() * 0.9, 0.075);
    }

    // Tight cable tension creak + dull heavy chitin impact thud
    const thudSrc = ctx.createBufferSource();
    thudSrc.buffer = this._buffers.brownBuf;
    const thudLP = ctx.createBiquadFilter();
    thudLP.type = 'lowpass';
    thudLP.frequency.value = 190;
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.42, now + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    thudSrc.connect(thudLP);
    thudLP.connect(thudGain);
    thudGain.connect(this._masterGain);
    thudSrc.start(now, Math.random() * 2.0, 0.15);
  }

  /**
   * Breach Eruption: explosive wide-band sand avalanche roar + deep chest-thump sub-bass.
   * @param {number} intensity
   */
  _playBreachRoar(intensity = 1.0) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.5, Math.min(1.2, intensity));

    // Wide-band desert sand avalanche eruption (pink noise sweeping downward)
    const avalSrc = ctx.createBufferSource();
    avalSrc.buffer = this._buffers.pinkBuf;
    const avalLP = ctx.createBiquadFilter();
    avalLP.type = 'lowpass';
    avalLP.frequency.setValueAtTime(2200, now);
    avalLP.frequency.exponentialRampToValueAtTime(340, now + 1.65);

    const avalBP = ctx.createBiquadFilter();
    avalBP.type = 'peaking';
    avalBP.frequency.value = 460;
    avalBP.gain.value = 5.0;

    const avalGain = ctx.createGain();
    avalGain.gain.setValueAtTime(0.001, now);
    avalGain.gain.linearRampToValueAtTime(0.68 * lvl, now + 0.06);
    avalGain.gain.exponentialRampToValueAtTime(0.001, now + 1.85);

    avalSrc.connect(avalLP);
    avalLP.connect(avalBP);
    avalBP.connect(avalGain);
    avalGain.connect(this._masterGain);
    avalSrc.start(now, Math.random() * 1.5, 1.9);

    // Heavy tectonic chest-thump sub-bass (lowpassed 52->26 Hz + brown explosion)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(52, now);
    subOsc.frequency.exponentialRampToValueAtTime(25, now + 0.48);
    const subLP = ctx.createBiquadFilter();
    subLP.type = 'lowpass';
    subLP.frequency.value = 84;
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.75 * lvl, now + 0.025);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    subOsc.connect(subLP);
    subLP.connect(subGain);
    subGain.connect(this._masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.76);
  }

  /**
   * Porpoise Breach Re-Entry Slam: massive impact thud + cascading sand wash.
   * @param {number} intensity
   */
  _playBreachSlam(intensity = 0.9) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.5, Math.min(1.2, intensity));

    // Deep chest impact sub-thud
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(48, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.34);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 80;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.8 * lvl, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this._masterGain);
    osc.start(now);
    osc.stop(now + 0.55);

    // Outward gritty sand displacement burst
    const washSrc = ctx.createBufferSource();
    washSrc.buffer = this._buffers.pinkBuf;
    const washBP = ctx.createBiquadFilter();
    washBP.type = 'bandpass';
    washBP.frequency.setValueAtTime(980, now);
    washBP.frequency.exponentialRampToValueAtTime(320, now + 0.75);
    washBP.Q.value = 0.85;
    const washGain = ctx.createGain();
    washGain.gain.setValueAtTime(0.001, now);
    washGain.gain.linearRampToValueAtTime(0.55 * lvl, now + 0.03);
    washGain.gain.exponentialRampToValueAtTime(0.001, now + 0.82);
    washSrc.connect(washBP);
    washBP.connect(washGain);
    washGain.connect(this._masterGain);
    washSrc.start(now, Math.random() * 1.8, 0.86);
  }

  /**
   * Plunging head beneath dune: muffled engulfing sand-wash whoosh.
   * @param {number} intensity
   */
  _playDiveSubmerge(intensity = 0.85) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this._buffers.brownBuf;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(125, now + 0.55);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.45 * intensity, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    src.connect(lp);
    lp.connect(g);
    g.connect(this._masterGain);
    src.start(now, Math.random() * 2.0, 0.7);
  }

  /**
   * Mesa rock deflection scrape: dry sandstone crunch.
   * @param {number} intensity
   */
  _playMesaScrape(intensity = 0.65) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this._buffers.pinkBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 1.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.38 * intensity, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    src.connect(bp);
    bp.connect(g);
    g.connect(this._masterGain);
    src.start(now, Math.random() * 2.0, 0.38);
  }

  /**
   * Dismount: crisp metallic ScaleHook unlatch click + dry air-vault whoosh (NO cartoon boing!).
   */
  _playDismount() {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;

    // Quick metallic unlatch click (<40ms)
    const clickSrc = ctx.createBufferSource();
    clickSrc.buffer = this._buffers.whiteBuf;
    const clickBP = ctx.createBiquadFilter();
    clickBP.type = 'bandpass';
    clickBP.frequency.value = 2350;
    clickBP.Q.value = 8.0;
    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.001, now);
    clickGain.gain.linearRampToValueAtTime(0.28, now + 0.004);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.042);
    clickSrc.connect(clickBP);
    clickBP.connect(clickGain);
    clickGain.connect(this._masterGain);
    clickSrc.start(now, Math.random() * 0.8, 0.05);

    // Dry cloth/wind vault rush
    const rushSrc = ctx.createBufferSource();
    rushSrc.buffer = this._buffers.pinkBuf;
    const rushBP = ctx.createBiquadFilter();
    rushBP.type = 'bandpass';
    rushBP.frequency.setValueAtTime(760, now);
    rushBP.frequency.exponentialRampToValueAtTime(290, now + 0.28);
    rushBP.Q.value = 1.0;
    const rushGain = ctx.createGain();
    rushGain.gain.setValueAtTime(0.001, now);
    rushGain.gain.linearRampToValueAtTime(0.28, now + 0.03);
    rushGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    rushSrc.connect(rushBP);
    rushBP.connect(rushGain);
    rushGain.connect(this._masterGain);
    rushSrc.start(now, Math.random() * 2.0, 0.36);
  }

  /**
   * Nomad landing on sand (after dismount vault or jump): dry gritty sand slide-thud.
   * @param {number} impactSpeed
   */
  _playSandLand(impactSpeed = 8.0) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.35, Math.min(1.0, impactSpeed / 14.0));

    // Dull boot-in-sand low thud
    const thudSrc = ctx.createBufferSource();
    thudSrc.buffer = this._buffers.brownBuf;
    const thudLP = ctx.createBiquadFilter();
    thudLP.type = 'lowpass';
    thudLP.frequency.value = 160;
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.42 * lvl, now + 0.01);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    thudSrc.connect(thudLP);
    thudLP.connect(thudGain);
    thudGain.connect(this._masterGain);
    thudSrc.start(now, Math.random() * 2.0, 0.2);

    // Dry gritty sand slide scuff
    const slideSrc = ctx.createBufferSource();
    slideSrc.buffer = this._buffers.pinkBuf;
    const slideBP = ctx.createBiquadFilter();
    slideBP.type = 'bandpass';
    slideBP.frequency.setValueAtTime(860, now);
    slideBP.frequency.exponentialRampToValueAtTime(340, now + 0.26);
    slideBP.Q.value = 1.15;
    const slideGain = ctx.createGain();
    slideGain.gain.setValueAtTime(0.001, now);
    slideGain.gain.linearRampToValueAtTime(0.32 * lvl, now + 0.02);
    slideGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    slideSrc.connect(slideBP);
    slideBP.connect(slideGain);
    slideGain.connect(this._masterGain);
    slideSrc.start(now, Math.random() * 2.0, 0.32);
  }

  /**
   * Arhythmic Drift-Step boot scuff: delicate dry sideways sand-brush foley.
   * @param {number} intensity
   */
  _playDriftScuff(intensity = 0.65) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.25, Math.min(1.0, intensity));
    const dur = 0.15 + Math.random() * 0.06;

    const src = ctx.createBufferSource();
    src.buffer = this._buffers.pinkBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150 + Math.random() * 140, now);
    bp.frequency.exponentialRampToValueAtTime(520, now + dur);
    bp.Q.value = 1.45;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18 * lvl, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(this._masterGain);
    src.start(now, Math.random() * 2.0, dur + 0.03);
  }

  /**
   * Nomad stagger impulse from Leviathan flank contact: soft body thud + dry sand skid.
   * @param {number} intensity
   */
  _playStagger(intensity = 0.8) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.35, Math.min(1.0, intensity));

    // Soft impact body thud
    const thudSrc = ctx.createBufferSource();
    thudSrc.buffer = this._buffers.brownBuf;
    const thudLP = ctx.createBiquadFilter();
    thudLP.type = 'lowpass';
    thudLP.frequency.value = 145;
    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.38 * lvl, now + 0.012);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thudSrc.connect(thudLP);
    thudLP.connect(thudGain);
    thudGain.connect(this._masterGain);
    thudSrc.start(now, Math.random() * 2.0, 0.22);

    // Dry sand skid
    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = this._buffers.pinkBuf;
    const skidBP = ctx.createBiquadFilter();
    skidBP.type = 'bandpass';
    skidBP.frequency.setValueAtTime(920, now);
    skidBP.frequency.exponentialRampToValueAtTime(360, now + 0.26);
    skidBP.Q.value = 1.1;
    const skidGain = ctx.createGain();
    skidGain.gain.setValueAtTime(0.001, now);
    skidGain.gain.linearRampToValueAtTime(0.26 * lvl, now + 0.02);
    skidGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    skidSrc.connect(skidBP);
    skidBP.connect(skidGain);
    skidGain.connect(this._masterGain);
    skidSrc.start(now, Math.random() * 2.0, 0.32);
  }

  /**
   * Soft dry sand footstep crunch (walk vs sprint weight).
   * @param {number} intensity
   * @param {boolean} sprint
   */
  _playSandFootstep(intensity = 0.55, sprint = false) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const lvl = Math.max(0.2, Math.min(1.0, intensity)) * (sprint ? 1.15 : 0.78);
    const dur = sprint ? 0.13 : 0.11;

    // Soft low heel weight in sand
    const lowSrc = ctx.createBufferSource();
    lowSrc.buffer = this._buffers.brownBuf;
    const lowLP = ctx.createBiquadFilter();
    lowLP.type = 'lowpass';
    lowLP.frequency.value = sprint ? 190 : 145;
    const lowGain = ctx.createGain();
    lowGain.gain.setValueAtTime(0.001, now);
    lowGain.gain.linearRampToValueAtTime(0.18 * lvl, now + 0.012);
    lowGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    lowSrc.connect(lowLP);
    lowLP.connect(lowGain);
    lowGain.connect(this._masterGain);
    lowSrc.start(now, Math.random() * 2.2, dur + 0.03);

    // Dry granular sand crunch
    const gritSrc = ctx.createBufferSource();
    gritSrc.buffer = this._buffers.pinkBuf;
    const gritBP = ctx.createBiquadFilter();
    gritBP.type = 'bandpass';
    gritBP.frequency.setValueAtTime((sprint ? 1320 : 1040) + Math.random() * 220, now);
    gritBP.frequency.exponentialRampToValueAtTime(480, now + dur);
    gritBP.Q.value = 1.25;
    const gritGain = ctx.createGain();
    gritGain.gain.setValueAtTime(0.001, now);
    gritGain.gain.linearRampToValueAtTime(0.16 * lvl, now + 0.015);
    gritGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    gritSrc.connect(gritBP);
    gritBP.connect(gritGain);
    gritGain.connect(this._masterGain);
    gritSrc.start(now, Math.random() * 2.2, dur + 0.03);
  }

  /**
   * Soft dry sand launch scuff on jump takeoff.
   */
  _playSandJump() {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._buffers.pinkBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(640, now);
    bp.frequency.exponentialRampToValueAtTime(1280, now + 0.14);
    bp.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(bp);
    bp.connect(g);
    g.connect(this._masterGain);
    src.start(now, Math.random() * 2.0, 0.2);
  }

  /**
   * Subtle forged-bronze ScaleHooks draw/stow clink + rope rustle.
   * @param {boolean} drawn
   */
  _playHooksToggle(drawn) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._buffers.whiteBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(drawn ? 2150 : 1580, now);
    bp.frequency.exponentialRampToValueAtTime(drawn ? 3100 : 1120, now + 0.075);
    bp.Q.value = 5.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    src.connect(bp);
    bp.connect(g);
    g.connect(this._masterGain);
    src.start(now, Math.random() * 0.6, 0.12);
  }

  /**
   * Driving or retrieving the bronze PulseStake in dry desert sand.
   * @param {boolean} planting
   */
  _playStakeDrive(planting) {
    if (!this._ready()) return;
    const ctx = this._ctx;
    const now = ctx.currentTime;

    // Bronze shaft metallic scrape
    const metalSrc = ctx.createBufferSource();
    metalSrc.buffer = this._buffers.whiteBuf;
    const metalBP = ctx.createBiquadFilter();
    metalBP.type = 'bandpass';
    metalBP.frequency.setValueAtTime(planting ? 1420 : 1780, now);
    metalBP.frequency.exponentialRampToValueAtTime(planting ? 720 : 2250, now + 0.12);
    metalBP.Q.value = 4.2;
    const metalGain = ctx.createGain();
    metalGain.gain.setValueAtTime(0.001, now);
    metalGain.gain.linearRampToValueAtTime(0.15, now + 0.01);
    metalGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    metalSrc.connect(metalBP);
    metalBP.connect(metalGain);
    metalGain.connect(this._masterGain);
    metalSrc.start(now, Math.random() * 0.6, 0.16);

    // Compacted sand penetration thud
    const sandSrc = ctx.createBufferSource();
    sandSrc.buffer = this._buffers.brownBuf;
    const sandLP = ctx.createBiquadFilter();
    sandLP.type = 'lowpass';
    sandLP.frequency.value = planting ? 220 : 320;
    const sandGain = ctx.createGain();
    sandGain.gain.setValueAtTime(0.001, now);
    sandGain.gain.linearRampToValueAtTime(planting ? 0.34 : 0.22, now + 0.014);
    sandGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    sandSrc.connect(sandLP);
    sandLP.connect(sandGain);
    sandGain.connect(this._masterGain);
    sandSrc.start(now, Math.random() * 2.0, 0.24);
  }

  /**
   * Modulates continuous wind, sand-parting shear, tectonic seismic tremor, and
   * dorsal plate pry grating based on live GameState (zero allocations).
   * @param {number} dt
   */
  update(dt) {
    if (!this._ctx || !this._unlocked || !this._state) return;
    const now = this._ctx.currentTime;
    const isPaused = this._state.appMode === 'paused';

    if (isPaused) {
      this._windGain.gain.setTargetAtTime(0.0005, now, 0.08);
      this._shearGain.gain.setTargetAtTime(0.0005, now, 0.08);
      this._tremorGain.gain.setTargetAtTime(0.0005, now, 0.08);
      this._subGain.gain.setTargetAtTime(0.0005, now, 0.08);
      this._pryGain.gain.setTargetAtTime(0.0005, now, 0.08);
      return;
    }

    this._windLfoPhase += dt * 0.42;
    const breezeSwell = Math.sin(this._windLfoPhase) * 0.5 + 0.5;

    const st = this._state.leviathanState;
    const speed = this._state.getDisplaySpeed();
    const speedNorm = Math.min(1.45, speed / 35.0);
    const turnMag = Math.abs(this._state.leviathanTurnInput);
    const diveDepth = st === LeviathanState.RIDING ? this._state.leviathanDiveDepth : 0;
    const submersion = Math.max(
      0,
      Math.min(1, st === LeviathanState.RIDING ? Math.max(this._state.sandSubmersion, diveDepth * 0.85) : 0)
    );
    const airborne = st === LeviathanState.RIDING ? this._state.leviathanAirborneFactor : 0;

    // Master under-sand acoustic muffle: transparent open air -> smooth 800 Hz -> 240 Hz low-pass when deeply submerged!
    if (this._submergeLP) {
      let masterCutoff = 18000;
      if (submersion > 0.04) {
        // Blend smoothly from open desert air into 800 Hz -> 240 Hz muffled sand cocoon
        const subT = Math.min(1, (submersion - 0.04) / 0.96);
        const deepCutoff = 800 - subT * 560; // 800 Hz -> 240 Hz
        const entryBlend = Math.min(1, subT * 2.4);
        masterCutoff = 18000 * Math.pow(deepCutoff / 18000, entryBlend);
      }
      this._submergeLP.frequency.setTargetAtTime(Math.max(220, masterCutoff), now, 0.09);
    }

    // 1. Desert Wind bed: eerie dry breeze when still -> rushing wind at 35-51 m/s;
    //    heroic wind-roar swell during Apex Stance; subtle cloth flutter on foot sprint/slide; muffles while diving!
    const apexFactor =
      st === LeviathanState.RIDING ? Math.max(0, Math.min(1, this._state.apexStanceFactor || 0)) : 0;
    const onFootRush =
      st !== LeviathanState.RIDING
        ? Math.min(1.0, (this._state.nomadSpeed || 0) / 11.0) * 0.45 +
          (this._state.nomadSlideIntensity || 0) * 0.35
        : 0;
    const muffleFactor = 1.0 - Math.max(diveDepth, submersion) * 0.68;
    const windGain =
      (0.065 + breezeSwell * 0.032 + speedNorm * 0.19 + apexFactor * 0.145 + onFootRush * 0.08) *
      (0.72 + muffleFactor * 0.28);
    const windFreq =
      (210 + breezeSwell * 95 + speedNorm * 340 + apexFactor * 240 + onFootRush * 150) *
      muffleFactor;
    const windLPFreq =
      820 +
      speedNorm * 950 +
      apexFactor * 720 +
      onFootRush * 420 -
      Math.max(diveDepth, submersion) * 780;

    this._windGain.gain.setTargetAtTime(windGain, now, 0.12);
    this._windBP.frequency.setTargetAtTime(Math.max(95, windFreq), now, 0.12);
    this._windLP.frequency.setTargetAtTime(Math.max(220, windLPFreq), now, 0.1);

    // 2. Sand-Parting Shear bed: massive rushing gritty sand roar while riding,
    //    or crisp sunlit granular dune-slide hiss when Nomad slides down steep dunes!
    let shearGain = 0.0005;
    let shearFreq = 620;
    let shearLP = 2200;
    if (st === LeviathanState.RIDING || st === LeviathanState.MOUNTING) {
      const groundContact = Math.max(0.18, 1.0 - airborne * 0.72);
      shearGain = (0.08 + speedNorm * 0.24 + turnMag * 0.13) * groundContact;
      shearFreq = (540 + speedNorm * 820 + turnMag * 320) * (1.0 - diveDepth * 0.55);
      shearLP = 2600 + speedNorm * 1100 - diveDepth * 1900;
    } else if (st === LeviathanState.CRUISING || st === LeviathanState.BREACHING) {
      const prox = 1 - Math.min(1, this._state.distanceToLeviathan / 110);
      shearGain = 0.005 + prox * 0.14;
      shearFreq = 580 + prox * 380;
    } else if (this._state.nomadSliding && (this._state.nomadSlideIntensity || 0) > 0.03) {
      const slideI = Math.min(1.0, this._state.nomadSlideIntensity || 0);
      shearGain = 0.035 + slideI * 0.22;
      shearFreq = 780 + slideI * 680;
      shearLP = 2400 + slideI * 1300;
    }
    this._shearGain.gain.setTargetAtTime(shearGain, now, 0.1);
    this._shearBP.frequency.setTargetAtTime(Math.max(180, shearFreq), now, 0.1);
    this._shearLP.frequency.setTargetAtTime(Math.max(320, shearLP), now, 0.1);

    // 3. Tectonic Seismic Tremor bed: earthquake-like deep earth shift (never a musical synth note)
    let tremorTarget = 0.0005;
    let subTarget = 0.0005;
    let subFreq = 35;
    if (st === LeviathanState.APPROACHING) {
      const prox = 1 - Math.min(1, this._state.approachDistance / 250);
      tremorTarget = 0.06 + prox * prox * 0.52;
      subTarget = 0.02 + prox * prox * 0.26;
      subFreq = 30 + prox * 12;
    } else if (st === LeviathanState.BREACHING) {
      tremorTarget = 0.5;
      subTarget = 0.26;
      subFreq = 38;
    } else if (st === LeviathanState.CRUISING) {
      const prox = 1 - Math.min(1, this._state.distanceToLeviathan / 130);
      tremorTarget = 0.03 + prox * 0.34;
      subTarget = 0.01 + prox * 0.16;
    } else if (st === LeviathanState.MOUNTING || st === LeviathanState.RIDING) {
      const diveWeight = 1.0 + diveDepth * 0.65 - airborne * 0.45;
      tremorTarget = (0.22 + speedNorm * 0.24) * Math.max(0.35, diveWeight);
      subTarget = (0.1 + speedNorm * 0.12) * Math.max(0.35, diveWeight);
      subFreq = 34 + speedNorm * 9 - diveDepth * 6;
    } else if (st === LeviathanState.DISMOUNTING) {
      tremorTarget = 0.28;
      subTarget = 0.14;
      subFreq = 30;
    }
    this._tremorGain.gain.setTargetAtTime(tremorTarget, now, 0.14);
    this._subGain.gain.setTargetAtTime(subTarget, now, 0.14);
    this._subOsc.frequency.setTargetAtTime(subFreq, now, 0.18);

    // 4. Dorsal Scale Pry Chitin/Stone Grating (active when player pulls A or D while riding)
    const pryMag =
      st === LeviathanState.RIDING
        ? Math.max(this._state.leviathanPryLeft, this._state.leviathanPryRight)
        : 0;
    const pryGainTarget = pryMag > 0.06 ? 0.02 + pryMag * 0.17 : 0.0005;
    this._pryGain.gain.setTargetAtTime(pryGainTarget, now, 0.08);
    this._pryBP1.frequency.setTargetAtTime(240 + pryMag * 125, now, 0.09);
    this._pryBP2.frequency.setTargetAtTime(640 + pryMag * 280, now, 0.09);
  }

  dispose() {
    window.removeEventListener('pointerdown', this._onGesture);
    window.removeEventListener('keydown', this._onGesture);
    for (const unsub of this._unsubs) unsub();
    this._unsubs.length = 0;
    if (this._ctx) {
      this._ctx.close().catch(() => {});
      this._ctx = null;
    }
  }
}
