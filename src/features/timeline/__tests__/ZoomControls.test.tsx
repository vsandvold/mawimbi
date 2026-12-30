import { fireEvent, render } from '@testing-library/react';
import AudioService from '../../audio/AudioService';
import {
  MAX_PIXELS_PER_SECOND,
  MIN_PIXELS_PER_SECOND,
  getPixelsPerSecond,
  setWidestZoom,
  setZoom,
  resetZoom,
} from '../zoomSignals';
import ZoomControls from '../ZoomControls';

const audioService = AudioService.getInstance();
const playbackService = audioService.playbackService;
const recordingService = audioService.recordingService;

afterEach(() => {
  resetZoom();
  playbackService.reset();
  recordingService.reset();
});

it('renders zoom in and zoom out buttons', () => {
  const { getByTitle } = render(<ZoomControls drawerHeight={0} />);

  expect(getByTitle('Zoom in')).toBeInTheDocument();
  expect(getByTitle('Zoom out')).toBeInTheDocument();
});

it('increases zoom when zoom in is clicked', () => {
  const before = getPixelsPerSecond();
  const { getByTitle } = render(<ZoomControls drawerHeight={0} />);

  fireEvent.click(getByTitle('Zoom in'));

  expect(getPixelsPerSecond()).toBeGreaterThan(before);
});

it('decreases zoom when zoom out is clicked', () => {
  const before = getPixelsPerSecond();
  const { getByTitle } = render(<ZoomControls drawerHeight={0} />);

  fireEvent.click(getByTitle('Zoom out'));

  expect(getPixelsPerSecond()).toBeLessThan(before);
});

it('disables zoom in at maximum zoom', () => {
  setZoom(MAX_PIXELS_PER_SECOND);
  const { getByTitle } = render(<ZoomControls drawerHeight={0} />);

  expect(getByTitle('Zoom in')).toBeDisabled();
});

it('disables zoom out at minimum zoom', () => {
  setZoom(MIN_PIXELS_PER_SECOND);
  const { getByTitle } = render(<ZoomControls drawerHeight={0} />);

  expect(getByTitle('Zoom out')).toBeDisabled();
});

it('zooms out until the whole song shows', () => {
  setWidestZoom(1);
  setZoom(MIN_PIXELS_PER_SECOND);
  const { getByTitle } = render(<ZoomControls drawerHeight={0} />);

  while (!getByTitle('Zoom out').hasAttribute('disabled')) {
    fireEvent.click(getByTitle('Zoom out'));
  }
  expect(getPixelsPerSecond()).toBe(1);
});

it('disables both zoom buttons during recording', () => {
  recordingService.arm();
  const { getByTitle } = render(<ZoomControls drawerHeight={0} />);

  expect(getByTitle('Zoom in')).toBeDisabled();
  expect(getByTitle('Zoom out')).toBeDisabled();
});
