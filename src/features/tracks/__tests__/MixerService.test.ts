import { vi } from 'vitest';
import * as Tone from 'tone';
import { STEREO_GAIN_DB } from '../channelVolume';
import EffectsChain from '../EffectsChain';
import MixerService, { AudioChannel } from '../MixerService';
import type TrackPlayer from '../TrackPlayer';

function makeChainEndpoint(): Tone.ToneAudioNode {
  return {
    connect: vi.fn().mockReturnThis(),
    disconnect: vi.fn().mockReturnThis(),
    chain: vi.fn().mockReturnThis(),
    dispose: vi.fn(),
  } as unknown as Tone.ToneAudioNode;
}

function makeEffectsChain(): EffectsChain {
  return new EffectsChain(makeChainEndpoint(), makeChainEndpoint());
}

let mixer: MixerService;

beforeEach(() => {
  mixer = new MixerService();
});

describe('createChannel', () => {
  it('keeps both sides of a stereo file', () => {
    mixer.createChannel('track-1', {} as AudioBuffer);

    expect(Tone.Channel).toHaveBeenCalledWith({ channelCount: 2 });
  });

  it('starts player at given transport time and audio offset', () => {
    mixer.createChannel('track-1', {} as AudioBuffer, 0, 5.0, 0.03);

    const playerInstance = vi.mocked(Tone.Player).mock.results[0].value;
    expect(playerInstance.start).toHaveBeenCalledWith(5.0, 0.03);
  });

  it('defaults startTime and audioOffset to 0', () => {
    mixer.createChannel('track-1', {} as AudioBuffer, 0);

    const playerInstance = vi.mocked(Tone.Player).mock.results[0].value;
    expect(playerInstance.start).toHaveBeenCalledWith(0, 0);
  });
});

describe('retrieveChannel', () => {
  it('returns the created channel', () => {
    mixer.createChannel('track-1', {} as AudioBuffer);

    const channel = mixer.retrieveChannel('track-1');

    expect(channel).toBeDefined();
    expect(channel?.id).toBe('track-1');
  });

  it('returns undefined for unknown track ID', () => {
    expect(mixer.retrieveChannel('nonexistent')).toBeUndefined();
  });
});

describe('deleteChannel', () => {
  it('removes the channel and disposes it', () => {
    mixer.createChannel('track-1', {} as AudioBuffer);
    const channel = mixer.retrieveChannel('track-1')!;
    const disposeSpy = vi.spyOn(channel, 'dispose');

    mixer.deleteChannel('track-1');

    expect(disposeSpy).toHaveBeenCalled();
    expect(mixer.retrieveChannel('track-1')).toBeUndefined();
  });

  it('does nothing when deleting unknown track ID', () => {
    // Should not throw
    mixer.deleteChannel('nonexistent');
  });
});

describe('getMutedChannels', () => {
  it('returns empty array when no channels exist', () => {
    expect(mixer.getMutedChannels()).toEqual([]);
  });

  it('returns IDs of explicitly muted channels', () => {
    mixer.createChannel('track-1', {} as AudioBuffer);
    mixer.createChannel('track-2', {} as AudioBuffer);

    const ch1 = mixer.retrieveChannel('track-1')!;
    ch1.mute = true;

    expect(mixer.getMutedChannels()).toEqual(['track-1']);
  });

  it('mutes non-solo channels when any channel is solo', () => {
    mixer.createChannel('track-1', {} as AudioBuffer);
    mixer.createChannel('track-2', {} as AudioBuffer);
    mixer.createChannel('track-3', {} as AudioBuffer);

    const ch2 = mixer.retrieveChannel('track-2')!;
    ch2.solo = true;

    const muted = mixer.getMutedChannels();
    expect(muted).toContain('track-1');
    expect(muted).toContain('track-3');
    expect(muted).not.toContain('track-2');
  });

  it('includes muted solo channels as muted', () => {
    mixer.createChannel('track-1', {} as AudioBuffer);
    mixer.createChannel('track-2', {} as AudioBuffer);

    const ch1 = mixer.retrieveChannel('track-1')!;
    ch1.solo = true;
    ch1.mute = true;

    const muted = mixer.getMutedChannels();
    // track-1 is muted (explicit mute overrides solo)
    expect(muted).toContain('track-1');
    // track-2 is muted (not solo, while solo channels exist)
    expect(muted).toContain('track-2');
  });

  it('returns no muted channels when all are unmuted and none solo', () => {
    mixer.createChannel('track-1', {} as AudioBuffer);
    mixer.createChannel('track-2', {} as AudioBuffer);

    expect(mixer.getMutedChannels()).toEqual([]);
  });
});

describe('AudioChannel', () => {
  let toneChannel: Tone.Channel;
  let audioChannel: AudioChannel;
  let player: TrackPlayer;

  beforeEach(() => {
    player = {
      dispose: vi.fn(),
      setSound: vi.fn(),
    } as unknown as TrackPlayer;
    toneChannel = {
      mute: false,
      solo: false,
      volume: { rampTo: vi.fn() },
      dispose: vi.fn(),
    } as unknown as Tone.Channel;
    audioChannel = new AudioChannel(
      'ch-1',
      player,
      toneChannel,
      makeEffectsChain(),
    );
  });

  it('exposes the channel id', () => {
    expect(audioChannel.id).toBe('ch-1');
  });

  describe('mute', () => {
    it('gets mute state from Tone.Channel', () => {
      toneChannel.mute = true;
      expect(audioChannel.mute).toBe(true);
    });

    it('sets mute state on Tone.Channel', () => {
      audioChannel.mute = true;
      expect(toneChannel.mute).toBe(true);
    });
  });

  describe('solo', () => {
    it('gets solo state from Tone.Channel', () => {
      toneChannel.solo = true;
      expect(audioChannel.solo).toBe(true);
    });

    it('sets solo state on Tone.Channel', () => {
      audioChannel.solo = true;
      expect(toneChannel.solo).toBe(true);
    });
  });

  describe('volume', () => {
    it('ramps volume to decibel value', () => {
      audioChannel.volume = 100;

      expect(toneChannel.volume.rampTo).toHaveBeenCalledWith(
        expect.any(Number),
        0.1,
      );
    });

    it('converts percentage to decibels correctly', () => {
      // volume=100 → 20 * Math.log((100+1)/101) = 20 * Math.log(1) = 0 dB, before the stereo gain
      audioChannel.volume = 100;
      expect(toneChannel.volume.rampTo).toHaveBeenCalledWith(
        STEREO_GAIN_DB,
        0.1,
      );
    });

    it('converts minimum volume to a negative dB value', () => {
      audioChannel.volume = 0;
      const expectedDb = 20 * Math.log(1 / 101);
      expect(toneChannel.volume.rampTo).toHaveBeenCalledWith(
        expectedDb + STEREO_GAIN_DB,
        0.1,
      );
    });

    it('converts mid-range volume correctly', () => {
      audioChannel.volume = 50;
      const expectedDb = 20 * Math.log(51 / 101);
      expect(toneChannel.volume.rampTo).toHaveBeenCalledWith(
        expectedDb + STEREO_GAIN_DB,
        0.1,
      );
    });
  });

  describe('normalization gain', () => {
    it('adds normalization gain to slider dB at full volume', () => {
      const normGainDb = 6;
      const normalized = new AudioChannel(
        'ch-norm',
        player,
        toneChannel,
        makeEffectsChain(),
        normGainDb,
      );

      normalized.volume = 100;

      // slider dB at 100 = 0, so total = 0 + 6, and the stereo gain
      expect(toneChannel.volume.rampTo).toHaveBeenCalledWith(
        normGainDb + STEREO_GAIN_DB,
        0.1,
      );
    });

    it('adds normalization gain to slider dB at mid volume', () => {
      const normGainDb = 12;
      const normalized = new AudioChannel(
        'ch-norm',
        player,
        toneChannel,
        makeEffectsChain(),
        normGainDb,
      );

      normalized.volume = 50;

      const sliderDb = 20 * Math.log(51 / 101);
      expect(toneChannel.volume.rampTo).toHaveBeenCalledWith(
        sliderDb + normGainDb + STEREO_GAIN_DB,
        0.1,
      );
    });

    it('defaults normalization gain to 0 when not provided', () => {
      const channel = new AudioChannel(
        'ch-default',
        player,
        toneChannel,
        makeEffectsChain(),
      );

      channel.volume = 100;

      // 0 dB slider + 0 dB normalization
      expect(toneChannel.volume.rampTo).toHaveBeenCalledWith(
        STEREO_GAIN_DB,
        0.1,
      );
    });
  });

  describe('dim gain', () => {
    it('applies the dim offset to the current volume', () => {
      audioChannel.volume = 100;
      audioChannel.setDimGainDb(-12);

      expect(toneChannel.volume.rampTo).toHaveBeenLastCalledWith(
        STEREO_GAIN_DB - 12,
        0.1,
      );
    });

    it('restores the undimmed volume when cleared', () => {
      audioChannel.volume = 100;
      audioChannel.setDimGainDb(-12);
      audioChannel.setDimGainDb(0);

      expect(toneChannel.volume.rampTo).toHaveBeenLastCalledWith(
        STEREO_GAIN_DB,
        0.1,
      );
    });

    it('includes the dim in later volume writes', () => {
      audioChannel.setDimGainDb(-12);
      audioChannel.volume = 100;

      expect(toneChannel.volume.rampTo).toHaveBeenLastCalledWith(
        STEREO_GAIN_DB - 12,
        0.1,
      );
    });

    it('snaps volume writes without ramping while the channel is muted', () => {
      toneChannel.mute = true;

      audioChannel.volume = 100;
      audioChannel.setDimGainDb(-12);

      // A muted channel is silent — the write must land instantly so the
      // dim is fully in place before any mute bypass releases.
      expect(toneChannel.volume.rampTo).not.toHaveBeenCalled();
      expect(toneChannel.volume.value).toBe(STEREO_GAIN_DB - 12);
    });

    it('composes with normalization gain', () => {
      const normalized = new AudioChannel(
        'ch-norm',
        player,
        toneChannel,
        makeEffectsChain(),
        6,
      );

      normalized.volume = 100;
      normalized.setDimGainDb(-12);

      // slider 0 dB + 6 dB normalization − 12 dB dim, and the stereo gain
      expect(toneChannel.volume.rampTo).toHaveBeenLastCalledWith(
        expect.closeTo(STEREO_GAIN_DB - 6),
        0.1,
      );
    });
  });

  describe('dispose', () => {
    it('disposes the underlying Tone.Channel', () => {
      audioChannel.dispose();
      expect(toneChannel.dispose).toHaveBeenCalled();
    });

    it('disposes the player, which else stays on the transport', () => {
      audioChannel.dispose();
      expect(player.dispose).toHaveBeenCalled();
    });
  });
});
