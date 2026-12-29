import * as Tone from 'tone';
import PlaybackService from '../PlaybackService';

let service: PlaybackService;

beforeEach(() => {
  const transport = Tone.getTransport();
  transport.seconds = 0;
  Object.defineProperty(transport, 'state', {
    value: 'stopped',
    writable: true,
    configurable: true,
  });
  vi.mocked(transport.start).mockClear();
  vi.mocked(transport.stop).mockClear();
  vi.mocked(transport.pause).mockClear();
  service = new PlaybackService(transport);
});

describe('PlaybackService', () => {
  describe('initial state', () => {
    it('starts in stopped state', () => {
      expect(service.playbackState).toBe('stopped');
    });

    it('has transportTime at 0', () => {
      expect(service.transportTime).toBe(0);
    });

    it('has totalTime at 0', () => {
      expect(service.totalTime).toBe(0);
    });

    it('reports isPlaying as false', () => {
      expect(service.isPlaying).toBe(false);
    });
  });

  describe('play', () => {
    it('transitions from stopped to playing', () => {
      service.play();

      expect(service.playbackState).toBe('playing');
      expect(service.isPlaying).toBe(true);
    });

    it('calls transport.start()', () => {
      service.play();

      expect(Tone.getTransport().start).toHaveBeenCalledTimes(1);
      // At once, so that no work of the page comes in between.
      expect(Tone.getTransport().emit).toHaveBeenCalledWith('start', 0.05, 0);
    });

    it('is a no-op when already playing', () => {
      service.play();
      vi.mocked(Tone.getTransport().start).mockClear();

      service.play();

      expect(Tone.getTransport().start).not.toHaveBeenCalled();
    });

    it('skips transport.start() when transport is already started', () => {
      // Simulate RecordingService having already started the transport
      // (e.g. via startOverdubRecording) before play() is called.
      (Tone.getTransport() as unknown as { state: string }).state = 'started';

      service.play();

      expect(service.isPlaying).toBe(true);
      expect(Tone.getTransport().start).not.toHaveBeenCalled();
    });

    it('transitions from paused to playing', () => {
      service.play();
      service.pause();

      service.play();

      expect(service.playbackState).toBe('playing');
    });

    it('rewinds when playing from end of timeline', () => {
      service.setTransportTime(10.0);
      service.setTotalTime(10.0);

      service.play();

      expect(service.transportTime).toBe(0);
      expect(Tone.getTransport().seconds).toBe(0);
      expect(service.isPlaying).toBe(true);
    });

    it('handles end-of-playback comparison with toFixed(1) rounding', () => {
      service.setTransportTime(10.04);
      service.setTotalTime(10.0);

      service.play();

      expect(service.transportTime).toBe(0);
      expect(service.isPlaying).toBe(true);
    });

    it('does not restart when not quite at end of playback', () => {
      service.setTransportTime(9.8);
      service.setTotalTime(10.0);

      service.play();

      expect(service.transportTime).toBe(9.8);
      expect(service.isPlaying).toBe(true);
    });
  });

  describe('pause', () => {
    it('transitions from playing to paused', () => {
      service.play();

      service.pause();

      expect(service.playbackState).toBe('paused');
      expect(service.isPaused()).toBe(true);
    });

    it('calls transport.pause()', () => {
      service.play();

      service.pause();

      expect(Tone.getTransport().pause).toHaveBeenCalledTimes(1);
    });

    it('is a no-op when stopped', () => {
      service.pause();

      expect(service.playbackState).toBe('stopped');
    });

    it('is a no-op when already paused', () => {
      service.play();
      service.pause();
      vi.mocked(Tone.getTransport().pause).mockClear();

      service.pause();

      expect(Tone.getTransport().pause).not.toHaveBeenCalled();
    });
  });

  describe('auto-stop at end of timeline', () => {
    it('stops playback when transport time reaches the end', () => {
      service.setTotalTime(10.0);
      service.play();

      service.setTransportTime(10.0);

      expect(service.playbackState).toBe('stopped');
      expect(service.isPlaying).toBe(false);
    });

    it('preserves transport time at the end position', () => {
      service.setTotalTime(10.0);
      service.play();

      service.setTransportTime(10.0);

      expect(service.transportTime).toBe(10.0);
    });

    it('pauses the transport engine to preserve position', () => {
      service.setTotalTime(10.0);
      service.play();
      vi.mocked(Tone.getTransport().pause).mockClear();

      service.setTransportTime(10.0);

      expect(Tone.getTransport().pause).toHaveBeenCalledTimes(1);
      expect(Tone.getTransport().stop).not.toHaveBeenCalled();
    });

    it('does not auto-stop when not playing', () => {
      service.setTotalTime(10.0);

      service.setTransportTime(10.0);

      expect(service.playbackState).toBe('stopped');
      expect(Tone.getTransport().pause).not.toHaveBeenCalled();
    });

    it('handles toFixed(1) rounding at end of timeline', () => {
      service.setTotalTime(10.0);
      service.play();

      service.setTransportTime(10.04);

      expect(service.playbackState).toBe('stopped');
      expect(service.transportTime).toBe(10.04);
    });

    // A toFixed(1)-string comparison can miss the end when a frame steps
    // over the rounding bucket (10.06 rounds to "10.1", never equal to
    // "10.0"). Sweeping small overshoots past a non-round totalTime confirms
    // the raw numeric comparison catches all of them.
    it.each([0.01, 0.02, 0.04, 0.06, 0.09])(
      'stops for a %s s frame-step overshoot past a non-round totalTime',
      (overshoot) => {
        service.setTotalTime(10.03);
        service.play();

        service.setTransportTime(10.03 + overshoot);

        expect(service.playbackState).toBe('stopped');
      },
    );
  });

  describe('stop', () => {
    it('transitions from playing to stopped', () => {
      service.play();

      service.stop();

      expect(service.playbackState).toBe('stopped');
      expect(service.isStopped()).toBe(true);
    });

    it('calls transport.stop()', () => {
      service.play();

      service.stop();

      expect(Tone.getTransport().stop).toHaveBeenCalledTimes(1);
    });

    it('transitions from paused to stopped', () => {
      service.play();
      service.pause();

      service.stop();

      expect(service.playbackState).toBe('stopped');
    });

    it('is a no-op when already stopped', () => {
      service.stop();

      expect(Tone.getTransport().stop).not.toHaveBeenCalled();
    });
  });

  describe('togglePlayback', () => {
    it('starts playback when stopped', () => {
      service.togglePlayback();

      expect(service.isPlaying).toBe(true);
    });

    it('pauses playback when playing', () => {
      service.play();

      service.togglePlayback();

      expect(service.isPlaying).toBe(false);
      expect(service.playbackState).toBe('paused');
    });

    it('restarts from beginning when at end of playback', () => {
      service.setTransportTime(10.0);
      service.setTotalTime(10.0);

      service.togglePlayback();

      expect(service.isPlaying).toBe(true);
      expect(service.transportTime).toBe(0);
    });
  });

  describe('rewind', () => {
    it('stops playback and rewinds to beginning', () => {
      service.play();
      service.setTransportTime(5.0);

      service.rewind();

      expect(service.isPlaying).toBe(false);
      expect(service.playbackState).toBe('stopped');
      expect(service.transportTime).toBe(0);
      expect(Tone.getTransport().seconds).toBe(0);
    });
  });

  describe('seekTo', () => {
    it('updates both transportTime signal and engine time', () => {
      service.seekTo(5.0);

      expect(service.transportTime).toBe(5.0);
      expect(Tone.getTransport().seconds).toBe(5.0);
    });
  });

  describe('getEngineTime / setEngineTime', () => {
    it('reads from transport', () => {
      Tone.getTransport().seconds = 42;

      expect(service.getEngineTime()).toBe(42);
    });

    // Tone adds up fractions, so a stopped transport can read just below zero.
    // A recording would start there.
    it('is never negative', () => {
      Tone.getTransport().seconds = -4.440892098500626e-16;

      expect(service.getEngineTime()).toBe(0);
      expect(service.getHeardTime()).toBe(0);
    });

    it('writes to transport', () => {
      service.setEngineTime(10);

      expect(Tone.getTransport().seconds).toBe(10);
    });
  });

  describe('reset', () => {
    it('resets all state to defaults', () => {
      service.play();
      service.setTransportTime(99);
      service.setTotalTime(120);

      service.reset();

      expect(service.playbackState).toBe('stopped');
      expect(service.transportTime).toBe(0);
      expect(service.totalTime).toBe(0);
      expect(service.commandEpoch).toBe(0);
    });
  });

  describe('commandEpoch', () => {
    it('starts at 0', () => {
      expect(service.commandEpoch).toBe(0);
    });

    it.each([
      ['play', () => service.play()],
      ['togglePlayback', () => service.togglePlayback()],
      ['rewind', () => service.rewind()],
      ['seekTo', () => service.seekTo(5.0)],
    ])('bumps the epoch exactly once on %s from stopped', (_name, command) => {
      const before = service.commandEpoch;

      command();

      expect(service.commandEpoch).toBe(before + 1);
    });

    it.each([
      ['pause', () => service.pause()],
      ['stop', () => service.stop()],
    ])('bumps the epoch exactly once on %s from playing', (_name, command) => {
      service.play();
      const before = service.commandEpoch;

      command();

      expect(service.commandEpoch).toBe(before + 1);
    });

    it('does not bump the epoch on setTransportTime', () => {
      const before = service.commandEpoch;

      service.setTransportTime(1.0);

      expect(service.commandEpoch).toBe(before);
    });

    it('does not bump the epoch when auto-stopping at end of timeline', () => {
      service.setTotalTime(10.0);
      service.play();
      const before = service.commandEpoch;

      service.setTransportTime(10.0);

      expect(service.playbackState).toBe('stopped');
      expect(service.commandEpoch).toBe(before);
    });

    // play()/pause()/stop() are also called as incidental cleanup by other
    // services (e.g. RecordingService's count-in cancellation, overdub
    // lifecycle) where playback may already be in the target state — bumping
    // on those no-ops would spuriously cancel an unrelated armed follow-up
    // (issue #475 review).
    it.each([
      [
        'play while already playing',
        () => service.play(),
        () => service.play(),
      ],
      ['pause while already stopped', () => {}, () => service.pause()],
      ['stop while already stopped', () => {}, () => service.stop()],
    ])(
      'does not bump the epoch for a no-op call: %s',
      (_name, setup, command) => {
        setup();
        const before = service.commandEpoch;

        command();

        expect(service.commandEpoch).toBe(before);
      },
    );
  });

  // Spec 010, milestone 3: the beam has to strike when the ear hears it.
  describe('getHeardTime', () => {
    const DELAY = 0.07;
    let delay: number;

    beforeEach(() => {
      delay = DELAY;
      service = new PlaybackService(Tone.getTransport(), () => delay);
      service.setTotalTime(60);
    });

    it('trails the engine by the output delay while playing', () => {
      service.play();
      Tone.getTransport().seconds = 5;

      expect(service.getHeardTime()).toBeCloseTo(5 - DELAY);
    });

    it('follows the delay when the browser revises it', () => {
      service.play();
      Tone.getTransport().seconds = 5;
      delay = 0.2;

      expect(service.getHeardTime()).toBeCloseTo(4.8);
    });

    it('is where a pause stays, so nothing is skipped unheard', () => {
      service.play();
      Tone.getTransport().seconds = 5;
      service.setTransportTime(5);
      service.pause();

      expect(Tone.getTransport().seconds).toBeCloseTo(5 - DELAY);
      expect(service.transportTime).toBeCloseTo(5 - DELAY);
      expect(service.getHeardTime()).toBeCloseTo(5 - DELAY);
    });

    it('is the position itself while stopped or paused', () => {
      service.seekTo(5);
      expect(service.getHeardTime()).toBe(5);

      service.play();
      service.pause();
      Tone.getTransport().seconds = 6;
      expect(service.getHeardTime()).toBe(6);
    });

    it('never goes back behind the point where playback began', () => {
      service.seekTo(5);
      service.play();
      Tone.getTransport().seconds = 5.02;

      expect(service.getHeardTime()).toBe(5);
    });

    // The transport of a take starts a moment before `play` is called.
    it('is never later than the position, so a take ends where it began', () => {
      Tone.getTransport().seconds = 0.003;
      service.play();
      Tone.getTransport().seconds = 0;
      service.pause();

      expect(Tone.getTransport().seconds).toBe(0);
      expect(service.transportTime).toBe(0);
    });

    it('starts from the new position after a seek during playback', () => {
      service.play();
      Tone.getTransport().seconds = 5;
      service.seekTo(2);
      Tone.getTransport().seconds = 2.01;

      expect(service.getHeardTime()).toBe(2);
    });
  });

  describe('loop', () => {
    const DELAY_S = 0.2;
    const transport = Tone.getTransport();
    const goBack = () => {
      for (const [name, listener] of vi.mocked(transport.on).mock.calls) {
        if (name === 'loopStart') (listener as () => void)();
      }
    };

    beforeEach(() => {
      service = new PlaybackService(transport, () => DELAY_S);
      service.setTotalTime(20);
      service.seekTo(5);
      service.play();
      service.setLoop({ start: 4, end: 8 });
    });

    it('is played by the transport until it is taken back', () => {
      expect(transport).toMatchObject({ loop: true, loopStart: 4, loopEnd: 8 });
      expect(transport.seconds).toBe(5);
      service.setLoop(null);
      expect(transport.loop).toBe(false);
    });

    it('never reads a position that is behind its end', () => {
      transport.seconds = 8.03;
      expect(service.getEngineTime()).toBeCloseTo(4.03);
    });

    it('hears its end while its start is on the way to the speaker', () => {
      transport.seconds = 7.9;
      expect(service.getHeardTime()).toBeCloseTo(7.7);
      transport.seconds = 4.05;
      goBack();
      expect(service.getHeardTime()).toBeCloseTo(7.85);
      transport.seconds = 4.3;
      expect(service.getHeardTime()).toBeCloseTo(4.1);
    });

    it('begins at its start when another one is set elsewhere', () => {
      service.setLoop({ start: 10, end: 12 });
      expect(transport.seconds).toBe(10);
      expect(service.isLooping).toBe(true);
    });

    it('ends with a seek to somewhere else', () => {
      service.seekTo(6);
      expect(service.isLooping).toBe(true);
      service.seekTo(9);
      expect(service.isLooping).toBe(false);
      expect(transport.seconds).toBe(9);
    });
  });
});
