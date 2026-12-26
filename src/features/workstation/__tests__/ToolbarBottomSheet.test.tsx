import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import ToolbarBottomSheet from '../ToolbarBottomSheet';

const defaultProps = {
  isMixerOpen: false,
  isLyricsOpen: false,
  isEffectsOpen: false,
  isRecordingOpen: false,
  isRecordingLocked: false,
  isEmpty: false,
  onToggleMixer: vi.fn(),
  onToggleLyrics: vi.fn(),
  onToggleEffects: vi.fn(),
  uploadFile: vi.fn(),
  isFullscreen: false,
  toggleFullscreen: vi.fn(),
  isLogOverlayOpen: false,
  toggleLogOverlay: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
  canUndo: false,
  canRedo: false,
  onRewind: vi.fn(),
  onToggleRecording: vi.fn(),
  sheetOffset: 0,
};

async function openOverflowMenu() {
  await userEvent.click(screen.getByLabelText('More'));
}

it('offers the logs and nothing to tune', async () => {
  render(<ToolbarBottomSheet {...defaultProps} />);
  await openOverflowMenu();
  expect(await screen.findByText('View Logs')).toBeInTheDocument();
  expect(screen.queryByText(/tuning/i)).toBeNull();
});

it('disables the lyrics, mixer, and effects toggles while the recording lifecycle is locked', () => {
  render(<ToolbarBottomSheet {...defaultProps} isRecordingLocked={true} />);

  expect(screen.getByTitle('Show lyrics')).toBeDisabled();
  expect(screen.getByTitle('Show mixer')).toBeDisabled();
  expect(screen.getByTitle('Show effects')).toBeDisabled();
});
