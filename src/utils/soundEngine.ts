import type { CustomSoundRecord, SoundPrefs, TeamId } from '../types/game';
import { getAllCustomSoundRecords, getCustomSoundBlob } from './storage';

export interface ScoreReactionCallbacks {
  onMockStart?: () => void;
  onCryStart?: () => void;
  onComplete?: () => void;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeAudios: Set<HTMLAudioElement> = new Set();
  private winAudioEl: HTMLAudioElement | null = null;
  private winSessionWanted = false;
  private winSessionActive = false;
  private attanLoopTimer: number | null = null;
  private cryTimeoutTimer: number | null = null;
  private reactionSeqId = 0;
  private lastPlayedByPool: Map<string, string> = new Map();
  private lastSynthByPool: Map<string, number> = new Map();
  private prefs: SoundPrefs = { muted: false, playBuiltInFallback: true, volume: 0.9 };

  public setPrefs(prefs: SoundPrefs): void {
    this.prefs = prefs;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setValueAtTime(prefs.muted ? 0 : 1, this.ctx.currentTime);
    }

    if (prefs.muted) {
      if (this.attanLoopTimer !== null) {
        window.clearInterval(this.attanLoopTimer);
        this.attanLoopTimer = null;
      }
      this.winSessionActive = false;
      for (const audio of Array.from(this.activeAudios)) {
        audio.muted = true;
        if (audio === this.winAudioEl) {
          audio.pause();
        }
      }
    } else {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      for (const audio of Array.from(this.activeAudios)) {
        audio.muted = false;
        audio.volume = prefs.volume;
      }
      if (this.winSessionWanted) {
        if (this.winAudioEl) {
          this.winAudioEl.muted = false;
          this.winAudioEl.volume = prefs.volume;
          this.winSessionActive = true;
          if (this.winAudioEl.paused) {
            void this.winAudioEl.play().catch(() => {
              // Ignore autoplay restrictions if not inside gesture
            });
          }
        } else if (!this.winSessionActive) {
          void this.playWinAttanMusic();
        }
      }
    }
  }

  private getCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (!this.masterGain) {
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.prefs.muted ? 0 : 1, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (!this.prefs.muted && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getOutNode(ctx: AudioContext): AudioNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.prefs.muted ? 0 : 1, ctx.currentTime);
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  private playBlob(
    blob: Blob,
    loop = false,
    isWin = false,
    onEndedCallback?: () => void
  ): HTMLAudioElement | null {
    if (this.prefs.muted) return null;
    try {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audio.volume = this.prefs.volume;
      audio.loop = loop;
      let finished = false;
      const cleanup = () => {
        this.activeAudios.delete(audio);
        if (this.winAudioEl === audio) {
          this.winAudioEl = null;
        }
        URL.revokeObjectURL(url);
      };
      const finishOnce = () => {
        if (finished) return;
        finished = true;
        cleanup();
        onEndedCallback?.();
      };
      audio.addEventListener('ended', () => {
        if (!loop) {
          finishOnce();
        }
      });
      audio.addEventListener('error', finishOnce);
      this.activeAudios.add(audio);
      if (isWin) {
        this.winAudioEl = audio;
      }
      void audio.play().catch(() => {
        finishOnce();
      });
      return audio;
    } catch {
      onEndedCallback?.();
      return null;
    }
  }

  public async playCustomSoundById(id: string, onEnded?: () => void): Promise<boolean> {
    if (this.prefs.muted) {
      onEnded?.();
      return false;
    }
    const blob = await getCustomSoundBlob(id);
    if (!blob) {
      onEnded?.();
      return false;
    }
    this.stopEffectsOnly();
    this.playBlob(blob, false, false, onEnded);
    return true;
  }

  public stopEffectsOnly(): void {
    this.reactionSeqId += 1;
    if (this.cryTimeoutTimer !== null) {
      window.clearTimeout(this.cryTimeoutTimer);
      this.cryTimeoutTimer = null;
    }
    for (const audio of Array.from(this.activeAudios)) {
      if (audio !== this.winAudioEl) {
        audio.pause();
        audio.currentTime = 0;
        this.activeAudios.delete(audio);
      }
    }
  }

  public stopWinMusic(): void {
    this.winSessionWanted = false;
    this.winSessionActive = false;
    if (this.attanLoopTimer !== null) {
      window.clearInterval(this.attanLoopTimer);
      this.attanLoopTimer = null;
    }
    if (this.winAudioEl) {
      this.winAudioEl.pause();
      this.winAudioEl.currentTime = 0;
      this.activeAudios.delete(this.winAudioEl);
      this.winAudioEl = null;
    }
  }

  public stopAllAudio(): void {
    this.stopEffectsOnly();
    this.stopWinMusic();
  }

  private pickRandom<T extends { id: string }>(arr: T[], poolKey: string): T | null {
    if (arr.length === 0) return null;
    if (arr.length === 1) {
      this.lastPlayedByPool.set(poolKey, arr[0].id);
      return arr[0];
    }
    const lastId = this.lastPlayedByPool.get(poolKey);
    const candidates = lastId ? arr.filter((item) => item.id !== lastId) : arr;
    const pool = candidates.length > 0 ? candidates : arr;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    this.lastPlayedByPool.set(poolKey, chosen.id);
    return chosen;
  }

  private pickRandomIndex(length: number, poolKey: string): number {
    if (length <= 1) return 0;
    const last = this.lastSynthByPool.get(poolKey);
    let idx = Math.floor(Math.random() * length);
    if (last !== undefined && idx === last) {
      idx = (idx + 1 + Math.floor(Math.random() * (length - 1))) % length;
    }
    this.lastSynthByPool.set(poolKey, idx);
    return idx;
  }

  public playStrikerClack(): void {
    if (this.prefs.muted || !this.prefs.playBuiltInFallback) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.06);

    gain.gain.setValueAtTime(0.35 * this.prefs.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(this.getOutNode(ctx));
    osc.start(now);
    osc.stop(now + 0.07);
  }

  private playSynthMockCheer(): void {
    if (this.prefs.muted || !this.prefs.playBuiltInFallback) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const riffs = [
      {
        notes: [523.25, 659.25, 783.99, 1046.5, 880, 1046.5],
        times: [0, 0.08, 0.16, 0.25, 0.36, 0.45],
      },
      {
        notes: [587.33, 698.46, 880, 1174.66, 987.77, 1174.66],
        times: [0, 0.07, 0.15, 0.24, 0.34, 0.43],
      },
      {
        notes: [659.25, 783.99, 987.77, 880, 1046.5, 1318.51],
        times: [0, 0.08, 0.17, 0.26, 0.35, 0.44],
      },
    ];
    const riff = riffs[this.pickRandomIndex(riffs.length, 'synth_mock')];

    const now = ctx.currentTime;
    riff.notes.forEach((freq, i) => {
      const t = now + riff.times[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22 * this.prefs.volume, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      osc.connect(gain);
      gain.connect(this.getOutNode(ctx));
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  private playSynthCryWah(): void {
    if (this.prefs.muted || !this.prefs.playBuiltInFallback) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const variants = [
      [
        { f1: 392, f2: 370, start: 0, dur: 0.22 },
        { f1: 370, f2: 349, start: 0.24, dur: 0.22 },
        { f1: 349, f2: 245, start: 0.48, dur: 0.58 },
      ],
      [
        { f1: 440, f2: 415, start: 0, dur: 0.2 },
        { f1: 415, f2: 370, start: 0.22, dur: 0.2 },
        { f1: 370, f2: 220, start: 0.44, dur: 0.62 },
      ],
      [
        { f1: 349, f2: 311, start: 0, dur: 0.24 },
        { f1: 311, f2: 277, start: 0.26, dur: 0.24 },
        { f1: 277, f2: 196, start: 0.52, dur: 0.56 },
      ],
    ];
    const steps = variants[this.pickRandomIndex(variants.length, 'synth_cry')];

    const now = ctx.currentTime;
    steps.forEach((s) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(s.f1, now + s.start);
      osc.frequency.linearRampToValueAtTime(s.f2, now + s.start + s.dur);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now + s.start);

      gain.gain.setValueAtTime(0.001, now + s.start);
      gain.gain.linearRampToValueAtTime(0.14 * this.prefs.volume, now + s.start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + s.start + s.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getOutNode(ctx));
      osc.start(now + s.start);
      osc.stop(now + s.start + s.dur + 0.02);
    });
  }

  public async playScoreReaction(
    scoringTeam: TeamId,
    callbacks?: ScoreReactionCallbacks
  ): Promise<void> {
    this.stopEffectsOnly();
    const seqId = this.reactionSeqId;

    callbacks?.onMockStart?.();

    if (!this.prefs.muted) {
      this.getCtx();
      this.playStrikerClack();
    }

    const records: CustomSoundRecord[] = await getAllCustomSoundRecords();
    if (seqId !== this.reactionSeqId) return;

    const mockPool = records.filter((r) => r.category === 'mock_any');
    const cryPool = records.filter((r) => r.category === 'cry');

    const chosenMock = this.pickRandom(mockPool, `mock_${scoringTeam}`);
    const chosenCry = this.pickRandom(cryPool, 'cry');

    const startCryPhase = () => {
      if (seqId !== this.reactionSeqId) return;
      callbacks?.onCryStart?.();

      if (this.prefs.muted) {
        this.cryTimeoutTimer = window.setTimeout(() => {
          if (seqId === this.reactionSeqId) {
            callbacks?.onComplete?.();
          }
        }, 1600);
        return;
      }

      if (chosenCry) {
        this.playBlob(chosenCry.blob, false, false, () => {
          if (seqId === this.reactionSeqId) {
            callbacks?.onComplete?.();
          }
        });
      } else if (this.prefs.playBuiltInFallback) {
        this.playSynthCryWah();
        this.cryTimeoutTimer = window.setTimeout(() => {
          if (seqId === this.reactionSeqId) {
            callbacks?.onComplete?.();
          }
        }, 1350);
      } else {
        this.cryTimeoutTimer = window.setTimeout(() => {
          if (seqId === this.reactionSeqId) {
            callbacks?.onComplete?.();
          }
        }, 1400);
      }
    };

    if (this.prefs.muted) {
      this.cryTimeoutTimer = window.setTimeout(startCryPhase, 1600);
      return;
    }

    if (chosenMock) {
      this.playBlob(chosenMock.blob, false, false, () => {
        if (seqId !== this.reactionSeqId) return;
        this.cryTimeoutTimer = window.setTimeout(startCryPhase, 160);
      });
    } else if (this.prefs.playBuiltInFallback) {
      this.playSynthMockCheer();
      this.cryTimeoutTimer = window.setTimeout(startCryPhase, 850);
    } else {
      this.cryTimeoutTimer = window.setTimeout(startCryPhase, 1200);
    }
  }

  public async playTaunt(
    specificSoundId?: string,
    onComplete?: () => void
  ): Promise<void> {
    this.stopEffectsOnly();
    const seqId = this.reactionSeqId;
    const finishIfCurrent = () => {
      if (seqId === this.reactionSeqId) {
        onComplete?.();
      }
    };

    if (this.prefs.muted) {
      this.cryTimeoutTimer = window.setTimeout(finishIfCurrent, 1500);
      return;
    }

    if (specificSoundId) {
      const blob = await getCustomSoundBlob(specificSoundId);
      if (seqId !== this.reactionSeqId) return;
      if (blob) {
        this.playBlob(blob, false, false, finishIfCurrent);
        return;
      }
    }

    const records = await getAllCustomSoundRecords();
    if (seqId !== this.reactionSeqId) return;
    const tauntPool = records.filter((r) => r.category === 'mock_any');
    const chosen = this.pickRandom(tauntPool, 'taunt');
    if (chosen) {
      this.playBlob(chosen.blob, false, false, finishIfCurrent);
    } else if (this.prefs.playBuiltInFallback) {
      this.playSynthMockCheer();
      this.cryTimeoutTimer = window.setTimeout(finishIfCurrent, 1000);
    } else {
      this.cryTimeoutTimer = window.setTimeout(finishIfCurrent, 1200);
    }
  }

  public async playWinAttanMusic(): Promise<void> {
    this.stopEffectsOnly();
    if (this.attanLoopTimer !== null) {
      window.clearInterval(this.attanLoopTimer);
      this.attanLoopTimer = null;
    }
    if (this.winAudioEl) {
      this.winAudioEl.pause();
      this.winAudioEl.currentTime = 0;
      this.activeAudios.delete(this.winAudioEl);
      this.winAudioEl = null;
    }
    this.winSessionWanted = true;
    if (this.prefs.muted) {
      this.winSessionActive = false;
      return;
    }
    this.winSessionActive = true;
    this.getCtx();

    const records = await getAllCustomSoundRecords();
    if (!this.winSessionWanted || !this.winSessionActive || this.prefs.muted) return;
    const winTracks = records.filter((r) => r.category === 'win_music');

    if (winTracks.length > 0) {
      const playNextRandomWinTrack = () => {
        if (!this.winSessionActive || !this.winSessionWanted || this.prefs.muted) return;
        const chosen = this.pickRandom(winTracks, 'win_music');
        if (!chosen) return;
        // Loop if only 1 track; otherwise play once and randomly shuffle to the next song when done
        const shouldLoop = winTracks.length === 1;
        this.playBlob(chosen.blob, shouldLoop, true, () => {
          if (this.winSessionActive && this.winSessionWanted && !this.prefs.muted) {
            playNextRandomWinTrack();
          }
        });
      };
      playNextRandomWinTrack();
      return;
    }

    if (!this.prefs.playBuiltInFallback) return;

    // Built-in energetic celebratory Dhol + Rubab rhythm with random melodic variations
    const melodies = [
      [587.33, 659.25, 698.46, 880.0, 783.99, 698.46, 659.25, 587.33],
      [659.25, 783.99, 880.0, 1046.5, 880.0, 783.99, 698.46, 659.25],
      [587.33, 739.99, 880.0, 987.77, 1174.66, 987.77, 880.0, 739.99],
    ];

    const playAttanBar = () => {
      if (!this.winSessionActive || this.prefs.muted) return;
      const ctx = this.getCtx();
      if (!ctx) return;

      const now = ctx.currentTime;
      const vol = this.prefs.volume;

      const beats = [
        { t: 0.0, bass: true, slap: false },
        { t: 0.22, bass: false, slap: true },
        { t: 0.38, bass: true, slap: false },
        { t: 0.56, bass: false, slap: true },
        { t: 0.72, bass: true, slap: false },
        { t: 0.94, bass: false, slap: true },
        { t: 1.1, bass: true, slap: true },
        { t: 1.28, bass: false, slap: true },
      ];

      beats.forEach((b) => {
        const start = now + b.t;
        if (b.bass) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(140, start);
          osc.frequency.exponentialRampToValueAtTime(52, start + 0.14);
          g.gain.setValueAtTime(0.36 * vol, start);
          g.gain.exponentialRampToValueAtTime(0.001, start + 0.16);
          osc.connect(g);
          g.connect(this.getOutNode(ctx));
          osc.start(start);
          osc.stop(start + 0.17);
        }
        if (b.slap) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(420, start);
          osc.frequency.exponentialRampToValueAtTime(170, start + 0.07);
          g.gain.setValueAtTime(0.2 * vol, start);
          g.gain.exponentialRampToValueAtTime(0.001, start + 0.08);
          osc.connect(g);
          g.connect(this.getOutNode(ctx));
          osc.start(start);
          osc.stop(start + 0.09);
        }
      });

      const chosenMelody = melodies[this.pickRandomIndex(melodies.length, 'synth_win')];
      chosenMelody.forEach((freq, idx) => {
        const start = now + beats[idx].t;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.14 * vol, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
        osc.connect(g);
        g.connect(this.getOutNode(ctx));
        osc.start(start);
        osc.stop(start + 0.19);
      });
    };

    playAttanBar();
    this.attanLoopTimer = window.setInterval(playAttanBar, 1460);
  }
}

export const soundEngine = new SoundEngine();
