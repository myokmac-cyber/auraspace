import type { DemoTrackId, DspSettings, MeterSnapshot } from '../types/audio';
import { EQ_FREQUENCIES } from '../types/audio';
import { buildSoftClipCurve, getTodorokiParams } from '../utils/todoroki';
import { computeAutoHeadroomDb } from '../utils/headroom';
import { computeTimeAlignment } from '../utils/timeAlignment';

/**
 * Full-featured client-side Web Audio DSP engine.
 * Processes built-in synthesized demo loops, uploaded audio files, or live microphone input
 * through a real 10-band EQ, Bass Boost, Dialogue Enhancer, Surround Virtualizer (M/S + room IR),
 * HRTF 3D Spatial Panner, Volume Leveler compressor, and safety output limiter.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private inputBus: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private preampNode: GainNode | null = null;
  private autoHeadroomGain: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private bassBoostNode: BiquadFilterNode | null = null;
  private bassSubNode: BiquadFilterNode | null = null;
  private dialogueMidNode: BiquadFilterNode | null = null;
  private dialoguePresNode: BiquadFilterNode | null = null;

  // Super "Todoroki" Sound DSP stage (5-band contour + parallel sub warmth + headroom trim)
  private todorokiSubNode: BiquadFilterNode | null = null;
  private todorokiPunchNode: BiquadFilterNode | null = null;
  private todorokiMudCutNode: BiquadFilterNode | null = null;
  private todorokiPresNode: BiquadFilterNode | null = null;
  private todorokiAirNode: BiquadFilterNode | null = null;
  private todorokiShaper: WaveShaperNode | null = null;
  private todorokiWarmthGain: GainNode | null = null;
  private todorokiTrimGain: GainNode | null = null;
  private todorokiCurves: Record<'off' | 'low' | 'high', Float32Array<ArrayBuffer>> | null = null;
  private activeTodorokiMode: 'off' | 'low' | 'high' = 'off';

  // Surround virtualizer M/S matrix + procedural reverb send
  private msSplitter: ChannelSplitterNode | null = null;
  private msMerger: ChannelMergerNode | null = null;
  private sideGainNode: GainNode | null = null;
  private midGainNode: GainNode | null = null;
  private virtualDelayL: DelayNode | null = null;
  private virtualDelayR: DelayNode | null = null;
  private virtualWetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;

  // 3D HRTF Spatial Panner
  private panner: PannerNode | null = null;

  // Stereo Time Alignment delay stage (sample-accurate L/R distance compensation)
  private taSplitter: ChannelSplitterNode | null = null;
  private taDelayL: DelayNode | null = null;
  private taDelayR: DelayNode | null = null;
  private taMerger: ChannelMergerNode | null = null;

  // Volume leveler + safety limiter
  private leveler: DynamicsCompressorNode | null = null;
  private levelerMakeup: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  // Metering & spectrum analysers
  private analyser: AnalyserNode | null = null;
  private preAnalyser: AnalyserNode | null = null;
  private timeData: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(2048 * 4));
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(1024));
  private preFreqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(1024));

  // Sources
  private audioEl: HTMLAudioElement | null = null;
  private mediaElSource: MediaElementAudioSourceNode | null = null;
  private fileUrl: string | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private activeSourceType: 'demo' | 'file' | 'mic' = 'demo';

  // Procedural Demo Synth
  private demoTimer: number | null = null;
  private demoBus: GainNode | null = null;
  private demoStep = 0;
  private demoRunning = false;
  private demoTrackId: DemoTrackId = 'cinema';
  private noiseBuffer: AudioBuffer | null = null;

  private currentSettings: DspSettings | null = null;
  private volume = 0.82;
  private initialized = false;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      // 'playback' gives a larger glitch-free audio buffer on mobile Chrome & Bluetooth devices
      this.ctx = new AudioCtx({ latencyHint: 'playback' });
      this.buildGraph(this.ctx);
      this.initialized = true;
      if (this.currentSettings) {
        this.applySettings(this.currentSettings);
      }
      this.setMasterVolume(this.volume);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createImpulseResponse(ctx: AudioContext, duration = 2.2, decay = 2.8): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Soft early-reflection envelope + smooth darkened hall tail
        const preDelay = i < sampleRate * 0.012 ? i / (sampleRate * 0.012) : 1;
        const env = preDelay * Math.pow(1 - t, decay);
        const white = (Math.random() * 2 - 1) * env;
        lp = lp * 0.72 + white * 0.28;
        channel[i] = lp * (ch === 0 ? 1 : 0.97);
      }
    }
    return impulse;
  }

  private buildGraph(ctx: AudioContext): void {
    this.noiseBuffer = this.createNoiseBuffer(ctx);

    this.inputBus = ctx.createGain();
    this.inputBus.gain.value = 1;

    this.demoBus = ctx.createGain();
    this.demoBus.gain.value = 0.78;
    this.demoBus.connect(this.inputBus);

    // Dry / Pre analyser for visual A/B comparison
    this.preAnalyser = ctx.createAnalyser();
    this.preAnalyser.fftSize = 2048;
    this.preAnalyser.smoothingTimeConstant = 0.82;
    this.inputBus.connect(this.preAnalyser);

    // Dry bypass path
    this.dryGain = ctx.createGain();
    this.dryGain.gain.value = 0;
    this.inputBus.connect(this.dryGain);

    // Wet processed path
    this.wetGain = ctx.createGain();
    this.wetGain.gain.value = 1;

    this.preampNode = ctx.createGain();
    this.preampNode.gain.value = 1;
    this.inputBus.connect(this.preampNode);

    // Automatic headroom stage prevents clipping the EQ, WaveShaper, and limiter under heavy boosts
    this.autoHeadroomGain = ctx.createGain();
    this.autoHeadroomGain.gain.value = 1;
    this.preampNode.connect(this.autoHeadroomGain);

    // 10-band graphic EQ chain
    // Shelf corner frequencies sit at the -6 dB midpoint, so offsetting 32 Hz -> 48 Hz
    // and 16 kHz -> 10.6 kHz avoids deep transition dips between 32–64 Hz and 8–16 kHz
    // at both 44.1 kHz and 48 kHz sample rates.
    this.eqFilters = EQ_FREQUENCIES.map((freq, idx) => {
      const filter = ctx.createBiquadFilter();
      if (idx === 0) {
        filter.type = 'lowshelf';
        filter.frequency.value = 48;
      } else if (idx === EQ_FREQUENCIES.length - 1) {
        filter.type = 'highshelf';
        filter.frequency.value = 10600;
      } else {
        filter.type = 'peaking';
        filter.Q.value = 1.41;
        filter.frequency.value = freq;
      }
      filter.gain.value = 0;
      return filter;
    });

    let chainNode: AudioNode = this.autoHeadroomGain;
    for (const f of this.eqFilters) {
      chainNode.connect(f);
      chainNode = f;
    }

    // Bass Boost (dual low-shelf + sub punch resonance)
    this.bassBoostNode = ctx.createBiquadFilter();
    this.bassBoostNode.type = 'lowshelf';
    this.bassBoostNode.frequency.value = 88;
    this.bassBoostNode.gain.value = 0;
    chainNode.connect(this.bassBoostNode);
    chainNode = this.bassBoostNode;

    this.bassSubNode = ctx.createBiquadFilter();
    this.bassSubNode.type = 'peaking';
    this.bassSubNode.frequency.value = 58;
    this.bassSubNode.Q.value = 1.1;
    this.bassSubNode.gain.value = 0;
    chainNode.connect(this.bassSubNode);
    chainNode = this.bassSubNode;

    // Dialogue Enhancer (vocal formants + presence intelligibility)
    this.dialogueMidNode = ctx.createBiquadFilter();
    this.dialogueMidNode.type = 'peaking';
    this.dialogueMidNode.frequency.value = 1450;
    this.dialogueMidNode.Q.value = 1.0;
    this.dialogueMidNode.gain.value = 0;
    chainNode.connect(this.dialogueMidNode);
    chainNode = this.dialogueMidNode;

    this.dialoguePresNode = ctx.createBiquadFilter();
    this.dialoguePresNode.type = 'peaking';
    this.dialoguePresNode.frequency.value = 3100;
    this.dialoguePresNode.Q.value = 1.2;
    this.dialoguePresNode.gain.value = 0;
    chainNode.connect(this.dialoguePresNode);
    chainNode = this.dialoguePresNode;

    // Super "Todoroki" Sound DSP stage (deep sub roar + kick punch + mud cut + vocal clarity + air)
    this.todorokiSubNode = ctx.createBiquadFilter();
    this.todorokiSubNode.type = 'lowshelf';
    this.todorokiSubNode.frequency.value = 55;
    this.todorokiSubNode.gain.value = 0;
    chainNode.connect(this.todorokiSubNode);
    chainNode = this.todorokiSubNode;

    this.todorokiPunchNode = ctx.createBiquadFilter();
    this.todorokiPunchNode.type = 'peaking';
    this.todorokiPunchNode.frequency.value = 110;
    this.todorokiPunchNode.Q.value = 1.1;
    this.todorokiPunchNode.gain.value = 0;
    chainNode.connect(this.todorokiPunchNode);
    chainNode = this.todorokiPunchNode;

    this.todorokiMudCutNode = ctx.createBiquadFilter();
    this.todorokiMudCutNode.type = 'peaking';
    this.todorokiMudCutNode.frequency.value = 320;
    this.todorokiMudCutNode.Q.value = 1.05;
    this.todorokiMudCutNode.gain.value = 0;
    chainNode.connect(this.todorokiMudCutNode);
    chainNode = this.todorokiMudCutNode;

    this.todorokiPresNode = ctx.createBiquadFilter();
    this.todorokiPresNode.type = 'peaking';
    this.todorokiPresNode.frequency.value = 3100;
    this.todorokiPresNode.Q.value = 1.0;
    this.todorokiPresNode.gain.value = 0;
    chainNode.connect(this.todorokiPresNode);
    chainNode = this.todorokiPresNode;

    this.todorokiAirNode = ctx.createBiquadFilter();
    this.todorokiAirNode.type = 'highshelf';
    this.todorokiAirNode.frequency.value = 10500;
    this.todorokiAirNode.gain.value = 0;
    chainNode.connect(this.todorokiAirNode);
    chainNode = this.todorokiAirNode;

    // Parallel low-end harmonic exciter for small speaker impact without fuzz or muddying vocals
    const todorokiSum = ctx.createGain();
    chainNode.connect(todorokiSum);

    const warmthLP = ctx.createBiquadFilter();
    warmthLP.type = 'lowpass';
    warmthLP.frequency.value = 210;
    warmthLP.Q.value = 0.7;

    // Gentle pre-pad keeps the WaveShaper in its warm linear-to-soft-knee zone (no buzz/crackle)
    const warmthInputPad = ctx.createGain();
    warmthInputPad.gain.value = 0.72;

    this.todorokiCurves = {
      off: buildSoftClipCurve(getTodorokiParams('off').drive),
      low: buildSoftClipCurve(getTodorokiParams('low').drive),
      high: buildSoftClipCurve(getTodorokiParams('high').drive),
    };
    this.activeTodorokiMode = 'off';

    this.todorokiShaper = ctx.createWaveShaper();
    this.todorokiShaper.curve = this.todorokiCurves.off;
    this.todorokiShaper.oversample = 'none';

    this.todorokiWarmthGain = ctx.createGain();
    this.todorokiWarmthGain.gain.value = 0;

    chainNode.connect(warmthLP);
    warmthLP.connect(warmthInputPad);
    warmthInputPad.connect(this.todorokiShaper);
    this.todorokiShaper.connect(this.todorokiWarmthGain);
    this.todorokiWarmthGain.connect(todorokiSum);

    // Automatic Todoroki headroom trim before M/S stage
    this.todorokiTrimGain = ctx.createGain();
    this.todorokiTrimGain.gain.value = 1;
    todorokiSum.connect(this.todorokiTrimGain);
    chainNode = this.todorokiTrimGain;

    // Stereo M/S Matrix for Surround Virtualizer
    const widthSum = ctx.createGain();
    this.msSplitter = ctx.createChannelSplitter(2);
    this.msMerger = ctx.createChannelMerger(2);

    const invR = ctx.createGain();
    invR.gain.value = -1;
    const midBus = ctx.createGain();
    midBus.gain.value = 0.5;
    const sideBus = ctx.createGain();
    sideBus.gain.value = 0.5;

    this.midGainNode = ctx.createGain();
    this.midGainNode.gain.value = 1;
    this.sideGainNode = ctx.createGain();
    this.sideGainNode.gain.value = 1;

    const invSide = ctx.createGain();
    invSide.gain.value = -1;

    chainNode.connect(this.msSplitter);
    // Mid = 0.5*(L+R)
    this.msSplitter.connect(midBus, 0);
    this.msSplitter.connect(midBus, 1);
    midBus.connect(this.midGainNode);
    // Side = 0.5*(L-R)
    this.msSplitter.connect(sideBus, 0);
    this.msSplitter.connect(invR, 1);
    invR.connect(sideBus);
    sideBus.connect(this.sideGainNode);

    // Reconstruct L = M + S, R = M - S
    this.midGainNode.connect(this.msMerger, 0, 0);
    this.sideGainNode.connect(this.msMerger, 0, 0);
    this.midGainNode.connect(this.msMerger, 0, 1);
    this.sideGainNode.connect(invSide);
    invSide.connect(this.msMerger, 0, 1);
    this.msMerger.connect(widthSum);

    // Subtle Haas / spatial cross-delay for Surround Virtualizer depth
    this.virtualDelayL = ctx.createDelay(0.06);
    this.virtualDelayL.delayTime.value = 0.011;
    this.virtualDelayR = ctx.createDelay(0.06);
    this.virtualDelayR.delayTime.value = 0.019;
    this.virtualWetGain = ctx.createGain();
    this.virtualWetGain.gain.value = 0.12;
    const virtualMerger = ctx.createChannelMerger(2);
    const virtualHP = ctx.createBiquadFilter();
    virtualHP.type = 'highpass';
    virtualHP.frequency.value = 260;

    chainNode.connect(virtualHP);
    virtualHP.connect(this.virtualDelayL);
    virtualHP.connect(this.virtualDelayR);
    this.virtualDelayL.connect(virtualMerger, 0, 1); // cross-feed L->R
    this.virtualDelayR.connect(virtualMerger, 0, 0); // cross-feed R->L
    virtualMerger.connect(this.virtualWetGain);
    this.virtualWetGain.connect(widthSum);

    // Room ambience convolver send (compact 1.2s IR keeps mobile CPU smooth and glitch-free)
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = this.createImpulseResponse(ctx, 1.2, 3.0);
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.12;
    const revHP = ctx.createBiquadFilter();
    revHP.type = 'highpass';
    revHP.frequency.value = 180;
    widthSum.connect(revHP);
    revHP.connect(this.convolver);
    this.convolver.connect(this.reverbSend);
    this.reverbSend.connect(widthSum);

    // 3D HRTF Spatial Panner
    this.panner = ctx.createPanner();
    this.panner.panningModel = 'HRTF';
    this.panner.distanceModel = 'inverse';
    this.panner.refDistance = 1;
    this.panner.maxDistance = 12;
    this.panner.rolloffFactor = 0.6;
    this.panner.positionX.value = 0;
    this.panner.positionY.value = 0.35;
    this.panner.positionZ.value = -1.6;
    widthSum.connect(this.panner);

    // Stereo Time Alignment (L/R arrival delay compensation)
    this.taSplitter = ctx.createChannelSplitter(2);
    this.taDelayL = ctx.createDelay(0.05);
    this.taDelayR = ctx.createDelay(0.05);
    this.taDelayL.delayTime.value = 0;
    this.taDelayR.delayTime.value = 0;
    this.taMerger = ctx.createChannelMerger(2);

    this.panner.connect(this.taSplitter);
    this.taSplitter.connect(this.taDelayL, 0);
    this.taSplitter.connect(this.taDelayR, 1);
    this.taDelayL.connect(this.taMerger, 0, 0);
    this.taDelayR.connect(this.taMerger, 0, 1);

    // Volume Leveler (intelligent dynamic compressor)
    this.leveler = ctx.createDynamicsCompressor();
    this.leveler.threshold.value = -18;
    this.leveler.knee.value = 24;
    this.leveler.ratio.value = 1;
    this.leveler.attack.value = 0.015;
    this.leveler.release.value = 0.22;
    this.taMerger.connect(this.leveler);

    this.levelerMakeup = ctx.createGain();
    this.levelerMakeup.gain.value = 1;
    this.leveler.connect(this.levelerMakeup);
    this.levelerMakeup.connect(this.wetGain);

    // Sum dry/wet -> smooth safety limiter -> gentle ceiling -> master gain -> output analyser -> speakers
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -2.2;
    this.limiter.knee.value = 6.0;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.005;
    this.limiter.release.value = 0.16;

    const outputCeiling = ctx.createGain();
    outputCeiling.gain.value = 0.92; // ~ -0.7 dB inter-sample peak margin

    this.dryGain.connect(this.limiter);
    this.wetGain.connect(this.limiter);

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.volume;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.8;

    this.timeData = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
    this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.preFreqData = new Uint8Array(new ArrayBuffer(this.preAnalyser.frequencyBinCount));

    this.limiter.connect(outputCeiling);
    outputCeiling.connect(this.masterGain);
    this.masterGain.connect(this.analyser);
    this.analyser.connect(ctx.destination);
  }

  public applySettings(settings: DspSettings): void {
    this.currentSettings = settings;
    if (!this.ctx || !this.dryGain || !this.wetGain) return;

    const now = this.ctx.currentTime;
    const ramp = 0.035;

    // Smooth click-free bypass crossfade
    this.dryGain.gain.setTargetAtTime(settings.powerOn ? 0 : 1, now, ramp);
    this.wetGain.gain.setTargetAtTime(settings.powerOn ? 1 : 0, now, ramp);

    // Preamp + automatic headroom guard (eliminates distortion/crackling under heavy EQ/bass boosts)
    const preampLinear = Math.pow(10, settings.preampDb / 20);
    this.preampNode?.gain.setTargetAtTime(preampLinear, now, ramp);
    const autoHeadroomDb = computeAutoHeadroomDb(settings);
    this.autoHeadroomGain?.gain.setTargetAtTime(Math.pow(10, autoHeadroomDb / 20), now, ramp);

    // 10-band EQ
    this.eqFilters.forEach((filter, i) => {
      const g = settings.bands[i] ?? 0;
      filter.gain.setTargetAtTime(g, now, ramp);
    });

    // Bass Boost (up to +8.5dB low-shelf & +4.0dB sub punch)
    const bassRatio = settings.bassBoost / 100;
    this.bassBoostNode?.gain.setTargetAtTime(bassRatio * 8.5, now, ramp);
    this.bassSubNode?.gain.setTargetAtTime(bassRatio * 4.0, now, ramp);

    // Dialogue Enhancer (focus mids + vocal presence)
    const dlgRatio = settings.dialogueEnhancer / 100;
    this.dialogueMidNode?.gain.setTargetAtTime(dlgRatio * 4.8, now, ramp);
    this.dialoguePresNode?.gain.setTargetAtTime(dlgRatio * 6.2, now, ramp);

    // Super "Todoroki" Sound contour + harmonic warmth + auto headroom trim
    const td = getTodorokiParams(settings.todoroki);
    this.todorokiSubNode?.gain.setTargetAtTime(td.subShelfDb, now, ramp);
    this.todorokiPunchNode?.gain.setTargetAtTime(td.punchPeakDb, now, ramp);
    this.todorokiMudCutNode?.gain.setTargetAtTime(td.mudCutDb, now, ramp);
    this.todorokiPresNode?.gain.setTargetAtTime(td.presenceDb, now, ramp);
    this.todorokiAirNode?.gain.setTargetAtTime(td.airShelfDb, now, ramp);
    // Swap cached WaveShaper curve only when Todoroki mode actually changes (prevents slider-drag crackles)
    if (this.todorokiShaper && this.todorokiCurves && this.activeTodorokiMode !== td.mode) {
      this.todorokiShaper.curve = this.todorokiCurves[td.mode];
      this.activeTodorokiMode = td.mode;
    }
    this.todorokiWarmthGain?.gain.setTargetAtTime(td.warmthMix, now, ramp);
    this.todorokiTrimGain?.gain.setTargetAtTime(Math.pow(10, td.headroomTrimDb / 20), now, ramp);

    // Surround Virtualizer (stereo side widening + subtle Haas cross-feed)
    const virtRatio = settings.surroundVirtualizer / 100;
    // Slight mid duck when dialogue enhancer is low so stage opens wide
    const midGain = 1.0 + dlgRatio * 0.14 - virtRatio * 0.08;
    const sideGain = 0.85 + virtRatio * 1.15 - dlgRatio * 0.12 + td.widthBonus;
    this.midGainNode?.gain.setTargetAtTime(Math.max(0.5, midGain), now, ramp);
    this.sideGainNode?.gain.setTargetAtTime(Math.max(0.2, sideGain), now, ramp);
    this.virtualWetGain?.gain.setTargetAtTime(virtRatio * 0.24, now, ramp);

    // Room ambience convolver
    const roomRatio = settings.roomSize / 100;
    this.reverbSend?.gain.setTargetAtTime(roomRatio * 0.34, now, ramp);

    // 3D HRTF Spatial Panner position
    if (this.panner) {
      const azRad = (settings.spatial.azimuth * Math.PI) / 180;
      const elRad = (settings.spatial.elevation * Math.PI) / 180;
      const radius = 0.9 + settings.spatial.distance * 2.2;
      const x = Math.sin(azRad) * Math.cos(elRad) * radius;
      const y = Math.sin(elRad) * radius;
      const z = -Math.cos(azRad) * Math.cos(elRad) * radius;
      this.panner.positionX.setTargetAtTime(x, now, 0.06);
      this.panner.positionY.setTargetAtTime(y, now, 0.06);
      this.panner.positionZ.setTargetAtTime(z, now, 0.06);
    }

    // Stereo Time Alignment delay (seconds) — smooth ramp prevents Doppler zipping while dragging
    const ta = computeTimeAlignment(settings.timeAlignment);
    this.taDelayL?.delayTime.setTargetAtTime(ta.leftDelayMs / 1000, now, 0.05);
    this.taDelayR?.delayTime.setTargetAtTime(ta.rightDelayMs / 1000, now, 0.05);

    // Volume Leveler
    if (this.leveler && this.levelerMakeup) {
      if (settings.volumeLeveler) {
        const amt = settings.levelerAmount / 100;
        this.leveler.threshold.setTargetAtTime(-12 - amt * 18, now, 0.05);
        this.leveler.ratio.setTargetAtTime(1.8 + amt * 3.8, now, 0.05);
        this.levelerMakeup.gain.setTargetAtTime(1.0 + amt * 0.28, now, 0.05);
      } else {
        this.leveler.threshold.setTargetAtTime(-6, now, 0.05);
        this.leveler.ratio.setTargetAtTime(1.0, now, 0.05);
        this.levelerMakeup.gain.setTargetAtTime(1.0, now, 0.05);
      }
    }
  }

  public setMasterVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
    }
  }

  /**
   * Computes exact combined frequency response (in dB) of the 10-band EQ, Bass Boost, and Dialogue Enhancer
   * across a provided array of frequencies.
   */
  public getFrequencyResponse(freqs: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
    const out = new Float32Array(new ArrayBuffer(freqs.length * 4));
    const tmpMag = new Float32Array(new ArrayBuffer(freqs.length * 4));
    const tmpPhase = new Float32Array(new ArrayBuffer(freqs.length * 4));

    if (!this.ctx || this.eqFilters.length === 0) {
      return out;
    }

    const activeFilters: BiquadFilterNode[] = [...this.eqFilters];
    if (this.bassBoostNode) activeFilters.push(this.bassBoostNode);
    if (this.bassSubNode) activeFilters.push(this.bassSubNode);
    if (this.dialogueMidNode) activeFilters.push(this.dialogueMidNode);
    if (this.dialoguePresNode) activeFilters.push(this.dialoguePresNode);
    if (this.todorokiSubNode) activeFilters.push(this.todorokiSubNode);
    if (this.todorokiPunchNode) activeFilters.push(this.todorokiPunchNode);
    if (this.todorokiMudCutNode) activeFilters.push(this.todorokiMudCutNode);
    if (this.todorokiPresNode) activeFilters.push(this.todorokiPresNode);
    if (this.todorokiAirNode) activeFilters.push(this.todorokiAirNode);

    for (const filter of activeFilters) {
      filter.getFrequencyResponse(freqs, tmpMag, tmpPhase);
      for (let i = 0; i < freqs.length; i++) {
        out[i] += 20 * Math.log10(Math.max(tmpMag[i], 1e-5));
      }
    }
    return out;
  }

  public getSpectrumData(): { post: Uint8Array<ArrayBuffer>; pre: Uint8Array<ArrayBuffer> } {
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.freqData);
    }
    if (this.preAnalyser) {
      this.preAnalyser.getByteFrequencyData(this.preFreqData);
    }
    return { post: this.freqData, pre: this.preFreqData };
  }

  public getMeters(): MeterSnapshot {
    if (!this.analyser) {
      return { peakDb: -60, rmsDb: -60, clipping: false, reductionDb: 0 };
    }
    this.analyser.getFloatTimeDomainData(this.timeData);
    let peak = 0;
    let sumSq = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const s = Math.abs(this.timeData[i]);
      if (s > peak) peak = s;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / this.timeData.length);
    const peakDb = peak > 1e-5 ? 20 * Math.log10(peak) : -60;
    const rmsDb = rms > 1e-5 ? 20 * Math.log10(rms) : -60;
    const reductionDb = (this.leveler?.reduction ?? 0) + (this.limiter?.reduction ?? 0);
    return {
      peakDb: Math.max(-60, Math.min(6, peakDb)),
      rmsDb: Math.max(-60, Math.min(6, rmsDb)),
      clipping: peak >= 0.97 || (this.limiter?.reduction ?? 0) < -3,
      reductionDb,
    };
  }

  // -------------------- SOURCE MANAGEMENT --------------------

  public stopAllSources(): void {
    this.stopDemo();
    if (this.audioEl) {
      this.audioEl.pause();
    }
    this.stopMic();
  }

  public startDemo(trackId: DemoTrackId): void {
    this.ensureContext();
    this.stopAllSources();
    this.activeSourceType = 'demo';
    this.demoTrackId = trackId;
    this.demoStep = 0;
    this.demoRunning = true;

    const bpmMap: Record<DemoTrackId, number> = {
      cinema: 78,
      club: 118,
      vocal: 92,
      acoustic: 104,
    };
    const stepMs = (60 / bpmMap[trackId] / 2) * 1000; // eighth notes
    this.triggerDemoStep();
    this.demoTimer = window.setInterval(() => this.triggerDemoStep(), stepMs);
  }

  public stopDemo(): void {
    this.demoRunning = false;
    if (this.demoTimer !== null) {
      window.clearInterval(this.demoTimer);
      this.demoTimer = null;
    }
  }

  private triggerDemoStep(): void {
    if (!this.demoRunning || !this.ctx || !this.demoBus) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.01;
    const s = this.demoStep;
    this.demoStep = (this.demoStep + 1) % 32;

    switch (this.demoTrackId) {
      case 'cinema':
        this.playCinemaStep(ctx, now, s);
        break;
      case 'club':
        this.playClubStep(ctx, now, s);
        break;
      case 'vocal':
        this.playVocalStep(ctx, now, s);
        break;
      case 'acoustic':
        this.playAcousticStep(ctx, now, s);
        break;
    }
  }

  private playTone(
    ctx: AudioContext,
    time: number,
    freq: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType,
    pan = 0,
    filterCutoff = 4000,
    attack = 0.015
  ): void {
    if (!this.demoBus) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterCutoff, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, time);

    osc.connect(filter);
    filter.connect(g);
    g.connect(p);
    p.connect(this.demoBus);

    osc.start(time);
    osc.stop(time + duration + 0.03);
  }

  private playKick(ctx: AudioContext, time: number, gainPeak = 0.55, startFreq = 135, endFreq = 40): void {
    if (!this.demoBus) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, time);
    osc.frequency.exponentialRampToValueAtTime(endFreq, time + 0.14);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.36);

    osc.connect(g);
    g.connect(this.demoBus);
    osc.start(time);
    osc.stop(time + 0.4);
  }

  private playHat(ctx: AudioContext, time: number, gainPeak = 0.09, pan = 0, duration = 0.06, cutoff = 7200): void {
    if (!this.demoBus || !this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(cutoff, time);

    const g = ctx.createGain();
    g.gain.setValueAtTime(gainPeak, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, time);

    src.connect(filter);
    filter.connect(g);
    g.connect(p);
    p.connect(this.demoBus);
    src.start(time);
    src.stop(time + duration + 0.02);
  }

  private playCinemaStep(ctx: AudioContext, now: number, s: number): void {
    const bassRoots = [55, 55, 43.65, 49]; // A1, A1, F1, G1
    const chordBank = [
      [220, 261.63, 329.63, 493.88],
      [220, 261.63, 392.0, 523.25],
      [174.61, 220, 261.63, 392.0],
      [196, 246.94, 293.66, 440],
    ];
    const bar = Math.floor(s / 8) % 4;
    if (s % 8 === 0) {
      // Deep theater sub impact
      this.playKick(ctx, now, 0.5, 92, 34);
      this.playTone(ctx, now, bassRoots[bar], 2.8, 0.22, 'sawtooth', 0, 170, 0.14);
      chordBank[bar].forEach((f, idx) => {
        const pan = (idx - 1.5) * 0.48;
        this.playTone(ctx, now, f, 2.9, 0.075, 'triangle', pan, 1900, 0.38);
      });
    }
    if (s % 4 === 2) {
      this.playHat(ctx, now, 0.055, s % 8 === 2 ? -0.55 : 0.55, 0.08, 6500);
    }
    if (s % 8 === 4) {
      this.playTone(ctx, now, chordBank[bar][3] * 2, 1.3, 0.04, 'sine', Math.sin(s) * 0.65, 5500, 0.06);
    }
    if (s % 16 === 14) {
      this.playKick(ctx, now, 0.34, 80, 36);
    }
  }

  private playClubStep(ctx: AudioContext, now: number, s: number): void {
    const bassLine = [55, 55, 65.41, 55, 49, 49, 58.27, 49];
    const chords = [
      [220, 261.63, 329.63],
      [196, 246.94, 293.66],
      [174.61, 220, 261.63],
      [164.81, 196, 246.94],
    ];
    if (s % 2 === 0) {
      this.playKick(ctx, now, 0.52, 150, 42);
    } else {
      this.playHat(ctx, now, 0.085, (s % 4) * 0.25 - 0.3, 0.065, 8200);
    }
    const bFreq = bassLine[Math.floor(s / 4) % bassLine.length];
    if (s % 2 === 1) {
      this.playTone(ctx, now, bFreq * 2, 0.22, 0.16, 'sawtooth', 0, 560, 0.008);
    }
    if (s % 8 === 0 || s % 8 === 3 || s % 8 === 6) {
      const ch = chords[Math.floor(s / 8) % 4];
      ch.forEach((f, idx) => {
        this.playTone(ctx, now, f, 0.38, 0.06, 'sawtooth', (idx - 1) * 0.58, 2200, 0.01);
      });
    }
    if (s % 4 === 2) {
      this.playHat(ctx, now, 0.1, 0.1, 0.11, 1800);
    }
  }

  private playVocalStep(ctx: AudioContext, now: number, s: number): void {
    const chords = [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0],  // Am7
      [293.66, 349.23, 440.0, 523.25], // Dm7
      [196.0, 246.94, 293.66, 349.23], // G7
    ];
    const melody = [523.25, 587.33, 659.25, 587.33, 523.25, 440, 392, 440];
    const bar = Math.floor(s / 8) % 4;
    if (s % 8 === 0) {
      // Warm Rhodes chord
      chords[bar].forEach((f, idx) => {
        this.playTone(ctx, now, f, 2.2, 0.072, 'sine', (idx - 1.5) * 0.28, 2400, 0.03);
      });
      this.playTone(ctx, now, chords[bar][0] / 2, 1.8, 0.14, 'triangle', 0, 360, 0.025);
    }
    // Centered vocal-formant melody ideal for testing Dialogue Enhancer
    if (s % 4 === 0 || s % 8 === 6) {
      const m = melody[Math.floor(s / 4) % melody.length];
      this.playTone(ctx, now, m, 0.72, 0.12, 'triangle', 0, 2800, 0.045);
      this.playTone(ctx, now, m * 2, 0.52, 0.03, 'sine', 0, 4200, 0.05);
    }
    if (s % 4 === 2) {
      this.playHat(ctx, now, 0.045, 0.22, 0.05, 6800);
    }
  }

  private playAcousticStep(ctx: AudioContext, now: number, s: number): void {
    const arp = [
      293.66, 440.0, 587.33, 659.25, 587.33, 440.0, 349.23, 523.25,
      261.63, 392.0, 523.25, 659.25, 523.25, 392.0, 329.63, 493.88,
    ];
    const f = arp[s % arp.length];
    const pan = Math.sin((s / 16) * Math.PI * 2) * 0.72;
    this.playTone(ctx, now, f, 0.85, 0.11, 'triangle', pan, 4800, 0.008);
    this.playTone(ctx, now, f * 2, 0.35, 0.035, 'sine', -pan * 0.7, 9000, 0.006);
    if (s % 8 === 0) {
      this.playTone(ctx, now, f / 2, 1.9, 0.16, 'sine', 0, 420, 0.02);
    }
    if (s % 4 === 0) {
      this.playHat(ctx, now, 0.035, pan, 0.04, 9200);
    }
  }

  public loadAudioFile(file: Blob): HTMLAudioElement {
    this.ensureContext();
    this.stopAllSources();
    this.activeSourceType = 'file';

    if (this.fileUrl) {
      URL.revokeObjectURL(this.fileUrl);
    }
    this.fileUrl = URL.createObjectURL(file);

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.loop = false;
      this.audioEl.preload = 'auto';
      if (this.ctx && this.inputBus) {
        this.mediaElSource = this.ctx.createMediaElementSource(this.audioEl);
        this.mediaElSource.connect(this.inputBus);
      }
    }
    this.audioEl.src = this.fileUrl;
    this.audioEl.load();
    return this.audioEl;
  }

  public getAudioElement(): HTMLAudioElement | null {
    return this.audioEl;
  }

  public async playFile(): Promise<void> {
    this.ensureContext();
    if (this.audioEl && this.activeSourceType === 'file') {
      this.stopDemo();
      this.stopMic();
      await this.audioEl.play();
    }
  }

  public pauseFile(): void {
    this.audioEl?.pause();
  }

  public async startMicrophone(): Promise<void> {
    this.ensureContext();
    this.stopAllSources();
    this.activeSourceType = 'mic';

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    this.micStream = stream;
    if (this.ctx && this.inputBus) {
      this.micSource = this.ctx.createMediaStreamSource(stream);
      this.micSource.connect(this.inputBus);
    }
  }

  public stopMic(): void {
    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public dispose(): void {
    this.stopAllSources();
    if (this.fileUrl) {
      URL.revokeObjectURL(this.fileUrl);
      this.fileUrl = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export const audioEngine = new AudioEngine();
