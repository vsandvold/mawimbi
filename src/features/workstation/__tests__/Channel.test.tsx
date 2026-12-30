import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { getFocusedTracks } from '../../tracks/focusSignals';
import AudioService from '../../audio/AudioService';
import { resetAllSignals } from '../../tracks/__tests__/testUtils';
import { mockTrack } from '../../../testUtils';
import Channel from '../Channel';

const mockProjectEdit = vi.fn();

vi.mock('../../project/useProjectEdit', () => ({
  default: () => mockProjectEdit,
}));

const mockGetClassification = vi.fn().mockReturnValue(undefined);
const mockGetClassificationState = vi.fn().mockReturnValue('idle');
let mockDownloadProgress: number | null = null;

vi.mock('../../classification/useClassificationService', () => ({
  useClassificationService: () => ({
    classifications: new Map(),
    get downloadProgress() {
      return mockDownloadProgress;
    },
    getClassification: mockGetClassification,
    getClassificationState: mockGetClassificationState,
    removeClassification: vi.fn(),
    reset: vi.fn(),
  }),
}));

const trackService = AudioService.getInstance().trackService;

beforeEach(() => {
  trackService.createSignals('track-1');
  mockDownloadProgress = null;
});

afterEach(() => {
  resetAllSignals();
});

const defaultProps = {
  isMuted: false,
  track: mockTrack({ trackId: 'track-1' }),
};

it('renders without crashing', () => {
  render(<Channel {...defaultProps} />);
});

it('renders mute/solo button with On title by default', () => {
  const { getByTitle } = render(<Channel {...defaultProps} />);

  expect(getByTitle('On')).toBeInTheDocument();
});

it('renders a move button that does not look disabled', () => {
  const { getByTitle } = render(<Channel {...defaultProps} />);

  expect(getByTitle('Move')).toBeEnabled();
});

it('cycles from on to solo on first click', () => {
  const { getByTitle } = render(<Channel {...defaultProps} />);

  fireEvent.click(getByTitle('On'));

  const signals = trackService.getSignals('track-1')!;
  expect(signals.mute.value).toBe(false);
  expect(signals.solo.value).toBe(true);
});

it('cycles from solo to mute on second click', () => {
  const signals = trackService.getSignals('track-1')!;
  signals.solo.value = true;

  const { getByTitle } = render(<Channel {...defaultProps} />);

  fireEvent.click(getByTitle('Solo'));

  expect(signals.solo.value).toBe(false);
  expect(signals.mute.value).toBe(true);
});

it('cycles from mute to on on third click', () => {
  const signals = trackService.getSignals('track-1')!;
  signals.mute.value = true;

  const { getByTitle } = render(<Channel {...defaultProps} />);

  fireEvent.click(getByTitle('Muted'));

  expect(signals.mute.value).toBe(false);
  expect(signals.solo.value).toBe(false);
});

it('dispatches SET_TRACK_MUTE_SOLO when cycling from on to solo', () => {
  const { getByTitle } = render(<Channel {...defaultProps} />);

  fireEvent.click(getByTitle('On'));

  expect(mockProjectEdit).toHaveBeenCalledWith([
    ['SET_TRACK_MUTE_SOLO', { trackId: 'track-1', mute: false, solo: true }],
  ]);
});

it('dispatches a single SET_TRACK_MUTE_SOLO when cycling from mute to on', () => {
  const signals = trackService.getSignals('track-1')!;
  signals.mute.value = true;

  const { getByTitle } = render(<Channel {...defaultProps} />);

  fireEvent.click(getByTitle('Muted'));

  expect(mockProjectEdit).toHaveBeenCalledTimes(1);
  expect(mockProjectEdit).toHaveBeenCalledWith([
    ['SET_TRACK_MUTE_SOLO', { trackId: 'track-1', mute: false, solo: false }],
  ]);
});

it('shows Muted title when muted', () => {
  const signals = trackService.getSignals('track-1')!;
  signals.mute.value = true;

  const { getByTitle } = render(<Channel {...defaultProps} />);

  expect(getByTitle('Muted')).toBeInTheDocument();
});

it('shows Solo title when soloed', () => {
  const signals = trackService.getSignals('track-1')!;
  signals.solo.value = true;

  const { getByTitle } = render(<Channel {...defaultProps} />);

  expect(getByTitle('Solo')).toBeInTheDocument();
});

it('is switched on when muted', () => {
  const signals = trackService.getSignals('track-1')!;
  signals.mute.value = true;

  const { getByTitle } = render(<Channel {...defaultProps} />);

  const button = getByTitle('Muted').closest('button');
  expect(button).toHaveAttribute('aria-pressed', 'true');
});

it('is switched on when soloed', () => {
  const signals = trackService.getSignals('track-1')!;
  signals.solo.value = true;

  const { getByTitle } = render(<Channel {...defaultProps} />);

  const button = getByTitle('Solo').closest('button');
  expect(button).toHaveAttribute('aria-pressed', 'true');
});

it('is not switched on when the track plays normally', () => {
  const { getByTitle } = render(<Channel {...defaultProps} />);

  const button = getByTitle('On').closest('button');
  expect(button).toHaveAttribute('aria-pressed', 'false');
});

it('takes white in the dark theme when channel is muted via signal', () => {
  const signals = trackService.getSignals('track-1')!;
  signals.mute.value = true;

  const { container } = render(<Channel {...defaultProps} />);

  const channel = container.querySelector('.channel');
  expect(channel).toHaveClass('channel--white-on-dark');
});

it('takes white in the dark theme when externally muted (solo on another channel)', () => {
  const { container } = render(
    <Channel {...{ ...defaultProps, isMuted: true }} />,
  );

  const channel = container.querySelector('.channel');
  expect(channel).toHaveClass('channel--white-on-dark');
});

it('takes black on a light colour at full volume', () => {
  const { container } = render(
    <Channel {...{ ...defaultProps, isMuted: false }} />,
  );

  const channel = container.querySelector('.channel');
  expect(channel).not.toHaveClass('channel--white-on-dark');
});

it('takes white in both themes on a dark colour at full volume', () => {
  const track = mockTrack({
    trackId: 'track-1',
    color: { r: 0, g: 30, b: 255 },
  });
  const { container } = render(<Channel {...{ ...defaultProps, track }} />);

  expect(container.querySelector('.channel')).toHaveClass(
    'channel--white-on-dark',
    'channel--white-on-light',
  );
});

it('applies channel background color from track color', () => {
  const track = mockTrack({
    trackId: 'track-1',
    color: { r: 77, g: 238, b: 234 },
  });
  const { container } = render(<Channel {...{ ...defaultProps, track }} />);

  const channel = container.querySelector('.channel');
  expect(channel).toHaveStyle({
    '--track': 'rgb(77, 238, 234)',
    '--shown': '100%',
  });
});

it('shows nothing of its color when externally muted', () => {
  const track = mockTrack({
    trackId: 'track-1',
    color: { r: 77, g: 238, b: 234 },
  });
  const { container } = render(
    <Channel {...{ ...defaultProps, track, isMuted: true }} />,
  );

  const channel = container.querySelector('.channel');
  expect(channel).toHaveStyle({ '--shown': '0%' });
});

it('reads volume from signal store', () => {
  const signals = trackService.getSignals('track-1')!;
  expect(signals.volume.value).toBe(100);

  render(<Channel {...defaultProps} />);

  // Volume is read from signal, not from track props
  expect(signals.volume.value).toBe(100);
});

it('focuses track when volume slider is clicked without moving', () => {
  const { container } = render(<Channel {...defaultProps} />);

  const volumeSlider = container.querySelector('.channel__volume')!;
  fireEvent.pointerDown(volumeSlider);

  expect(getFocusedTracks()).toContain('track-1');
});

it('shows no icon in instrument div when classification is idle and no instrument prop', () => {
  const { container } = render(<Channel {...defaultProps} />);

  const instrumentDiv = container.querySelector('.channel__instrument');
  expect(instrumentDiv?.querySelector('svg')).not.toBeInTheDocument();
});

it('shows loading indicator in instrument div when classification is in progress', () => {
  mockGetClassificationState.mockReturnValue('classifying');

  const { container } = render(<Channel {...defaultProps} />);

  const instrumentDiv = container.querySelector('.channel__instrument');
  expect(instrumentDiv?.querySelector('svg')).toBeInTheDocument();
});

it('shows instrument icon in instrument div when classification is done', () => {
  mockGetClassification.mockReturnValue({ label: 'guitar', score: 0.85 });
  mockGetClassificationState.mockReturnValue('done');

  const { container } = render(<Channel {...defaultProps} />);

  const instrumentDiv = container.querySelector('.channel__instrument');
  expect(instrumentDiv?.querySelector('svg')).toBeInTheDocument();
});

it('shows instrument icon from track prop when service has no classification', () => {
  mockGetClassification.mockReturnValue(undefined);
  mockGetClassificationState.mockReturnValue('idle');

  const track = mockTrack({ trackId: 'track-1', instrument: 'drums' });
  const { container } = render(<Channel {...{ ...defaultProps, track }} />);

  const instrumentDiv = container.querySelector('.channel__instrument');
  expect(instrumentDiv?.querySelector('svg')).toBeInTheDocument();
});

// The track record is where a user's own correction lands (SET_INSTRUMENT
// from the dropdown below), so it outranks whatever the classifier said.
it('prefers the track instrument prop over a service classification', () => {
  mockGetClassification.mockReturnValue({ label: 'guitar', score: 0.85 });
  mockGetClassificationState.mockReturnValue('done');

  const track = mockTrack({ trackId: 'track-1', instrument: 'drums' });
  const { container } = render(<Channel {...{ ...defaultProps, track }} />);

  const instrumentButton = container.querySelector('.channel__instrument');
  expect(instrumentButton?.querySelector('svg')).toBeInTheDocument();
  expect(instrumentButton).toHaveAttribute('title', 'Drums');
});

it('shows the service classification while the track has no instrument yet', () => {
  mockGetClassification.mockReturnValue({ label: 'guitar', score: 0.85 });
  mockGetClassificationState.mockReturnValue('done');

  const track = mockTrack({ trackId: 'track-1' });
  const { container } = render(<Channel {...{ ...defaultProps, track }} />);

  expect(container.querySelector('.channel__instrument')).toHaveAttribute(
    'title',
    'Guitar',
  );
});

it('shows download progress percentage when model is downloading', () => {
  mockGetClassificationState.mockReturnValue('classifying');
  mockDownloadProgress = 45;

  const { container } = render(<Channel {...defaultProps} />);

  const progressEl = container.querySelector('.channel__download-progress');
  expect(progressEl).toBeInTheDocument();
  expect(progressEl?.textContent).toBe('45%');
});

it('shows loading spinner when classifying without download', () => {
  mockGetClassificationState.mockReturnValue('classifying');
  mockDownloadProgress = null;

  const { container } = render(<Channel {...defaultProps} />);

  const progressEl = container.querySelector('.channel__download-progress');
  expect(progressEl).not.toBeInTheDocument();

  const instrumentDiv = container.querySelector('.channel__instrument');
  expect(instrumentDiv?.querySelector('svg')).toBeInTheDocument();
});

it('sets title attribute with download progress', () => {
  mockGetClassificationState.mockReturnValue('classifying');
  mockDownloadProgress = 72;

  const { container } = render(<Channel {...defaultProps} />);

  const instrumentDiv = container.querySelector('.channel__instrument');
  expect(instrumentDiv).toHaveAttribute('title', 'Downloading model: 72%');
});

it('makes choosing an instrument an edit, which can be undone', async () => {
  const user = userEvent.setup();
  mockGetClassification.mockReturnValue({ label: 'guitar', score: 0.85 });
  mockGetClassificationState.mockReturnValue('done');

  const track = mockTrack({ trackId: 'track-1', instrument: 'guitar' });
  render(<Channel {...{ ...defaultProps, track }} />);

  const trigger = screen.getByTitle('Guitar');
  await user.click(trigger);

  const drumItem = await screen.findByText('Drums');
  await user.click(drumItem);

  expect(mockProjectEdit).toHaveBeenCalledWith([
    ['CHOOSE_INSTRUMENT', { trackId: 'track-1', instrument: 'drums' }],
  ]);
});
