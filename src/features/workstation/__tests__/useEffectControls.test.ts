import { renderHook } from '@testing-library/react';
import { vi } from 'vitest';
import React from 'react';
import AudioService from '../../audio/AudioService';
import { resetAllSignals } from '../../tracks/__tests__/testUtils';
import {
  SET_TRACK_ECHO_SYNC,
  SET_TRACK_EFFECT,
} from '../../project/projectPageReducer';
import type ProjectHistory from '../../project/ProjectHistory';
import { MIN_TEMPO_CONFIDENCE } from '../../rhythm/tempo';
import { type EffectId } from '../../tracks/EffectsChain';
import { type EchoSubdivision } from '../../tracks/echoSync';
import { ProjectEdit } from '../../project/useProjectEdit';
import { useEffectControls } from '../useEffectControls';
import * as previewOverlayRegistry from '../../analysis/previewOverlayRegistry';

const trackService = AudioService.getInstance().trackService;

beforeEach(() => {
  trackService.createSignals('track-1');
});

afterEach(() => {
  resetAllSignals();
});

describe('useEffectControls', () => {
  const edit = vi.fn();
  const clearPreview = vi.spyOn(previewOverlayRegistry, 'clearTrackPreview');
  const setUp = () =>
    renderHook(() => useEffectControls('track-1'), {
      wrapper: ({ children }: { children: React.ReactNode }) =>
        React.createElement(ProjectEdit.Provider, { value: edit }, children),
    }).result;
  const heard = (effectId: EffectId) =>
    trackService.getSignals('track-1')!.effects[effectId].value;
  const setsTo = (effectId: EffectId, amount: number) => [
    [SET_TRACK_EFFECT, { trackId: 'track-1', effectId, amount }],
  ];

  it('is heard while it is dragged, and saved once', () => {
    const result = setUp();
    result.current.drag('space', 20);
    result.current.drag('space', 40);
    expect(heard('space')).toBe(40);
    expect(edit).not.toHaveBeenCalled();
    result.current.commit('space');
    expect(edit).toHaveBeenCalledExactlyOnceWith(setsTo('space', 40));
  });

  // The preview used to stay on the screen, because nothing of the track had
  // changed (mawimbi#551).
  it('clears the preview, also after a drag that ends where it began', () => {
    const result = setUp();
    result.current.drag('space', 40);
    result.current.drag('space', 0);
    expect(clearPreview).not.toHaveBeenCalled();
    result.current.commit('space');
    expect(clearPreview).toHaveBeenCalledExactlyOnceWith('track-1');
  });

  it('is as before when something comes in between', () => {
    trackService.getSignals('track-1')!.effects.tone.value = 10;
    const result = setUp();
    result.current.drag('tone', 33);
    result.current.drag('tone', 50);
    result.current.cancel('tone');
    expect(heard('tone')).toBe(10);
    expect(clearPreview).toHaveBeenCalledWith('track-1');
    result.current.commit('tone');
    expect(edit).not.toHaveBeenCalled();
  });

  it('keeps two sliders apart that are dragged at once', () => {
    const result = setUp();
    result.current.drag('tone', 33);
    result.current.drag('echo', 50);
    result.current.cancel('tone');
    result.current.commit('echo');
    expect([heard('tone'), heard('echo')]).toEqual([0, 50]);
    expect(edit).toHaveBeenCalledExactlyOnceWith(setsTo('echo', 50));
  });

  it.each([
    [37, 1, 40],
    [37, -1, 35],
    [40, 1, 45],
    [98, 1, 100],
    [3, -1, 0],
  ] as const)('goes from %i by a tap (%i) to %i', (from, direction, to) => {
    trackService.getSignals('track-1')!.effects.crush.value = from;
    const result = setUp();
    result.current.step('crush', direction);
    expect(heard('crush')).toBe(to);
    expect(edit).toHaveBeenCalledExactlyOnceWith(setsTo('crush', to));
  });
});

// Tempo-synced Echo (spec 007 Goal 5, #560). Discrete taps, not a drag.
describe('useEffectControls echo sync', () => {
  const CONFIDENT_TEMPO = { bpm: 120, confidence: 3.77 };

  function renderWithEdit(
    edit: ProjectHistory['edit'],
    tempo?: { bpm: number; confidence: number },
    subdivision?: EchoSubdivision,
  ) {
    const wrapper = ({ children }: { children: React.ReactNode }) =>
      React.createElement(ProjectEdit.Provider, { value: edit }, children);
    return renderHook(() => useEffectControls('track-1', tempo, subdivision), {
      wrapper,
    });
  }

  it('commits exactly once per tap', () => {
    const edit = vi.fn();
    const { result } = renderWithEdit(edit, CONFIDENT_TEMPO);

    result.current.setEchoSubdivision('dottedEighth');

    expect(edit).toHaveBeenCalledTimes(1);
    expect(edit).toHaveBeenCalledWith([
      [
        SET_TRACK_ECHO_SYNC,
        { trackId: 'track-1', subdivision: 'dottedEighth' },
      ],
    ]);
  });

  it('resolves the tap against the track tempo for the live chain', () => {
    const edit = vi.fn();
    const { result } = renderWithEdit(edit, CONFIDENT_TEMPO);

    result.current.setEchoSubdivision('eighth');

    expect(trackService.getSignals('track-1')!.echoSync.value).toEqual({
      subdivision: 'eighth',
      bpm: 120,
    });
  });

  it('turns sync off, restoring the fixed delay', () => {
    const edit = vi.fn();
    const { result } = renderWithEdit(edit, CONFIDENT_TEMPO, 'quarter');

    result.current.setEchoSubdivision(null);

    expect(trackService.getSignals('track-1')!.echoSync.value).toBeNull();
    expect(edit).toHaveBeenCalledWith([
      [SET_TRACK_ECHO_SYNC, { trackId: 'track-1', subdivision: null }],
    ]);
  });

  // The drawer hides the control without a confident tempo, but the state
  // has to agree: nothing reaches the audio engine that the badge above it
  // would deny exists (one gate, kb/decisions.md 2026-07-25).
  it('resolves to no sync when the tempo is not confident enough', () => {
    const edit = vi.fn();
    const { result } = renderWithEdit(edit, {
      bpm: 120,
      confidence: MIN_TEMPO_CONFIDENCE - 0.01,
    });

    result.current.setEchoSubdivision('quarter');

    expect(trackService.getSignals('track-1')!.echoSync.value).toBeNull();
  });

  // The preview render has to hear what the live chain hears, or a drag
  // previews the sound at a delay time the track isn't playing.
  it('passes the current sync to the live preview during an echo drag', () => {
    const requestSpy = vi.spyOn(previewOverlayRegistry, 'requestTrackPreview');
    const edit = vi.fn();
    const { result } = renderWithEdit(edit, CONFIDENT_TEMPO, 'quarter');

    result.current.drag('echo', 70);

    expect(requestSpy).toHaveBeenLastCalledWith(
      'track-1',
      expect.objectContaining({ echo: 70 }),
      { subdivision: 'quarter', bpm: 120 },
    );
    requestSpy.mockRestore();
  });
});
