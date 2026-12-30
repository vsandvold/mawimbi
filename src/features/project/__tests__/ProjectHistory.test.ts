import { describe, expect, it, vi } from 'vitest';
import { EVENT_UNITS } from '../../tracks/eventUnit';
import { EFFECT_ORDER } from '../../tracks/EffectsChain';
import { ECHO_SUBDIVISIONS } from '../../tracks/echoSync';
import { type Clip } from '../../tracks/clips';
import ProjectHistory from '../ProjectHistory';
import {
  ADD_TRACK,
  CHOOSE_INSTRUMENT,
  createInitialState,
  DELETE_TRACK,
  MOVE_TRACK,
  RENAME_PROJECT,
  SET_INSTRUMENT,
  SET_MIX_EFFECT,
  SET_TRACK_ECHO_SYNC,
  SET_TRACK_BOUNDARIES,
  SET_TRACK_EFFECT,
  SET_TRACK_MUTE_SOLO,
  SET_TRACK_CLIPS,
  SET_TRACK_ORDER,
  SET_TRACK_PITCH,
  SET_TRACK_TEMPO,
  SET_TRACK_UNIT,
  SET_TRACK_VOLUME,
  type EditCommand,
  type ProjectState,
} from '../projectPageReducer';

const START_VOLUME = 40;
const DURATION = 60;

function createHistory(...trackIds: string[]) {
  const history = new ProjectHistory(createInitialState('project'));
  for (const trackId of trackIds) {
    history.dispatch([
      ADD_TRACK,
      {
        trackId,
        fileName: `${trackId}.wav`,
        duration: DURATION,
        volume: START_VOLUME,
      },
    ]);
  }
  return history;
}

// Without the uploads that `createHistory` made
function createOpenedProject(...trackIds: string[]) {
  return new ProjectHistory(createHistory(...trackIds).getState());
}

function getTrackIds(history: ProjectHistory) {
  return history.getState().tracks.map((track) => track.trackId);
}

const setVolume = (trackId: string, volume: number): EditCommand => [
  SET_TRACK_VOLUME,
  { trackId, volume },
];

describe('ProjectHistory', () => {
  describe('edit', () => {
    it('makes several commands one step', () => {
      const history = createOpenedProject('a', 'b');
      const before = history.getState();

      const result = history.edit([
        setVolume('a', 80),
        [SET_TRACK_EFFECT, { trackId: 'a', effectId: 'echo', amount: 30 }],
        [DELETE_TRACK, { trackId: 'a' }],
      ]);
      const after = history.getState();

      expect(result).toEqual({ ok: true, changed: true });
      expect(getTrackIds(history)).toEqual(['b']);
      history.undo();
      expect(history.getState()).toEqual(before);
      expect(history.canUndo).toBe(false);
      history.redo();
      expect(history.getState()).toEqual(after);
      expect(history.canRedo).toBe(false);
    });

    it('changes nothing when one command is refused, and says which', () => {
      const history = createOpenedProject('a');
      const before = history.getState();

      const result = history.edit([
        setVolume('a', 80),
        [RENAME_PROJECT, { title: 'Song' }],
        setVolume('a', 101),
      ]);

      expect(result).toEqual({
        ok: false,
        commandIndex: 2,
        reason: expect.stringContaining('volume'),
      });
      expect(history.getState()).toBe(before);
      expect(history.canUndo).toBe(false);
    });

    it('checks a command against what the ones before it did', () => {
      const history = createOpenedProject('a', 'b');

      expect(
        history.edit([
          [DELETE_TRACK, { trackId: 'a' }],
          [MOVE_TRACK, { fromIndex: 0, toIndex: 1 }],
        ]).ok,
      ).toBe(false);

      history.edit([[DELETE_TRACK, { trackId: 'a' }]]);
      expect(history.edit([setVolume('a', 80)]).ok).toBe(false);
    });

    it.each<[string, EditCommand[]]>([
      ['no commands', []],
      ['a value that is there already', [setVolume('a', START_VOLUME)]],
      [
        'an effect that is off already',
        [[SET_TRACK_EFFECT, { trackId: 'a', effectId: 'echo', amount: 0 }]],
      ],
      [
        'an effect of the mix that is off already',
        [[SET_MIX_EFFECT, { effectId: 'echo', amount: 0 }]],
      ],
      [
        'a move to the same place',
        [[MOVE_TRACK, { fromIndex: 1, toIndex: 1 }]],
      ],
      [
        'commands that cancel each other out',
        [setVolume('a', 80), setVolume('a', START_VOLUME)],
      ],
    ])('adds no step for %s', (_name, commands) => {
      const history = createOpenedProject('a', 'b');
      history.edit([setVolume('b', 1)]);
      history.undo();
      const before = history.getState();

      expect(history.edit(commands)).toEqual({ ok: true, changed: false });
      expect(history.getState()).toBe(before);
      expect(history.canUndo).toBe(false);
      expect(history.canRedo).toBe(true);
    });

    it('tells where the changes of a request stand', () => {
      const history = createOpenedProject('a', 'b');
      const status = () => history.getRequestStatus('request');
      history.edit([setVolume('a', 80)], 'request');
      expect(status()).toEqual({
        isUndone: false,
        canUndo: true,
        canRedo: false,
      });

      history.undo();
      expect(status()).toEqual({
        isUndone: true,
        canUndo: false,
        canRedo: true,
      });

      history.redo();
      history.edit([setVolume('b', 10)]);
      expect(status()).toEqual({
        isUndone: false,
        canUndo: false,
        canRedo: false,
      });

      history.undo();
      history.undo();
      history.edit([setVolume('b', 20)]);
      expect(status()).toEqual({
        isUndone: true,
        canUndo: false,
        canRedo: false,
      });
    });

    it('does not call an interrupted request undone before all of it is', () => {
      const history = createOpenedProject('a', 'b');
      history.edit([setVolume('a', 80)], 'request');
      history.edit([setVolume('b', 10)]);
      history.edit([setVolume('a', 60)], 'request');

      history.undo();
      expect(history.getRequestStatus('request').isUndone).toBe(false);

      history.undo();
      history.undo();
      expect(history.getRequestStatus('request').isUndone).toBe(true);
    });

    it('drops what could be redone', () => {
      const history = createOpenedProject('a');
      history.edit([setVolume('a', 80)]);
      history.undo();

      history.edit([setVolume('a', 60)]);

      expect(history.canRedo).toBe(false);
    });

    it('tells who listens, once per edit', () => {
      const history = createOpenedProject('a');
      const listener = vi.fn();
      const unsubscribe = history.subscribe(listener);

      history.edit([setVolume('a', 80), setVolume('a', 60)]);
      expect(listener).toHaveBeenCalledOnce();

      unsubscribe();
      history.undo();
      expect(listener).toHaveBeenCalledOnce();
    });
  });

  describe('edits of one request', () => {
    it('are one step', () => {
      const history = createOpenedProject('a', 'b', 'c');
      const before = history.getState();

      history.edit([setVolume('a', 80)], 'request');
      history.edit(
        [setVolume('a', 60), [SET_TRACK_ORDER, { trackIds: ['c', 'a', 'b'] }]],
        'request',
      );
      const after = history.getState();
      expect(getTrackIds(history)).toEqual(['c', 'a', 'b']);

      history.undo();
      expect(history.getState()).toEqual(before);
      expect(history.canUndo).toBe(false);
      history.redo();
      expect(history.getState()).toEqual(after);
      expect(history.canRedo).toBe(false);
    });

    it('do not join another request, or edits of the user', () => {
      const history = createOpenedProject('a');

      history.edit([setVolume('a', 50)]);
      history.edit([setVolume('a', 60)], 'first');
      history.edit([setVolume('a', 70)], 'second');
      history.edit([setVolume('a', 80)]);

      const volumes = [];
      while (history.canUndo) {
        history.undo();
        volumes.push(history.getState().tracks[0].volume);
      }
      expect(volumes).toEqual([70, 60, 50, START_VOLUME]);
    });

    it('keep what the user did in between', () => {
      const history = createOpenedProject('a', 'b');

      history.edit([setVolume('a', 80)], 'request');
      history.edit([setVolume('b', 10)]);
      const afterUser = history.getState();
      history.edit([setVolume('a', 90)], 'request');

      history.undo();
      expect(history.getState()).toEqual(afterUser);
    });

    it('do not join a step that was undone', () => {
      const history = createOpenedProject('a');
      history.edit([setVolume('a', 50)], 'earlier');
      history.edit([setVolume('a', 80)], 'request');
      history.undo();

      history.edit([setVolume('a', 90)], 'request');
      history.undo();

      expect(history.getState().tracks[0].volume).toBe(50);
    });

    it('leave no step when they cancel each other out', () => {
      const history = createOpenedProject('a');

      history.edit([setVolume('a', 80)], 'request');
      history.edit([setVolume('a', START_VOLUME)], 'request');

      expect(history.canUndo).toBe(false);
    });
  });

  describe('undo and redo', () => {
    it('do nothing without a step', () => {
      const history = createOpenedProject('a');
      const before = history.getState();

      history.undo();
      history.redo();

      expect(history.getState()).toBe(before);
    });

    it('go back to the starting volume, not to the default', () => {
      const history = createHistory('a');

      history.edit([setVolume('a', 80)]);
      history.undo();

      expect(history.getState().tracks[0].volume).toBe(START_VOLUME);
    });

    it('bring back the same track after an upload is undone', () => {
      const history = createHistory('a', 'b');
      history.dispatch([SET_INSTRUMENT, { trackId: 'b', instrument: 'drums' }]);
      const before = history.getState();

      history.undo();
      expect(getTrackIds(history)).toEqual(['a']);
      history.redo();

      expect(history.getState()).toEqual(before);
    });

    it('take back an instrument that the user chose', () => {
      const history = createOpenedProject('a');
      history.dispatch([SET_INSTRUMENT, { trackId: 'a', instrument: 'bass' }]);

      history.edit([
        [CHOOSE_INSTRUMENT, { trackId: 'a', instrument: 'drums' }],
      ]);
      history.undo();
      expect(history.getState().tracks[0].instrument).toBe('bass');

      history.redo();
      expect(history.getState().tracks[0].instrument).toBe('drums');
    });

    it('take back an instrument chosen before one was found', () => {
      const history = createOpenedProject('a');

      history.edit([
        [CHOOSE_INSTRUMENT, { trackId: 'a', instrument: 'drums' }],
      ]);
      history.undo();

      expect(history.getState().tracks[0].instrument).toBeUndefined();
      expect(history.canUndo).toBe(false);
    });

    it('take the pitch back to a record without one', () => {
      const history = createOpenedProject('a');
      const before = JSON.stringify(history.getState());

      history.edit([[SET_TRACK_PITCH, { trackId: 'a', semitones: 3 }]]);
      expect(history.getState().tracks[0].pitchSemitones).toBe(3);
      history.undo();

      expect(JSON.stringify(history.getState())).toBe(before);
      const result = history.edit([
        [SET_TRACK_PITCH, { trackId: 'a', semitones: 0 }],
      ]);
      expect(result).toEqual({ ok: true, changed: false });
    });

    it('bring back the notes as they were found', () => {
      const history = createOpenedProject('a');
      const before = JSON.stringify(history.getState());
      const boundaries = { split: [1.5], joined: [2] };

      history.edit([
        [SET_TRACK_UNIT, { trackId: 'a', unit: 'chord' }],
        [SET_TRACK_BOUNDARIES, { trackId: 'a', boundaries }],
      ]);
      expect(history.getState().tracks[0]).toMatchObject({
        unit: 'chord',
        boundaries,
      });
      history.undo();
      expect(JSON.stringify(history.getState())).toBe(before);
      history.redo();
      expect(history.getState().tracks[0]).toMatchObject({
        unit: 'chord',
        boundaries,
      });

      const same = [
        SET_TRACK_BOUNDARIES,
        { trackId: 'a', boundaries: structuredClone(boundaries) },
      ] satisfies EditCommand;
      expect(history.edit([same])).toEqual({ ok: true, changed: false });
    });

    it('put a deleted track back in its place', () => {
      const history = createOpenedProject('a', 'b', 'c');
      const before = history.getState();

      history.edit([
        [DELETE_TRACK, { trackId: 'a' }],
        [DELETE_TRACK, { trackId: 'b' }],
      ]);
      history.undo();

      expect(history.getState()).toEqual(before);
    });

    it('keep the result of an analysis, which is no step', () => {
      const tempo = { bpm: 120, confidence: 3 };
      const history = createOpenedProject('a');
      history.edit([setVolume('a', 80)]);
      history.undo();

      history.dispatch([SET_TRACK_TEMPO, { trackId: 'a', tempo }]);

      expect(history.canUndo).toBe(false);
      expect(history.canRedo).toBe(true);
      history.redo();
      expect(history.getState().tracks[0]).toMatchObject({ volume: 80, tempo });
    });

    it('forget the oldest of more than 50 steps', () => {
      const history = createOpenedProject('a');
      for (let volume = 41; volume <= 91; volume++) {
        history.edit([setVolume('a', volume)]);
      }

      while (history.canUndo) history.undo();

      expect(history.getState().tracks[0].volume).toBe(41);
    });

    // Seeded, so that a failure can be repeated.
    it.each(Array.from({ length: 50 }, (_, seed) => seed))(
      'are exact for random requests and edits in between (seed %i)',
      (seed) => {
        const random = createRandom(seed);
        const history = createOpenedProject('a', 'b', 'c', 'd');
        // The state before each step, and the request that made the step
        const steps: { before: ProjectState; requestId?: string }[] = [];
        for (let i = 0; i < 30; i++) {
          const requestId = [undefined, 'first', 'second'][random(3)];
          const before = history.getState();
          const result = history.edit([createRandomCommand(random)], requestId);
          if (!result.ok || !result.changed) continue;

          const latest = steps.at(-1);
          const isJoined =
            requestId !== undefined && latest?.requestId === requestId;
          if (!isJoined) steps.push({ before, requestId });
          else if (isEqual(latest.before, history.getState())) steps.pop();
        }
        const after = history.getState();

        for (const { before } of steps.toReversed()) {
          history.undo();
          expect(history.getState()).toEqual(before);
        }
        expect(history.canUndo).toBe(false);
        while (history.canRedo) history.redo();
        expect(history.getState()).toEqual(after);
      },
    );

    it.each(Array.from({ length: 50 }, (_, seed) => seed))(
      'are exact for random edits (seed %i)',
      (seed) => {
        const random = createRandom(seed);
        const history = createOpenedProject('a', 'b', 'c', 'd');
        for (const trackId of ['a', 'b']) {
          const tempo = { bpm: 90, confidence: 3 };
          history.dispatch([SET_TRACK_TEMPO, { trackId, tempo }]);
        }
        const states = [history.getState()];
        while (states.length < 20) {
          const commands = Array.from({ length: 1 + random(4) }, () =>
            createRandomCommand(random),
          );
          const result = history.edit(commands);
          if (result.ok && result.changed) states.push(history.getState());
          else expect(history.getState()).toBe(states.at(-1));
        }

        for (const state of states.slice(0, -1).reverse()) {
          history.undo();
          expect(history.getState()).toEqual(state);
        }
        expect(history.canUndo).toBe(false);
        for (const state of states.slice(1)) {
          history.redo();
          expect(history.getState()).toEqual(state);
        }
        expect(history.canRedo).toBe(false);
      },
    );
  });
});

function isEqual(a: ProjectState, b: ProjectState) {
  return JSON.stringify(a) === JSON.stringify(b);
}

type Random = (below: number) => number;

function createRandom(seed: number): Random {
  let state = seed + 1;
  return (below) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

function createRandomClips(random: Random): Clip[] {
  return Array.from({ length: random(4) }, (_, i) => ({
    id: `${i}`,
    start: i * 7 + random(700) / 100,
    offset: random(5000) / 100,
    length: 1 + random(900) / 100,
    ...(random(2) === 0 && { gainDb: random(30) - 24, fadeIn: 0.5 }),
  }));
}

function createRandomCommand(random: Random): EditCommand {
  const trackId = 'abcd'[random(4)];
  switch (random(14)) {
    case 11:
      return [
        SET_TRACK_UNIT,
        { trackId, unit: [...EVENT_UNITS, null][random(4)] },
      ];
    case 10:
      return [
        SET_TRACK_BOUNDARIES,
        {
          trackId,
          boundaries: {
            split: [0.5, 1.5].slice(random(3)),
            joined: [1, 2].slice(random(3)),
          },
        },
      ];
    case 9:
      return [
        SET_TRACK_ORDER,
        { trackIds: random(2) === 0 ? [...'dbca'] : [...'cadb'] },
      ];
    case 0:
      return [MOVE_TRACK, { fromIndex: random(4), toIndex: random(4) }];
    case 1:
      return [
        SET_TRACK_ECHO_SYNC,
        { trackId, subdivision: [...ECHO_SUBDIVISIONS, null][random(5)] },
      ];
    case 2:
      return [
        SET_TRACK_MUTE_SOLO,
        { trackId, mute: random(2) === 0, solo: random(2) === 0 },
      ];
    case 3:
      return [RENAME_PROJECT, { title: `Song ${random(3)}` }];
    case 4:
      return [
        SET_MIX_EFFECT,
        {
          effectId: EFFECT_ORDER[random(EFFECT_ORDER.length)],
          // Often off, which takes the last one away with it.
          amount: random(3) * 50,
        },
      ];
    case 5:
      return [
        SET_TRACK_EFFECT,
        {
          trackId,
          effectId: EFFECT_ORDER[random(EFFECT_ORDER.length)],
          amount: random(101),
        },
      ];
    case 7:
      return [SET_TRACK_PITCH, { trackId, semitones: random(25) - 12 }];
    case 12:
    case 13:
      return [
        SET_TRACK_CLIPS,
        { trackId, clips: random(4) === 0 ? null : createRandomClips(random) },
      ];
    case 6:
      // Seldom, or nothing is left to edit
      return random(6) === 0
        ? [DELETE_TRACK, { trackId }]
        : setVolume(trackId, random(101));
    default:
      return setVolume(trackId, random(101));
  }
}
