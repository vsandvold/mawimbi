import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { useFileDropzone } from '../../../shared/dropzone/useFileDropzone';
import { mockTrack } from '../../../testUtils';
import Workstation from '../Workstation';
import {
  useClassificationSync,
  useCountIn,
  useSpacebarPlaybackToggle,
  useTempoSync,
  useTotalTime,
} from '../workstationEffects';

vi.mock('../EmptyTimeline', () => ({
  default: () => <div data-testid="empty-timeline"></div>,
}));
vi.mock('../Mixer');
vi.mock('../../agent/AgentBottomSheet', () => ({ default: () => null }));
vi.mock('../../agent/useAgentChat', () => ({
  useCancelAgentRequest: () => vi.fn(),
  useIsAfterSignIn: () => false,
}));
vi.mock('../../../shared/bottomSheet/BottomSheet', () => ({
  default: ({ title }: { title: string }) => (
    <div data-testid="bottom-sheet">{title}</div>
  ),
}));
vi.mock('../../stringmode/StringTimeline', () => ({
  default: () => <div data-testid="string-timeline"></div>,
}));
vi.mock('../ToolbarBottomSheet', () => ({
  default: () => <div data-testid="toolbar-bottom-sheet"></div>,
}));

vi.mock('../workstationEffects', () => mockWorkstationEffects());

vi.mock('../../../shared/dropzone/useFileDropzone', () => ({
  useFileDropzone: vi.fn(() => ({
    isDragActive: false,
    isDragAccept: false,
    isDragReject: false,
    rootProps: {},
    inputProps: {},
  })),
}));

const defaultProps = {
  recordingColor: { r: 77, g: 238, b: 234 },
  tracks: [],
  uploadFile: vi.fn(),
  isFullscreen: false,
  toggleFullscreen: vi.fn(),
  isLogOverlayOpen: false,
  toggleLogOverlay: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  canUndo: false,
  canRedo: false,
  exportMix: vi.fn(),
  canExport: true,
  saveProjectFile: vi.fn(),
  canSaveProjectFile: true,
};

const defaultTrack = mockTrack();

it('renders empty timeline when tracks are empty', () => {
  const { getByTestId } = render(
    <Workstation {...{ ...defaultProps, tracks: [] }} />,
  );

  expect(getByTestId('empty-timeline')).toBeInTheDocument();
});

it('renders the timeline when tracks are non-empty', async () => {
  const { findByTestId } = render(
    <Workstation {...{ ...defaultProps, tracks: [defaultTrack] }} />,
  );

  // Its code is loaded on demand.
  expect(await findByTestId('string-timeline')).toBeInTheDocument();
});

it('renders mixer, effects, edit, lyrics, and recording bottom sheets', () => {
  const { getAllByTestId } = render(<Workstation {...defaultProps} />);

  const sheets = getAllByTestId('bottom-sheet');

  expect(sheets).toHaveLength(5);
  expect(sheets[0]).toHaveTextContent('Mixer');
  expect(sheets[1]).toHaveTextContent('Effects');
  expect(sheets[2]).toHaveTextContent('Edit notes');
  expect(sheets[3]).toHaveTextContent('Lyrics');
  expect(sheets[4]).toHaveTextContent('Recording');
});

it('renders dropzone hidden by default', () => {
  const { container } = render(<Workstation {...defaultProps} />);

  const dropzone = container.querySelector('.editor__dropzone');

  expect(dropzone).toHaveClass('editor__dropzone--hidden');
});

it('uses workstation effect hooks', () => {
  render(<Workstation {...defaultProps} />);

  expect(useFileDropzone).toHaveBeenCalled();
  expect(useSpacebarPlaybackToggle).toHaveBeenCalled();
  expect(useClassificationSync).toHaveBeenCalled();
  expect(useTempoSync).toHaveBeenCalled();
  expect(useTotalTime).toHaveBeenCalled();
  expect(useCountIn).toHaveBeenCalled();
});

function mockWorkstationEffects() {
  return {
    useClassificationSync: vi.fn(),
    useCountIn: vi.fn(() => null),
    useSpacebarPlaybackToggle: vi.fn(),
    useTempoSync: vi.fn(),
    useTotalTime: vi.fn(),
    useMicrophone: vi.fn(),
    useToggleMonitoring: vi.fn(() => vi.fn()),
  };
}
