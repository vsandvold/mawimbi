import { renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { mockTrack } from '../../../testUtils';
import { type PitchState } from '../../tracks/TrackPitch';
import { usePitchMessages } from '../projectPageEffects';

const message = vi.fn();
const dismiss = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/message', () => ({
  default: () => message,
  dismissMessage: dismiss,
}));

let state: PitchState;
vi.mock('../../tracks/useTrackService', () => ({
  useTrackService: () => ({ getPitchState: () => state }),
}));

const sound = { audioBuffer: {} as AudioBuffer, semitones: 0 };
const loading: PitchState = { sound: null, status: 'rendering' };
const ready: PitchState = { sound, status: 'ready' };
const changing: PitchState = { sound, status: 'rendering' };
const failed: PitchState = { sound, status: 'failed' };

const mount = () => renderHook(() => usePitchMessages([mockTrack()]));

beforeEach(() => {
  state = ready;
});

it('says nothing while a change is rendered', () => {
  const { rerender } = mount();
  state = changing;
  rerender();
  expect(message).not.toHaveBeenCalled();
});

it('says that a loaded track is not ready, until it is', () => {
  state = loading;
  const { rerender } = mount();
  expect(message).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    expect.objectContaining({ type: 'loading' }),
  );
  expect(dismiss).not.toHaveBeenCalled();
  state = ready;
  rerender();
  expect(dismiss).toHaveBeenCalledOnce();
});

it('takes the message along when the project is left', () => {
  state = loading;
  mount().unmount();
  expect(dismiss).toHaveBeenCalledOnce();
});

it('reports each failure once', () => {
  const { rerender } = mount();
  state = failed;
  rerender();
  rerender();
  expect(message).toHaveBeenCalledExactlyOnceWith(
    expect.stringContaining('test.wav'),
    expect.objectContaining({ type: 'error' }),
  );
  state = changing;
  rerender();
  state = failed;
  rerender();
  expect(message).toHaveBeenCalledTimes(2);
});
