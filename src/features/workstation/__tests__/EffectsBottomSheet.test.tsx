import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockTrack } from '../../../testUtils';
import { MIN_TEMPO_CONFIDENCE } from '../../rhythm/tempo';
import {
  SET_MIX_EFFECT,
  SET_TRACK_ECHO_SYNC,
  SET_TRACK_PITCH,
} from '../../project/projectPageReducer';
import { type Track, type TrackId } from '../../tracks/types';
import EffectsBottomSheet from '../EffectsBottomSheet';
import {
  getTrackInFocus,
  isMixInFocus,
  setTrackInFocus,
} from '../../selection/trackInFocus';

vi.mock('../../../shared/bottomSheet/BottomSheet', () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="bottom-sheet">{children}</div>
  ),
}));

const mockEdit = vi.fn();
vi.mock('../../project/useProjectEdit', () => ({
  default: () => mockEdit,
}));

afterEach(() => setTrackInFocus(null));

function renderDrawer(tracks: Track[], activeTrackId?: TrackId) {
  setTrackInFocus(activeTrackId ?? tracks[0].trackId);
  return render(
    <EffectsBottomSheet
      isOpen
      onOpenChange={vi.fn()}
      onHeightChange={vi.fn()}
      tracks={tracks}
    />,
  );
}

describe('BPM badge', () => {
  it('shows the estimated tempo of the active track when it is confident', () => {
    renderDrawer([
      mockTrack({
        trackId: 'track-1',
        tempo: { bpm: 119.84, confidence: 3.77 },
      }),
    ]);

    expect(screen.getByTitle('Estimated tempo')).toHaveTextContent('120 BPM');
  });

  it('shows nothing at all when confidence is below the threshold', () => {
    // Not a disabled or placeholder badge — no confident tempo degrades to
    // the untempo'd drawer, with nothing hinting something is missing.
    renderDrawer([
      mockTrack({
        trackId: 'track-1',
        tempo: { bpm: 93, confidence: MIN_TEMPO_CONFIDENCE - 0.01 },
      }),
    ]);

    expect(screen.queryByTitle('Estimated tempo')).toBeNull();
  });

  it('shows nothing while analysis has not produced an estimate yet', () => {
    renderDrawer([mockTrack({ trackId: 'track-1' })]);

    expect(screen.queryByTitle('Estimated tempo')).toBeNull();
  });

  it('reads the active track, not the first one', () => {
    renderDrawer(
      [
        mockTrack({
          trackId: 'track-1',
          index: 0,
          tempo: { bpm: 140, confidence: 3.5 },
        }),
        mockTrack({
          trackId: 'track-2',
          index: 1,
          tempo: { bpm: 90, confidence: 3.5 },
        }),
      ],
      'track-2',
    );

    expect(screen.getByTitle('Estimated tempo')).toHaveTextContent('90 BPM');
  });
});

// Tempo-synced Echo (spec 007 Goal 5, #560). Gated on the same
// `selectConfidentTempo` call as the BPM badge above, so the two can never
// disagree about whether this track has a tempo.
describe('Echo subdivision control', () => {
  function syncGroup() {
    return screen.queryByRole('group', { name: 'Echo sync' });
  }

  it('offers the four subdivisions when the track has a confident tempo', () => {
    renderDrawer([
      mockTrack({ trackId: 'track-1', tempo: { bpm: 120, confidence: 3.77 } }),
    ]);

    const group = syncGroup();
    expect(group).not.toBeNull();
    expect(within(group!).getAllByRole('button')).toHaveLength(4);
  });

  // Absent, not disabled: there is nothing to sync to, and a dead control
  // would read as something broken rather than something inapplicable.
  it('is absent when the estimate is not confident enough', () => {
    renderDrawer([
      mockTrack({
        trackId: 'track-1',
        tempo: { bpm: 120, confidence: MIN_TEMPO_CONFIDENCE - 0.01 },
      }),
    ]);

    expect(syncGroup()).toBeNull();
  });

  it('is absent while analysis has not produced an estimate yet', () => {
    renderDrawer([mockTrack({ trackId: 'track-1' })]);

    expect(syncGroup()).toBeNull();
  });

  it('marks the committed subdivision as pressed', () => {
    renderDrawer([
      mockTrack({
        trackId: 'track-1',
        tempo: { bpm: 120, confidence: 3.77 },
        echoSync: 'dottedEighth',
      }),
    ]);

    const pressed = within(syncGroup()!)
      .getAllByRole('button')
      .filter((button) => button.getAttribute('aria-pressed') === 'true');
    expect(pressed).toHaveLength(1);
    expect(pressed[0]).toHaveAttribute('title', 'Echo in dotted eighth notes');
  });

  // A `<button>` is labelable, so a `<label>` wrapping the row resolves its
  // *control* to the first subdivision button — and clicking anywhere in the
  // label that isn't interactive content then fires a synthetic click on it.
  // Radix's slider root is a `<span role="slider">`, which is not
  // interactive content, so every Echo slider click and drag silently
  // toggled sync: changing the audible delay, adding an undo entry and
  // kicking off an offline re-render. Verified in real Chromium
  // (`label.control` → the quarter button; a click on the slider span
  // delivered `quarter-click`), where jsdom's `.click()` does not model the
  // forwarding — hence the structural assertion here and the behavioural one
  // in `e2e/track-effects.spec.ts`. `/code-review` on PR #582.
  it('keeps the subdivision buttons out of any label, so a slider click cannot forward to one', () => {
    renderDrawer([
      mockTrack({ trackId: 'track-1', tempo: { bpm: 120, confidence: 3.77 } }),
    ]);

    expect(syncGroup()!.closest('label')).toBeNull();
  });

  // Radix caches the slider's bounding rect at slide start and clears it
  // only at slide end, so mounting the control mid-drag leaves the rest of
  // that gesture mapping pointer→value through the stale, wider rect — a
  // release at the visible right end commits ~66 instead of 100. The
  // estimate landing while the user is already dragging Echo is an ordinary
  // first-minute sequence, since analysis takes tens of seconds
  // (`/code-review` on PR #582).
  it('does not appear mid-drag when the tempo estimate lands, only once the drag ends', () => {
    const { rerender } = renderDrawer([mockTrack({ trackId: 'track-1' })]);
    const sliders = document.querySelector('.effects-bottom-sheet__sliders')!;

    fireEvent.pointerDown(sliders, { button: 0 });
    rerender(
      <EffectsBottomSheet
        isOpen
        onOpenChange={vi.fn()}
        onHeightChange={vi.fn()}
        tracks={[
          mockTrack({
            trackId: 'track-1',
            tempo: { bpm: 120, confidence: 3.77 },
          }),
        ]}
      />,
    );

    expect(syncGroup()).toBeNull();

    fireEvent.pointerUp(sliders);

    expect(syncGroup()).not.toBeNull();
  });

  it('commits the tapped subdivision', async () => {
    const user = userEvent.setup();
    renderDrawer([
      mockTrack({ trackId: 'track-1', tempo: { bpm: 120, confidence: 3.77 } }),
    ]);

    await user.click(screen.getByTitle('Echo in eighth-note triplets'));

    expect(mockEdit).toHaveBeenCalledWith([
      [
        SET_TRACK_ECHO_SYNC,
        { trackId: 'track-1', subdivision: 'eighthTriplet' },
      ],
    ]);
  });

  it('turns sync off when the pressed subdivision is tapped again', async () => {
    const user = userEvent.setup();
    renderDrawer([
      mockTrack({
        trackId: 'track-1',
        tempo: { bpm: 120, confidence: 3.77 },
        echoSync: 'quarter',
      }),
    ]);

    await user.click(screen.getByTitle('Echo in quarter notes'));

    expect(mockEdit).toHaveBeenCalledWith([
      [SET_TRACK_ECHO_SYNC, { trackId: 'track-1', subdivision: null }],
    ]);
  });
});

describe('The whole mix', () => {
  const goToMix = () => userEvent.click(screen.getByTitle('The whole mix'));
  const getEcho = () => screen.getByRole('slider', { name: 'Echo amount' });

  it('is the stop before the first track', async () => {
    renderDrawer([mockTrack({ trackId: 'track-1' })]);
    await goToMix();
    expect(isMixInFocus()).toBe(true);
    expect(screen.getByText('The whole mix')).toBeInTheDocument();
    expect(screen.getByTitle('Previous track')).toBeDisabled();
    // Pitch changes the source, and is of a track.
    expect(screen.queryByTitle('Raise pitch')).toBeNull();

    await userEvent.click(screen.getByTitle('Next track'));
    expect(isMixInFocus()).toBe(false);
    expect(getTrackInFocus()).toBe('track-1');
  });

  it('gets the change of a slider, and no track does', async () => {
    renderDrawer([mockTrack({ trackId: 'track-1' })]);
    await goToMix();
    act(() => getEcho().focus());
    await userEvent.keyboard('{ArrowRight}');
    expect(getEcho()).toHaveAttribute('aria-valuenow', '1');
    expect(mockEdit).toHaveBeenCalledExactlyOnceWith([
      [SET_MIX_EFFECT, { effectId: 'echo', amount: 1 }],
    ]);
    await userEvent.click(screen.getByTitle('Next track'));
    expect(getEcho()).toHaveAttribute('aria-valuenow', '0');
    // It was saved already.
    expect(mockEdit).toHaveBeenCalledOnce();
  });
});

describe('Pitch stepper', () => {
  const trackId = 'track-1';

  it.each([
    ['Lower pitch', 2],
    ['Raise pitch', 4],
    ['Reset pitch', 0],
  ])('%s is one edit', async (title, semitones) => {
    renderDrawer([mockTrack({ trackId, pitchSemitones: 3 })]);
    await userEvent.click(screen.getByTitle(title));
    expect(mockEdit).toHaveBeenCalledExactlyOnceWith([
      [SET_TRACK_PITCH, { trackId, semitones }],
    ]);
  });

  it.each([
    [undefined, '0'],
    [3, '+3'],
    [-2, '−2'],
  ])('shows %s as %s', (pitchSemitones, text) => {
    renderDrawer([mockTrack({ trackId, pitchSemitones })]);
    expect(screen.getByTitle('Reset pitch')).toHaveTextContent(text);
  });

  it('stops at an octave', () => {
    renderDrawer([mockTrack({ trackId, pitchSemitones: 12 })]);
    expect(screen.getByTitle('Raise pitch')).toBeDisabled();
    expect(screen.getByTitle('Lower pitch')).toBeEnabled();
  });
});
