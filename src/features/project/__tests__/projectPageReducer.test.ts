import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFECT_AMOUNTS } from '../../tracks/EffectsChain';
import {
  ADD_TRACK,
  COLOR_PALETTE,
  DELETE_TRACK,
  MOVE_TRACK,
  RENAME_PROJECT,
  RESTORE_TRACK,
  SET_INITIAL_VOLUME,
  SET_TRACK_DURATION,
  SET_INSTRUMENT,
  SET_TRACK_TEMPO,
  SET_TRACK_ECHO_SYNC,
  SET_TRACK_EFFECT,
  SET_TRACK_VOLUME,
  SET_TRACK_MUTE_SOLO,
  ProjectAction,
  projectReducer,
  ProjectState,
  reverseProjectAction,
  Track,
} from '../projectPageReducer';

const createState = (tracks: Track[] = []): ProjectState => ({
  id: 'test-project-id',
  nextColorId: 0,
  nextIndex: tracks.length,
  title: 'Test Project',
  tracks,
});

const track1: Track = {
  trackId: 'track-1',
  color: COLOR_PALETTE[0],
  fileName: 'drums.wav',
  index: 0,
  startTime: 0,
};

const track2: Track = {
  trackId: 'track-2',
  color: COLOR_PALETTE[1],
  fileName: 'bass.wav',
  index: 1,
  startTime: 0,
};

const track3: Track = {
  trackId: 'track-3',
  color: COLOR_PALETTE[2],
  fileName: 'vocals.wav',
  index: 2,
  startTime: 0,
};

describe('projectReducer', () => {
  describe('DELETE_TRACK', () => {
    it('removes a track by id', () => {
      const state = createState([track1, track2, track3]);

      const result = projectReducer(state, [
        DELETE_TRACK,
        { trackId: 'track-2' },
      ]);

      expect(result.tracks).toHaveLength(2);
      expect(result.tracks.map((t) => t.trackId)).toEqual([
        'track-1',
        'track-3',
      ]);
    });

    it('re-indexes remaining tracks', () => {
      const state = createState([track1, track2, track3]);

      const result = projectReducer(state, [
        DELETE_TRACK,
        { trackId: 'track-1' },
      ]);

      expect(result.tracks[0].index).toBe(0);
      expect(result.tracks[1].index).toBe(1);
    });

    it('handles deleting the last track', () => {
      const state = createState([track1]);

      const result = projectReducer(state, [
        DELETE_TRACK,
        { trackId: 'track-1' },
      ]);

      expect(result.tracks).toHaveLength(0);
    });
  });

  describe('ADD_TRACK', () => {
    it('makes a complete record, with the volume it starts at', () => {
      const result = projectReducer(createState([track1]), [
        ADD_TRACK,
        { trackId: 'new', fileName: 'new.wav', duration: 9, volume: 40 },
      ]);

      expect(result.tracks[1]).toEqual({
        trackId: 'new',
        fileName: 'new.wav',
        color: COLOR_PALETTE[0],
        index: 1,
        startTime: 0,
        duration: 9,
        volume: 40,
        mute: false,
        solo: false,
        effects: DEFAULT_EFFECT_AMOUNTS,
      });
    });
  });

  describe('RESTORE_TRACK', () => {
    it('puts a track back where it was, without using up a colour', () => {
      const state = createState([track2, track3]);

      const result = projectReducer(state, [
        RESTORE_TRACK,
        { track: track1, position: 0 },
      ]);

      expect(result.tracks).toEqual([
        track1,
        { ...track2, index: 1 },
        { ...track3, index: 2 },
      ]);
      expect(result.nextColorId).toBe(state.nextColorId);
      expect(result.nextIndex).toBe(state.nextIndex);
    });
  });

  it('SET_TRACK_DURATION keeps the one that clips refer to', () => {
    const state = createState([
      { ...track1, duration: undefined },
      { ...track2, duration: 7 },
    ]);
    const result = [track1, track2].reduce(
      (current, { trackId }) =>
        projectReducer(current, [SET_TRACK_DURATION, { trackId, duration: 9 }]),
      state,
    );
    expect(result.tracks.map(({ duration }) => duration)).toEqual([9, 7]);
  });

  describe('SET_INITIAL_VOLUME', () => {
    it('fills in a missing volume but never replaces one', () => {
      const state = createState([track1, { ...track2, volume: 0 }]);

      const result = [track1, track2].reduce(
        (current, { trackId }) =>
          projectReducer(current, [
            SET_INITIAL_VOLUME,
            { trackId, volume: 40 },
          ]),
        state,
      );

      expect(result.tracks.map((track) => track.volume)).toEqual([40, 0]);
    });
  });
});

describe('reverseProjectAction', () => {
  it('reverses ADD_TRACK to DELETE_TRACK', () => {
    const state = createState([track1]);
    const action: ProjectAction = [
      ADD_TRACK,
      { trackId: 'track-1', fileName: 'drums.wav', duration: 9, volume: 100 },
    ];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([DELETE_TRACK, { trackId: 'track-1' }]);
  });

  it('reverses DELETE_TRACK to RESTORE_TRACK at its position', () => {
    const state = createState([track1, track2]);
    const action: ProjectAction = [DELETE_TRACK, { trackId: 'track-2' }];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([RESTORE_TRACK, { track: track2, position: 1 }]);
  });

  it('returns null for DELETE_TRACK when track not found', () => {
    const state = createState([track1]);
    const action: ProjectAction = [DELETE_TRACK, { trackId: 'nonexistent' }];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toBeNull();
  });

  it('reverses MOVE_TRACK by swapping indices', () => {
    const state = createState([track1, track2, track3]);
    const action: ProjectAction = [MOVE_TRACK, { fromIndex: 0, toIndex: 2 }];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([MOVE_TRACK, { fromIndex: 2, toIndex: 0 }]);
  });

  it('reverses RENAME_PROJECT to the previous title', () => {
    const state = createState();
    const action: ProjectAction = [RENAME_PROJECT, { title: 'New Title' }];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([RENAME_PROJECT, { title: 'Test Project' }]);
  });

  it('returns null for unknown actions', () => {
    const state = createState();
    const action = ['UNKNOWN_ACTION'] as unknown as ProjectAction;

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toBeNull();
  });

  it('reverses SET_TRACK_EFFECT to the previous amount', () => {
    const trackWithEffects: Track = {
      ...track1,
      effects: { crush: 0, space: 10, echo: 0, tone: 0 },
    };
    const state = createState([trackWithEffects]);
    const action: ProjectAction = [
      SET_TRACK_EFFECT,
      { trackId: 'track-1', effectId: 'space', amount: 90 },
    ];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([
      SET_TRACK_EFFECT,
      { trackId: 'track-1', effectId: 'space', amount: 10 },
    ]);
  });

  it('reverses SET_TRACK_EFFECT to bypass when the track had no prior amount', () => {
    const state = createState([track1]);
    const action: ProjectAction = [
      SET_TRACK_EFFECT,
      { trackId: 'track-1', effectId: 'echo', amount: 50 },
    ];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([
      SET_TRACK_EFFECT,
      { trackId: 'track-1', effectId: 'echo', amount: 0 },
    ]);
  });

  it('returns null for SET_TRACK_EFFECT when track not found', () => {
    const state = createState([track1]);
    const action: ProjectAction = [
      SET_TRACK_EFFECT,
      { trackId: 'nonexistent', effectId: 'space', amount: 50 },
    ];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toBeNull();
  });

  it('undo → redo round-trips through the undo reducer', () => {
    const trackWithEffects: Track = {
      ...track1,
      effects: { crush: 0, space: 10, echo: 0, tone: 0 },
    };
    const state = createState([trackWithEffects]);
    const action: ProjectAction = [
      SET_TRACK_EFFECT,
      { trackId: 'track-1', effectId: 'space', amount: 90 },
    ];

    const forward = projectReducer(state, action);
    expect(forward.tracks[0].effects!.space).toBe(90);

    const reverse = reverseProjectAction(state, action)!;
    const undone = projectReducer(forward, reverse);
    expect(undone.tracks[0].effects!.space).toBe(10);

    const redone = projectReducer(undone, action);
    expect(redone.tracks[0].effects!.space).toBe(90);
  });

  it('reverses SET_TRACK_VOLUME to the previous value', () => {
    const state = createState([{ ...track1, volume: 30 }]);
    const action: ProjectAction = [
      SET_TRACK_VOLUME,
      { trackId: 'track-1', volume: 80 },
    ];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([
      SET_TRACK_VOLUME,
      { trackId: 'track-1', volume: 30 },
    ]);
  });

  it('reverses SET_TRACK_VOLUME to the default when the track had no prior volume', () => {
    const state = createState([track1]);
    const action: ProjectAction = [
      SET_TRACK_VOLUME,
      { trackId: 'track-1', volume: 80 },
    ];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([
      SET_TRACK_VOLUME,
      { trackId: 'track-1', volume: 100 },
    ]);
  });

  it('returns null for SET_TRACK_VOLUME when track not found', () => {
    const state = createState([track1]);
    const action: ProjectAction = [
      SET_TRACK_VOLUME,
      { trackId: 'nonexistent', volume: 80 },
    ];

    expect(reverseProjectAction(state, action)).toBeNull();
  });

  it('reverses SET_TRACK_MUTE_SOLO to the previous values', () => {
    const state = createState([{ ...track1, mute: false, solo: true }]);
    const action: ProjectAction = [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'track-1', mute: true, solo: false },
    ];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([
      SET_TRACK_MUTE_SOLO,
      { trackId: 'track-1', mute: false, solo: true },
    ]);
  });

  it('reverses SET_TRACK_MUTE_SOLO to false/false when the track had no prior state', () => {
    const state = createState([track1]);
    const action: ProjectAction = [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'track-1', mute: true, solo: false },
    ];

    const reverse = reverseProjectAction(state, action);

    expect(reverse).toEqual([
      SET_TRACK_MUTE_SOLO,
      { trackId: 'track-1', mute: false, solo: false },
    ]);
  });

  it('returns null for SET_TRACK_MUTE_SOLO when track not found', () => {
    const state = createState([track1]);
    const action: ProjectAction = [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'nonexistent', mute: true, solo: false },
    ];

    expect(reverseProjectAction(state, action)).toBeNull();
  });

  it('undo → redo round-trips SET_TRACK_MUTE_SOLO through the undo reducer', () => {
    const state = createState([{ ...track1, mute: false, solo: false }]);
    const action: ProjectAction = [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'track-1', mute: true, solo: false },
    ];

    const forward = projectReducer(state, action);
    expect(forward.tracks[0].mute).toBe(true);

    const reverse = reverseProjectAction(state, action)!;
    const undone = projectReducer(forward, reverse);
    expect(undone.tracks[0].mute).toBe(false);
    expect(undone.tracks[0].solo).toBe(false);

    const redone = projectReducer(undone, action);
    expect(redone.tracks[0].mute).toBe(true);
  });

  // Regression test for the bug code review caught: cycling solo→mute
  // used to dispatch SET_TRACK_SOLO and SET_TRACK_MUTE separately, pushing
  // two undo-stack entries for one click — a single undo left the track at
  // mute=false/solo=false ("on") instead of back at solo=true. The
  // combined action makes one click's reverse land exactly on the
  // pre-click state in a single undo.
  it('a single undo fully reverses a solo→mute cycle click, landing back at solo (not an intermediate state)', () => {
    const state = createState([{ ...track1, mute: false, solo: true }]);
    // What useChannelControls.cycleState dispatches for the solo→mute leg.
    const action: ProjectAction = [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'track-1', mute: true, solo: false },
    ];

    const forward = projectReducer(state, action);
    expect(forward.tracks[0]).toMatchObject({ mute: true, solo: false });

    const reverse = reverseProjectAction(state, action)!;
    const undone = projectReducer(forward, reverse);

    expect(undone.tracks[0]).toMatchObject({ mute: false, solo: true });
  });
});

describe('SET_INSTRUMENT', () => {
  it('sets instrument on the matching track', () => {
    const state = createState([track1, track2]);

    const result = projectReducer(state, [
      SET_INSTRUMENT,
      { trackId: 'track-1', instrument: 'vocals' },
    ]);

    expect(result.tracks[0].instrument).toBe('vocals');
    expect(result.tracks[1].instrument).toBeUndefined();
  });

  it('does not mutate other tracks', () => {
    const state = createState([track1, track2, track3]);

    const result = projectReducer(state, [
      SET_INSTRUMENT,
      { trackId: 'track-2', instrument: 'drums' },
    ]);

    expect(result.tracks[1].instrument).toBe('drums');
    expect(result.tracks[0]).toEqual(track1);
    expect(result.tracks[2]).toEqual(track3);
  });
});

describe('SET_TRACK_TEMPO', () => {
  const tempo = { bpm: 119.84, confidence: 3.77 };

  it('sets tempo on the matching track', () => {
    const state = createState([track1, track2]);

    const result = projectReducer(state, [
      SET_TRACK_TEMPO,
      { trackId: 'track-1', tempo },
    ]);

    expect(result.tracks[0].tempo).toEqual(tempo);
    expect(result.tracks[1].tempo).toBeUndefined();
  });

  it('does not mutate other tracks', () => {
    const state = createState([track1, track2, track3]);

    const result = projectReducer(state, [
      SET_TRACK_TEMPO,
      { trackId: 'track-2', tempo },
    ]);

    expect(result.tracks[1].tempo).toEqual(tempo);
    expect(result.tracks[0]).toEqual(track1);
    expect(result.tracks[2]).toEqual(track3);
  });

  it('replaces an earlier estimate rather than merging with it', () => {
    // A re-analysis (an effects refresh, a re-record) supersedes what came
    // before — there is one current estimate per track, never a history.
    const state = createState([{ ...track1, tempo }]);

    const result = projectReducer(state, [
      SET_TRACK_TEMPO,
      { trackId: 'track-1', tempo: { bpm: 90, confidence: 0.5 } },
    ]);

    expect(result.tracks[0].tempo).toEqual({ bpm: 90, confidence: 0.5 });
  });

  it('is not undoable — an estimate is not a gesture the user made', () => {
    const state = createState([track1]);

    const reverse = reverseProjectAction(state, [
      SET_TRACK_TEMPO,
      { trackId: 'track-1', tempo },
    ]);

    expect(reverse).toBeNull();
  });
});

describe('SET_TRACK_EFFECT', () => {
  it('sets the effect amount on the matching track', () => {
    const state = createState([track1, track2]);

    const result = projectReducer(state, [
      SET_TRACK_EFFECT,
      { trackId: 'track-1', effectId: 'space', amount: 40 },
    ]);

    expect(result.tracks[0].effects).toEqual({
      crush: 0,
      space: 40,
      echo: 0,
      tone: 0,
    });
    expect(result.tracks[1].effects).toBeUndefined();
  });

  it('preserves other effect amounts on the same track', () => {
    const trackWithEffects: Track = {
      ...track1,
      effects: { crush: 0, space: 10, echo: 20, tone: 30 },
    };
    const state = createState([trackWithEffects]);

    const result = projectReducer(state, [
      SET_TRACK_EFFECT,
      { trackId: 'track-1', effectId: 'echo', amount: 99 },
    ]);

    expect(result.tracks[0].effects).toEqual({
      crush: 0,
      space: 10,
      echo: 99,
      tone: 30,
    });
  });

  it('does not mutate other tracks', () => {
    const state = createState([track1, track2, track3]);

    const result = projectReducer(state, [
      SET_TRACK_EFFECT,
      { trackId: 'track-2', effectId: 'tone', amount: 50 },
    ]);

    expect(result.tracks[0]).toEqual(track1);
    expect(result.tracks[2]).toEqual(track3);
  });
});

describe('SET_TRACK_VOLUME', () => {
  it('sets the volume on the matching track', () => {
    const state = createState([track1, track2]);

    const result = projectReducer(state, [
      SET_TRACK_VOLUME,
      { trackId: 'track-1', volume: 42 },
    ]);

    expect(result.tracks[0].volume).toBe(42);
    expect(result.tracks[1].volume).toBeUndefined();
  });

  it('does not mutate other tracks', () => {
    const state = createState([track1, track2, track3]);

    const result = projectReducer(state, [
      SET_TRACK_VOLUME,
      { trackId: 'track-2', volume: 42 },
    ]);

    expect(result.tracks[0]).toEqual(track1);
    expect(result.tracks[2]).toEqual(track3);
  });
});

describe('SET_TRACK_MUTE_SOLO', () => {
  it('sets both mute and solo on the matching track', () => {
    const state = createState([track1, track2]);

    const result = projectReducer(state, [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'track-1', mute: true, solo: false },
    ]);

    expect(result.tracks[0].mute).toBe(true);
    expect(result.tracks[0].solo).toBe(false);
    expect(result.tracks[1].mute).toBeUndefined();
    expect(result.tracks[1].solo).toBeUndefined();
  });

  it('does not mutate other tracks', () => {
    const state = createState([track1, track2, track3]);

    const result = projectReducer(state, [
      SET_TRACK_MUTE_SOLO,
      { trackId: 'track-2', mute: false, solo: true },
    ]);

    expect(result.tracks[0]).toEqual(track1);
    expect(result.tracks[2]).toEqual(track3);
  });
});

describe('RENAME_PROJECT', () => {
  it('updates the project title', () => {
    const state = createState([track1]);

    const result = projectReducer(state, [
      RENAME_PROJECT,
      { title: 'New Title' },
    ]);

    expect(result.title).toBe('New Title');
  });

  it('preserves tracks and other state', () => {
    const state = createState([track1, track2]);

    const result = projectReducer(state, [
      RENAME_PROJECT,
      { title: 'New Title' },
    ]);

    expect(result.tracks).toEqual(state.tracks);
    expect(result.nextColorId).toBe(state.nextColorId);
    expect(result.nextIndex).toBe(state.nextIndex);
  });
});

// Tempo-synced Echo (spec 007 Goal 5, #560). What persists is the
// subdivision, not a delay time — the seconds are derived from the track's
// current tempo estimate wherever the echo is played or rendered.
describe('SET_TRACK_ECHO_SYNC', () => {
  it('sets the subdivision on the matching track only', () => {
    const state = createState([track1, track2]);

    const result = projectReducer(state, [
      SET_TRACK_ECHO_SYNC,
      { trackId: 'track-1', subdivision: 'dottedEighth' },
    ]);

    expect(result.tracks[0].echoSync).toBe('dottedEighth');
    expect(result.tracks[1].echoSync).toBeUndefined();
  });

  it('clears the subdivision when sync is turned off', () => {
    const state = createState([{ ...track1, echoSync: 'quarter' }]);

    const result = projectReducer(state, [
      SET_TRACK_ECHO_SYNC,
      { trackId: 'track-1', subdivision: null },
    ]);

    expect(result.tracks[0].echoSync).toBeUndefined();
  });

  it('leaves the rest of the track untouched', () => {
    const state = createState([
      { ...track1, effects: { crush: 0, space: 0, echo: 60, tone: 0 } },
    ]);

    const result = projectReducer(state, [
      SET_TRACK_ECHO_SYNC,
      { trackId: 'track-1', subdivision: 'eighth' },
    ]);

    expect(result.tracks[0].effects).toEqual({
      crush: 0,
      space: 0,
      echo: 60,
      tone: 0,
    });
  });

  it('reverses to the previously committed subdivision', () => {
    const state = createState([{ ...track1, echoSync: 'quarter' }]);

    const reverse = reverseProjectAction(state, [
      SET_TRACK_ECHO_SYNC,
      { trackId: 'track-1', subdivision: 'eighthTriplet' },
    ]);

    expect(reverse).toEqual([
      SET_TRACK_ECHO_SYNC,
      { trackId: 'track-1', subdivision: 'quarter' },
    ]);
  });

  // Undoing the first-ever sync has to turn sync off, not leave the track
  // synced to whatever it happened to be set to.
  it('reverses to no sync when the track had none', () => {
    const state = createState([track1]);

    const reverse = reverseProjectAction(state, [
      SET_TRACK_ECHO_SYNC,
      { trackId: 'track-1', subdivision: 'eighth' },
    ]);

    expect(reverse).toEqual([
      SET_TRACK_ECHO_SYNC,
      { trackId: 'track-1', subdivision: null },
    ]);
  });
});
