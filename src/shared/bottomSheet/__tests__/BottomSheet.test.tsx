import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import BottomSheet from '../BottomSheet';

const history = {
  undo: vi.fn(),
  redo: vi.fn(),
  canUndo: true,
  canRedo: false,
};
const onOpenChange = vi.fn();

const show = (isLocked = false) =>
  render(
    <BottomSheet
      isOpen
      title="Mixer"
      history={history}
      isLocked={isLocked}
      onOpenChange={onOpenChange}
      onHeightChange={vi.fn()}
    >
      Content
    </BottomSheet>,
  );

it('has a header with its title, undo, redo and close, and nothing more', async () => {
  show();
  expect(screen.getByRole('heading')).toHaveTextContent(/^Mixer$/);
  const buttons = screen.getAllByRole('button');
  expect(buttons.map(({ title }) => title)).toEqual(['Undo', 'Redo', 'Close']);
  expect(screen.getByTitle('Redo')).toBeDisabled();
  await userEvent.click(screen.getByTitle('Undo'));
  expect(history.undo).toHaveBeenCalledOnce();
  await userEvent.click(screen.getByTitle('Close'));
  expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false);
});

it('can neither be closed nor undo anything while it is locked', () => {
  show(true);
  for (const button of screen.getAllByRole('button')) {
    expect(button).toBeDisabled();
  }
});
