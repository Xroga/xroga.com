/**
 * Game sound effects made from numbers: a port of jsfxr (Eric Fredricksen, Chris McCormick; public domain, Unlicense),
 * itself after DrPetter's sfxr. sfx('laser', 7) gives the samples of one effect; the same seed gives the same sound.
 */
const SFX_KINDS = { coin: 'pickupCoin', laser: 'laserShoot', explosion: 'explosion', powerup: 'powerUp', hit: 'hitHurt', jump: 'jump', blip: 'blipSelect', synth: 'synth', click: 'click', random: 'random' };

function sfx(kind = 'coin', seed = 1, changes = {}) {
  if (!SFX_KINDS[kind]) throw new Error('No sound effect is called ' + kind + '. There is: ' + Object.keys(SFX_KINDS).join(', '));
  let state = (Math.imul(seed + 1, 2654435761) ^ 0x5bd1e995) >>> 0;
  const R = () => { state = (state + 0x6d2b79f5) | 0; let x = Math.imul(state ^ (state >>> 15), state | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const SQUARE = 0, SAWTOOTH = 1, SINE = 2, NOISE = 3, OVERSAMPLING = 8, masterVolume = 1;
  const sqr = (x) => x * x, cube = (x) => x * x * x, frnd = (range) => R() * range, rndr = (from, to) => R() * (to - from) + from, rnd = (max) => Math.floor(R() * (max + 1));
  function Params() {
    this.oldParams = true;  // Note what structure this is

    // Wave shape
    this.wave_type = SQUARE;

    // Envelope
    this.p_env_attack = 0;   // Attack time
    this.p_env_sustain = 0.3;  // Sustain time
    this.p_env_punch = 0;    // Sustain punch
    this.p_env_decay = 0.4;    // Decay time

    // Tone
    this.p_base_freq = 0.3;    // Start frequency
    this.p_freq_limit = 0;   // Min frequency cutoff
    this.p_freq_ramp = 0;    // Slide (SIGNED)
    this.p_freq_dramp = 0;   // Delta slide (SIGNED)
    // Vibrato
    this.p_vib_strength = 0; // Vibrato depth
    this.p_vib_speed = 0;    // Vibrato speed

    // Tonal change
    this.p_arp_mod = 0;      // Change amount (SIGNED)
    this.p_arp_speed = 0;    // Change speed

    // Square wave duty (proportion of time signal is high vs. low)
    this.p_duty = 0;         // Square duty
    this.p_duty_ramp = 0;    // Duty sweep (SIGNED)

    // Repeat
    this.p_repeat_speed = 0; // Repeat speed

    // Flanger
    this.p_pha_offset = 0;   // Flanger offset (SIGNED)
    this.p_pha_ramp = 0;     // Flanger sweep (SIGNED)

    // Low-pass filter
    this.p_lpf_freq = 1;     // Low-pass filter cutoff
    this.p_lpf_ramp = 0;     // Low-pass filter cutoff sweep (SIGNED)
    this.p_lpf_resonance = 0;// Low-pass filter resonance
    // High-pass filter
    this.p_hpf_freq = 0;     // High-pass filter cutoff
    this.p_hpf_ramp = 0;     // High-pass filter cutoff sweep (SIGNED)

    // Sample parameters
    this.sound_vol = 0.5;
    this.sample_rate = 44100;
    this.sample_size = 8;
  }
  Params.prototype.pickupCoin = function () {
    this.wave_type = SAWTOOTH;
    this.p_base_freq = 0.4 + frnd(0.5);
    this.p_env_attack = 0;
    this.p_env_sustain = frnd(0.1);
    this.p_env_decay = 0.1 + frnd(0.4);
    this.p_env_punch = 0.3 + frnd(0.3);
    if (rnd(1)) {
      this.p_arp_speed = 0.5 + frnd(0.2);
      this.p_arp_mod = 0.2 + frnd(0.4);
    }
    return this;
  }

  Params.prototype.laserShoot = function () {
    this.wave_type = rnd(2);
    if(this.wave_type === SINE && rnd(1))
      this.wave_type = rnd(1);
    if (rnd(2) === 0) {
      this.p_base_freq = 0.3 + frnd(0.6);
      this.p_freq_limit = frnd(0.1);
      this.p_freq_ramp = -0.35 - frnd(0.3);
    } else {
      this.p_base_freq = 0.5 + frnd(0.5);
      this.p_freq_limit = this.p_base_freq - 0.2 - frnd(0.6);
      if (this.p_freq_limit < 0.2) this.p_freq_limit = 0.2;
      this.p_freq_ramp = -0.15 - frnd(0.2);
    }
    if (this.wave_type === SAWTOOTH)
      this.p_duty = 1;
    if (rnd(1)) {
      this.p_duty = frnd(0.5);
      this.p_duty_ramp = frnd(0.2);
    } else {
      this.p_duty = 0.4 + frnd(0.5);
      this.p_duty_ramp = -frnd(0.7);
    }
    this.p_env_attack = 0;
    this.p_env_sustain = 0.1 + frnd(0.2);
    this.p_env_decay = frnd(0.4);
    if (rnd(1))
      this.p_env_punch = frnd(0.3);
    if (rnd(2) === 0) {
      this.p_pha_offset = frnd(0.2);
      this.p_pha_ramp = -frnd(0.2);
    }
    //if (rnd(1))
      this.p_hpf_freq = frnd(0.3);

    return this;
  }

  Params.prototype.explosion = function () {
    this.wave_type = NOISE;
    if (rnd(1)) {
      this.p_base_freq = sqr(0.1 + frnd(0.4));
      this.p_freq_ramp = -0.1 + frnd(0.4);
    } else {
      this.p_base_freq = sqr(0.2 + frnd(0.7));
      this.p_freq_ramp = -0.2 - frnd(0.2);
    }
    if (rnd(4) === 0)
      this.p_freq_ramp = 0;
    if (rnd(2) === 0)
      this.p_repeat_speed = 0.3 + frnd(0.5);
    this.p_env_attack = 0;
    this.p_env_sustain = 0.1 + frnd(0.3);
    this.p_env_decay = frnd(0.5);
    if (rnd(1)) {
      this.p_pha_offset = -0.3 + frnd(0.9);
      this.p_pha_ramp = -frnd(0.3);
    }
    this.p_env_punch = 0.2 + frnd(0.6);
    if (rnd(1)) {
      this.p_vib_strength = frnd(0.7);
      this.p_vib_speed = frnd(0.6);
    }
    if (rnd(2) === 0) {
      this.p_arp_speed = 0.6 + frnd(0.3);
      this.p_arp_mod = 0.8 - frnd(1.6);
    }

    return this;
  }

  Params.prototype.powerUp = function () {
    if (rnd(1)) {
      this.wave_type = SAWTOOTH;
      this.p_duty = 1;
    } else {
      this.p_duty = frnd(0.6);
    }
    this.p_base_freq = 0.2 + frnd(0.3);
    if (rnd(1)) {
      this.p_freq_ramp = 0.1 + frnd(0.4);
      this.p_repeat_speed = 0.4 + frnd(0.4);
    } else {
      this.p_freq_ramp = 0.05 + frnd(0.2);
      if (rnd(1)) {
        this.p_vib_strength = frnd(0.7);
        this.p_vib_speed = frnd(0.6);
      }
    }
    this.p_env_attack = 0;
    this.p_env_sustain = frnd(0.4);
    this.p_env_decay = 0.1 + frnd(0.4);

    return this;
  }

  Params.prototype.hitHurt = function () {
    this.wave_type = rnd(2);
    if (this.wave_type === SINE)
      this.wave_type = NOISE;
    if (this.wave_type === SQUARE)
      this.p_duty = frnd(0.6);
    if (this.wave_type === SAWTOOTH)
      this.p_duty = 1;
    this.p_base_freq = 0.2 + frnd(0.6);
    this.p_freq_ramp = -0.3 - frnd(0.4);
    this.p_env_attack = 0;
    this.p_env_sustain = frnd(0.1);
    this.p_env_decay = 0.1 + frnd(0.2);
    if (rnd(1))
      this.p_hpf_freq = frnd(0.3);
    return this;
  }

  Params.prototype.jump = function () {
    this.wave_type = SQUARE;
    this.p_duty = frnd(0.6);
    this.p_base_freq = 0.3 + frnd(0.3);
    this.p_freq_ramp = 0.1 + frnd(0.2);
    this.p_env_attack = 0;
    this.p_env_sustain = 0.1 + frnd(0.3);
    this.p_env_decay = 0.1 + frnd(0.2);
    if (rnd(1))
      this.p_hpf_freq = frnd(0.3);
    if (rnd(1))
      this.p_lpf_freq = 1 - frnd(0.6);
    return this;
  }

  Params.prototype.blipSelect = function () {
    this.wave_type = rnd(1);
    if (this.wave_type === SQUARE)
      this.p_duty = frnd(0.6);
    else
      this.p_duty = 1;
    this.p_base_freq = 0.2 + frnd(0.4);
    this.p_env_attack = 0;
    this.p_env_sustain = 0.1 + frnd(0.1);
    this.p_env_decay = frnd(0.2);
    this.p_hpf_freq = 0.1;
    return this;
  }

  Params.prototype.synth = function () {
    this.wave_type = rnd(1);
    this.p_base_freq = [0.2723171360931539, 0.19255692561524382, 0.13615778746815113][rnd(2)];
    this.p_env_attack = rnd(4) > 3 ? frnd(0.5) : 0;
    this.p_env_sustain = frnd(1);
    this.p_env_punch = frnd(1);
    this.p_env_decay = frnd(0.9) + 0.1;
    this.p_arp_mod = [0, 0, 0, 0, -0.3162, 0.7454, 0.7454][rnd(6)];
    this.p_arp_speed = frnd(0.5) + 0.4;
    this.p_duty = frnd(1);
    this.p_duty_ramp = rnd(2) == 2 ? frnd(1) : 0;
    this.p_lpf_freq = [1, 0.9 * frnd(1) * frnd(1) + 0.1][rnd(1)];
    this.p_lpf_ramp = rndr(-1, 1);
    this.p_lpf_resonance = frnd(1);
    this.p_hpf_freq = rnd(3) == 3 ? frnd(1) : 0;
    this.p_hpf_ramp = rnd(3) == 3 ? frnd(1) : 0;
    return this;
  }

  Params.prototype.tone = function () {
    this.wave_type = SINE;
    this.p_base_freq = 0.35173364; // 440 Hz
    this.p_env_attack = 0;
    this.p_env_sustain = 0.6641; // 1 sec
    this.p_env_decay = 0;
    this.p_env_punch = 0;
    return this;
  }

  Params.prototype.click = function() {
    const base = ["explosion", "hitHurt"][rnd(1)];
    this[base]();
    if (rnd(1)) {
      this.p_freq_ramp = -0.5 + frnd(1.0);
    }
    if (rnd(1)) {
      this.p_env_sustain = (frnd(0.4) + 0.2) * this.p_env_sustain;
      this.p_env_decay = (frnd(0.4) + 0.2) * this.p_env_decay;
    }
    if (rnd(3) == 0) {
      this.p_env_attack = frnd(0.3);
    }
    this.p_base_freq = 1 - frnd(0.25);
    this.p_hpf_freq = 1 - frnd(0.1);
    return this;
  }

  Params.prototype.random = function () {
    this.wave_type = rnd(3);
    if (rnd(1))
      this.p_base_freq = cube(frnd(2) - 1) + 0.5;
    else
      this.p_base_freq = sqr(frnd(1));
    this.p_freq_limit = 0;
    this.p_freq_ramp = Math.pow(frnd(2) - 1, 5);
    if (this.p_base_freq > 0.7 && this.p_freq_ramp > 0.2)
      this.p_freq_ramp = -this.p_freq_ramp;
    if (this.p_base_freq < 0.2 && this.p_freq_ramp < -0.05)
      this.p_freq_ramp = -this.p_freq_ramp;
    this.p_freq_dramp = Math.pow(frnd(2) - 1, 3);
    this.p_duty = frnd(2) - 1;
    this.p_duty_ramp = Math.pow(frnd(2) - 1, 3);
    this.p_vib_strength = Math.pow(frnd(2) - 1, 3);
    this.p_vib_speed = rndr(-1, 1);
    this.p_env_attack = cube(rndr(-1, 1));
    this.p_env_sustain = sqr(rndr(-1, 1));
    this.p_env_decay = rndr(-1, 1);
    this.p_env_punch = Math.pow(frnd(0.8), 2);
    if (this.p_env_attack + this.p_env_sustain + this.p_env_decay < 0.2) {
      this.p_env_sustain += 0.2 + frnd(0.3);
      this.p_env_decay += 0.2 + frnd(0.3);
    }
    this.p_lpf_resonance = rndr(-1, 1);
    this.p_lpf_freq = 1 - Math.pow(frnd(1), 3);
    this.p_lpf_ramp = Math.pow(frnd(2) - 1, 3);
    if (this.p_lpf_freq < 0.1 && this.p_lpf_ramp < -0.05)
      this.p_lpf_ramp = -this.p_lpf_ramp;
    this.p_hpf_freq = Math.pow(frnd(1), 5);
    this.p_hpf_ramp = Math.pow(frnd(2) - 1, 5);
    this.p_pha_offset = Math.pow(frnd(2) - 1, 3);
    this.p_pha_ramp = Math.pow(frnd(2) - 1, 3);
    this.p_repeat_speed = frnd(2) - 1;
    this.p_arp_speed = frnd(2) - 1;
    this.p_arp_mod = frnd(2) - 1;
    return this;
  }
  function SoundEffect(ps) { this.init(ps); }
  SoundEffect.prototype.init = function (ps) {
    this.parameters = ps;
    this.initForRepeat();  // First time through, this is a bit of a misnomer

    // Waveform shape
    this.waveShape = parseInt(ps.wave_type);

    // Filter
    this.fltw = Math.pow(ps.p_lpf_freq, 3) * 0.1;
    this.enableLowPassFilter = (ps.p_lpf_freq != 1);
    this.fltw_d = 1 + ps.p_lpf_ramp * 0.0001;
    this.fltdmp = 5 / (1 + Math.pow(ps.p_lpf_resonance, 2) * 20) *
      (0.01 + this.fltw);
    if (this.fltdmp > 0.8) this.fltdmp=0.8;
    this.flthp = Math.pow(ps.p_hpf_freq, 2) * 0.1;
    this.flthp_d = 1 + ps.p_hpf_ramp * 0.0003;

    // Vibrato
    this.vibratoSpeed = Math.pow(ps.p_vib_speed, 2) * 0.01;
    this.vibratoAmplitude = ps.p_vib_strength * 0.5;

    // Envelope
    this.envelopeLength = [
      Math.floor(ps.p_env_attack * ps.p_env_attack * 100000),
      Math.floor(ps.p_env_sustain * ps.p_env_sustain * 100000),
      Math.floor(ps.p_env_decay * ps.p_env_decay * 100000)
    ];
    this.envelopePunch = ps.p_env_punch;

    // Flanger
    this.flangerOffset = Math.pow(ps.p_pha_offset, 2) * 1020;
    if (ps.p_pha_offset < 0) this.flangerOffset = -this.flangerOffset;
    this.flangerOffsetSlide = Math.pow(ps.p_pha_ramp, 2) * 1;
    if (ps.p_pha_ramp < 0) this.flangerOffsetSlide = -this.flangerOffsetSlide;

    // Repeat
    this.repeatTime = Math.floor(Math.pow(1 - ps.p_repeat_speed, 2) * 20000
                                 + 32);
    if (ps.p_repeat_speed === 0)
      this.repeatTime = 0;

    this.gain = Math.exp(ps.sound_vol) - 1;

    this.sampleRate = ps.sample_rate;
    this.bitsPerChannel = ps.sample_size;
  }

  SoundEffect.prototype.initForRepeat = function() {
    var ps = this.parameters;
    this.elapsedSinceRepeat = 0;

    this.period = 100 / (ps.p_base_freq * ps.p_base_freq + 0.001);
    this.periodMax = 100 / (ps.p_freq_limit * ps.p_freq_limit + 0.001);
    this.enableFrequencyCutoff = (ps.p_freq_limit > 0);
    this.periodMult = 1 - Math.pow(ps.p_freq_ramp, 3) * 0.01;
    this.periodMultSlide = -Math.pow(ps.p_freq_dramp, 3) * 0.000001;

    this.dutyCycle = 0.5 - ps.p_duty * 0.5;
    this.dutyCycleSlide = -ps.p_duty_ramp * 0.00005;

    if (ps.p_arp_mod >= 0)
      this.arpeggioMultiplier = 1 - Math.pow(ps.p_arp_mod, 2) * .9;
    else
      this.arpeggioMultiplier = 1 + Math.pow(ps.p_arp_mod, 2) * 10;
    this.arpeggioTime = Math.floor(Math.pow(1 - ps.p_arp_speed, 2) * 20000 + 32);
    if (ps.p_arp_speed === 1)
      this.arpeggioTime = 0;
  }

  SoundEffect.prototype.getRawBuffer = function () {
    var fltp = 0;
    var fltdp = 0;
    var fltphp = 0;

    var noise_buffer = Array(32);
    for (var i = 0; i < 32; ++i)
      noise_buffer[i] = R() * 2 - 1;

    var envelopeStage = 0;
    var envelopeElapsed = 0;

    var vibratoPhase = 0;

    var phase = 0;
    var ipp = 0;
    var flanger_buffer = Array(1024);
    for (var i = 0; i < 1024; ++i)
      flanger_buffer[i] = 0;

    var num_clipped = 0;

    var buffer = [];
    var normalized = [];

    var sample_sum = 0;
    var num_summed = 0;
    var summands = Math.floor(44100 / this.sampleRate);

    for(var t = 0; ; ++t) {

      // Repeats
      if (this.repeatTime != 0 && ++this.elapsedSinceRepeat >= this.repeatTime)
        this.initForRepeat();

      // Arpeggio (single)
      if(this.arpeggioTime != 0 && t >= this.arpeggioTime) {
        this.arpeggioTime = 0;
        this.period *= this.arpeggioMultiplier;
      }

      // Frequency slide, and frequency slide slide!
      this.periodMult += this.periodMultSlide;
      this.period *= this.periodMult;
      if(this.period > this.periodMax) {
        this.period = this.periodMax;
        if (this.enableFrequencyCutoff)
          break;
      }

      // Vibrato
      var rfperiod = this.period;
      if (this.vibratoAmplitude > 0) {
        vibratoPhase += this.vibratoSpeed;
        rfperiod = this.period * (1 + Math.sin(vibratoPhase) * this.vibratoAmplitude);
      }
      var iperiod = Math.floor(rfperiod);
      if (iperiod < OVERSAMPLING) iperiod = OVERSAMPLING;

      // Square wave duty cycle
      this.dutyCycle += this.dutyCycleSlide;
      if (this.dutyCycle < 0) this.dutyCycle = 0;
      if (this.dutyCycle > 0.5) this.dutyCycle = 0.5;

      // Volume envelope
      if (++envelopeElapsed > this.envelopeLength[envelopeStage]) {
        envelopeElapsed = 0;
        if (++envelopeStage > 2)
          break;
      }
      var env_vol;
      var envf = envelopeElapsed / Math.max(1, this.envelopeLength[envelopeStage]);
      if (envelopeStage === 0) {         // Attack
        env_vol = envf;
      } else if (envelopeStage === 1) {  // Sustain
        env_vol = 1 + (1 - envf) * 2 * this.envelopePunch;
      } else {                           // Decay
        env_vol = 1 - envf;
      }

      // Flanger step
      this.flangerOffset += this.flangerOffsetSlide;
      var iphase = Math.abs(Math.floor(this.flangerOffset));
      if (iphase > 1023) iphase = 1023;

      if (this.flthp_d != 0) {
        this.flthp *= this.flthp_d;
        if (this.flthp < 0.00001)
          this.flthp = 0.00001;
        if (this.flthp > 0.1)
          this.flthp = 0.1;
      }

      // 8x oversampling
      var sample = 0;
      for (var si = 0; si < OVERSAMPLING; ++si) {
        var sub_sample = 0;
        phase++;
        if (phase >= iperiod) {
          phase %= iperiod;
          if (this.waveShape === NOISE)
            for(var i = 0; i < 32; ++i)
              noise_buffer[i] = R() * 2 - 1;
        }

        // Base waveform
        var fp = phase / iperiod;
        if (this.waveShape === SQUARE) {
          if (fp < this.dutyCycle)
            sub_sample=0.5;
          else
            sub_sample=-0.5;
        } else if (this.waveShape === SAWTOOTH) {
          if (fp < this.dutyCycle)
            sub_sample = -1 + 2 * fp/this.dutyCycle;
          else
            sub_sample = 1 - 2 * (fp-this.dutyCycle)/(1-this.dutyCycle);
        } else if (this.waveShape === SINE) {
          sub_sample = Math.sin(fp * 2 * Math.PI);
        } else if (this.waveShape === NOISE) {
          sub_sample = noise_buffer[Math.floor(phase * 32 / iperiod)];
        } else {
          throw "ERROR: Bad wave type: " + this.waveShape;
        }

        // Low-pass filter
        var pp = fltp;
        this.fltw *= this.fltw_d;
        if (this.fltw < 0) this.fltw = 0;
        if (this.fltw > 0.1) this.fltw = 0.1;
        if (this.enableLowPassFilter) {
          fltdp += (sub_sample - fltp) * this.fltw;
          fltdp -= fltdp * this.fltdmp;
        } else {
          fltp = sub_sample;
          fltdp = 0;
        }
        fltp += fltdp;

        // High-pass filter
        fltphp += fltp - pp;
        fltphp -= fltphp * this.flthp;
        sub_sample = fltphp;

        // Flanger
        flanger_buffer[ipp & 1023] = sub_sample;
        sub_sample += flanger_buffer[(ipp - iphase + 1024) & 1023];
        ipp = (ipp + 1) & 1023;

        // final accumulation and envelope application
        sample += sub_sample * env_vol;
      }

      // Accumulate samples appropriately for sample rate
      sample_sum += sample;
      if (++num_summed >= summands) {
        num_summed = 0;
        sample = sample_sum / summands;
        sample_sum = 0;
      } else {
        continue;
      }

      sample = sample / OVERSAMPLING * masterVolume;
      sample *= this.gain;

      // store the original normalized floating point sample
      normalized.push(sample);

      if (this.bitsPerChannel === 8) {
        // Rescale [-1, 1) to [0, 256)
        sample = Math.floor((sample + 1) * 128);
        if (sample > 255) {
          sample = 255;
          ++num_clipped;
        } else if (sample < 0) {
          sample = 0;
          ++num_clipped;
        }
        buffer.push(sample);
      } else {
        // Rescale [-1, 1) to [-32768, 32768)
        sample = Math.floor(sample * (1<<15));
        if (sample >= (1<<15)) {
          sample = (1 << 15)-1;
          ++num_clipped;
        } else if (sample < -(1<<15)) {
          sample = -(1 << 15);
          ++num_clipped;
        }
        buffer.push(sample & 0xFF);
        buffer.push((sample >> 8) & 0xFF);
      }
    }
    
    return {
      "buffer": buffer,
      "normalized": normalized,
      "clipped": num_clipped,
    }
  }
  const made = new Params();
  made[SFX_KINDS[kind]]();
  Object.assign(made, { sample_size: 16, sound_vol: 0.25 }, changes);
  return { samples: Float32Array.from(new SoundEffect(made).getRawBuffer().normalized), rate: made.sample_rate };
}

export { sfx };
