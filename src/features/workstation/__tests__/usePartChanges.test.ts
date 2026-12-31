import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPartEditor } from '../../selection/partEditor';
import { type EditMode } from '../partChanges';
import { usePartChanges } from '../usePartChanges';

const PITCH_PX = 13;
const store = vi.fn();
const onHold = vi.fn();
const NO_REASONS = {
  pitch: null,
  length: null,
  volume: null,
  time: null,
  fadeIn: null,
  fadeOut: null,
  clone: null,
  crush: null,
  tone: null,
  echo: null,
  space: null,
};

function setUp(
  mode: EditMode = 'pitch',
  reasons: Partial<Record<keyof typeof NO_REASONS, string>> = {},
) {
  return renderHook(
    ({ basis }) =>
      usePartChanges({
        name: 'Note 2',
        values: {
          pitch: 3,
          length: 100,
          volume: 0,
          time: 0,
          fadeIn: 0,
          fadeOut: 0,
          clone: 0,
          crush: 0,
          tone: 0,
          echo: 62,
          space: 0,
        },
        reasons: { ...NO_REASONS, ...reasons },
        measure: { isOnBeat: true, beat: 0.5, seconds: 1, reach: 1 },
        mode,
        plan: (kind) => (value) => ({
          value,
          clips: new Map(),
          span: { start: 1, end: 2 },
          store: () => store(kind, value),
        }),
        onHold,
        basis,
      }),
    { initialProps: { basis: 'one' } },
  );
}

const change = (...args: Parameters<Held['change']>) => {
  let text = '';
  act(() => void (text = getPartEditor()!.change(...args)));
  return text;
};
type Held = NonNullable<ReturnType<typeof getPartEditor>>;

afterEach(() => vi.clearAllMocks());

describe('usePartChanges', () => {
  it('shows what a finger does, and makes one edit of it', () => {
    const { result } = setUp();
    expect(getPartEditor()!.getHeldName()).toBe('Note 2');
    expect(change(1.2 * PITCH_PX)).toBe('+4 semitones');
    expect(change(2.1 * PITCH_PX)).toBe('+5 semitones');
    expect(result.current.values.pitch).toBe(5);
    expect(result.current.span).toEqual({ start: 1, end: 2 });
    expect(store).not.toHaveBeenCalled();
    act(() => getPartEditor()!.commit());
    expect(store.mock.calls).toEqual([['pitch', 5]]);
    expect(onHold).toHaveBeenCalledOnce();
    expect(result.current.span).toBeNull();
  });

  it('makes no edit of a finger that comes back', () => {
    setUp();
    change(3 * PITCH_PX);
    change(0.2 * PITCH_PX);
    act(() => getPartEditor()!.commit());
    expect(store).not.toHaveBeenCalled();
  });

  it('stops at the ends', () => {
    setUp('length');
    expect(change(999)).toBe('200 %');
    expect(change(-999)).toBe('50 %');
  });

  it('forgets a change that is taken back, or whose song has changed', () => {
    const { result, rerender } = setUp();
    change(2 * PITCH_PX);
    act(() => getPartEditor()!.revert());
    act(() => getPartEditor()!.commit());
    expect(result.current.values.pitch).toBe(3);

    change(2 * PITCH_PX);
    rerender({ basis: 'two' });
    act(() => getPartEditor()!.commit());
    expect(result.current.values.pitch).toBe(3);
    expect(store).not.toHaveBeenCalled();
  });

  it('says why not', () => {
    setUp('pitch', { pitch: 'Hits have no pitch' });
    expect(change(2 * PITCH_PX)).toBe('Hits have no pitch');
    act(() => getPartEditor()!.commit());
    expect(store).not.toHaveBeenCalled();
  });

  it('is gone with the drawer', () => {
    setUp().unmount();
    expect(getPartEditor()).toBeNull();
  });
});
