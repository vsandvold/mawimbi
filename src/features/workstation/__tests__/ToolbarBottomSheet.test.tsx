import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import ToolbarBottomSheet from '../ToolbarBottomSheet';

const defaultProps = {
  isMixerOpen: false,
  isLyricsOpen: false,
  isEffectsOpen: false,
  isEditOpen: false,
  isRecordingOpen: false,
  isRecordingLocked: false,
  isEmpty: false,
  onToggleMixer: vi.fn(),
  onToggleLyrics: vi.fn(),
  onToggleEffects: vi.fn(),
  onToggleEdit: vi.fn(),
  onOpenAgent: vi.fn(),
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
  onRewind: vi.fn(),
  onToggleRecording: vi.fn(),
  sheetOffset: 0,
  onStatusSlotChange: vi.fn(),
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

it('disables the chat, lyrics, mixer, and effects toggles while the recording lifecycle is locked', () => {
  render(<ToolbarBottomSheet {...defaultProps} isRecordingLocked={true} />);

  expect(screen.getByTitle('Ask for a change')).toBeDisabled();
  expect(screen.getByTitle('Show lyrics')).toBeDisabled();
  expect(screen.getByTitle('Show mixer')).toBeDisabled();
  expect(screen.getByTitle('Show effects')).toBeDisabled();
});

const exportItem = () => screen.findByRole('menuitem', { name: 'Export mix' });
const saveItem = () =>
  screen.findByRole('menuitem', { name: 'Save project file' });

it('saves a project file', async () => {
  render(<ToolbarBottomSheet {...defaultProps} />);
  await openOverflowMenu();
  await userEvent.click(await saveItem());
  expect(defaultProps.saveProjectFile).toHaveBeenCalledOnce();
});

it.each([{ canSaveProjectFile: false }, { isRecordingLocked: true }])(
  'offers no project file with %o',
  async (props) => {
    render(<ToolbarBottomSheet {...defaultProps} {...props} />);
    await openOverflowMenu();
    expect(await saveItem()).toHaveAttribute('aria-disabled', 'true');
  },
);

it('exports the mix', async () => {
  render(<ToolbarBottomSheet {...defaultProps} />);
  await openOverflowMenu();
  await userEvent.click(await exportItem());
  expect(defaultProps.exportMix).toHaveBeenCalledOnce();
});

it.each([{ canExport: false }, { isRecordingLocked: true }])(
  'offers no export with %o',
  async (props) => {
    render(<ToolbarBottomSheet {...defaultProps} {...props} />);
    await openOverflowMenu();
    expect(await exportItem()).toHaveAttribute('aria-disabled', 'true');
  },
);
