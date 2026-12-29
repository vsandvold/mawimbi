import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockTrack } from '../../../testUtils';
import { MIN_TEMPO_CONFIDENCE } from '../../rhythm/tempo';
import {
  SET_MIX_EFFECT,
  SET_TRACK_ECHO_SYNC,
} from '../../project/projectPageReducer';
import { type Track, type TrackId } from '../../tracks/types';
import PartBottomSheet from '../PartBottomSheet';
import {
  type FocusStop,
  setTrackInFocus,
  stepFocus,
  WHOLE_MIX,
} from '../../selection/trackInFocus';

vi.mock('../../../shared/bottomSheet/BottomSheet', () => ({
  default: ({
    title,
    actions,
    children,
  }: Record<'title' | 'actions' | 'children', React.ReactNode>) => (
    <div>
      {title}
      {actions}
      {children}
    </div>
  ),
}));

const mockEdit = vi.fn();
vi.mock('../../project/useProjectEdit', () => ({
  default: () => mockEdit,
}));

const isHeard = vi.hoisted(() => vi.fn(() => true));
vi.mock('../useIsHeard', () => ({ useIsHeard: isHeard }));

afterEach(() => {
  setTrackInFocus(null);
  isHeard.mockReturnValue(true);
});

it('says in Effects that the sound of a part is being made', () => {
  isHeard.mockReturnValue(false);
  renderDrawer([mockTrack({ trackId: 'track-1' })]);
  expect(screen.getByRole('status')).toHaveTextContent('changing…');
});

const others = {
  onDrawerChange: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  canUndo: true,
  canRedo: false,
};

function renderDrawer(tracks: Track[], activeTrackId?: TrackId) {
  setTrackInFocus(activeTrackId ?? tracks[0].trackId);
  return render(
    <PartBottomSheet
      drawer="effects"
      onGoTo={vi.fn()}
      beats={[]}
      onOpenChange={vi.fn()}
      onHeightChange={vi.fn()}
      {...others}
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
  const STOPS: FocusStop[] = [WHOLE_MIX, 'track-1'];
  const goToMix = () => act(() => stepFocus(STOPS, 'previous'));
  const goToTrack = () => act(() => stepFocus(STOPS, 'next'));
  const getEcho = () => screen.getByRole('slider', { name: 'Echo' });

  it('says so, and nothing about a tempo', () => {
    renderDrawer([
      mockTrack({ trackId: 'track-1', tempo: { bpm: 120, confidence: 4 } }),
    ]);
    goToMix();
    expect(screen.getByText('The whole mix')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Echo sync' })).toBeNull();
  });

  it('gets the change of a slider, and no track does', async () => {
    renderDrawer([mockTrack({ trackId: 'track-1' })]);
    goToMix();
    act(() => getEcho().focus());
    await userEvent.keyboard('{ArrowRight}');
    expect(getEcho()).toHaveAttribute('aria-valuenow', '5');
    expect(mockEdit).toHaveBeenCalledExactlyOnceWith([
      [SET_MIX_EFFECT, { effectId: 'echo', amount: 5 }],
    ]);
    goToTrack();
    expect(getEcho()).toHaveAttribute('aria-valuenow', '0');
    // It was saved already.
    expect(mockEdit).toHaveBeenCalledOnce();
  });
});

describe('What it shares with the Edit drawer', () => {
  it('goes to Edit, and undoes', async () => {
    renderDrawer([mockTrack({ trackId: 'track-1' })]);
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(others.onDrawerChange).toHaveBeenCalledExactlyOnceWith('edit');
    await userEvent.click(screen.getByTitle('Undo'));
    expect(others.undo).toHaveBeenCalledOnce();
    expect(screen.getByTitle('Redo')).toBeDisabled();
  });
});
