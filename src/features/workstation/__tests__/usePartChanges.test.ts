import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getPartEditor } from '../../selection/partEditor';
import { usePartChanges } from '../usePartChanges';

const store = vi.fn();
const onHold = vi.fn();
const NO_REASONS = {
  pitch: null,
  length: null,
  volume: null,
  time: null,
  crush: null,
  tone: null,
  echo: null,
  space: null,
};

function setUp(reasons: Partial<Record<keyof typeof NO_REASONS, string>> = {}) {
  return renderHook(
    ({ basis }) =>
      usePartChanges({
        name: 'Note 2',
        values: {
          pitch: 3,
          length: 100,
          volume: 0,
          time: 0,
          crush: 0,
          tone: 0,
          echo: 62,
          space: 0,
        },
        reasons: { ...NO_REASONS, ...reasons },
        isOnBeat: true,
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
    expect(change('pitch', 1.2)).toBe('+4 semitones');
    expect(change('pitch', 2.1)).toBe('+5 semitones');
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
    change('pitch', 3);
    change('pitch', 0.2);
    act(() => getPartEditor()!.commit());
    expect(store).not.toHaveBeenCalled();
  });

  it('stops at the ends', () => {
    setUp();
    expect(change('length', 5)).toBe('200 %');
    expect(change('length', 0.01)).toBe('50 %');
  });

  it('forgets a change that is taken back, or whose song has changed', () => {
    const { result, rerender } = setUp();
    change('pitch', 2);
    act(() => getPartEditor()!.revert());
    act(() => getPartEditor()!.commit());
    expect(result.current.values.pitch).toBe(3);

    change('pitch', 2);
    rerender({ basis: 'two' });
    act(() => getPartEditor()!.commit());
    expect(result.current.values.pitch).toBe(3);
    expect(store).not.toHaveBeenCalled();
  });

  it('says why not', () => {
    const { result } = setUp({ pitch: 'Hits have no pitch' });
    expect(change('pitch', 2)).toBe('Hits have no pitch');
    act(() => result.current.step('pitch', 1));
    act(() => getPartEditor()!.commit());
    expect(store).not.toHaveBeenCalled();
  });

  it('goes to the next step of an effect from in between two', () => {
    const { result } = setUp();
    act(() => result.current.step('echo', 1));
    act(() => result.current.step('echo', -1));
    act(() => result.current.step('space', -1));
    expect(store.mock.calls).toEqual([
      ['echo', 65],
      ['echo', 60],
      ['space', 0],
    ]);
  });

  it('is gone with the drawer', () => {
    setUp().unmount();
    expect(getPartEditor()).toBeNull();
  });
});
