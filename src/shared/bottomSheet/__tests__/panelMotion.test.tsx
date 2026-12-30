import { render } from '@testing-library/react';
import { useRef } from 'react';
import { expect, it, vi } from 'vitest';
import BottomSheet from '../BottomSheet';
import { reportPanelDrag, useMoveWithPanel } from '../panelMotion';

const history = {
  undo: vi.fn(),
  redo: vi.fn(),
  canUndo: false,
  canRedo: false,
};

const Buttons = () => {
  const ref = useRef<HTMLDivElement>(null);
  useMoveWithPanel(ref, 0);
  return <div ref={ref} data-testid="buttons" />;
};

const page = (
  <>
    <Buttons />
    <BottomSheet
      isOpen
      title="Mixer"
      history={history}
      onOpenChange={vi.fn()}
      onHeightChange={vi.fn()}
    >
      Content
    </BottomSheet>
  </>
);

it('what stands on the panel goes where a finger drags it', () => {
  const { getByTestId } = render(page);
  reportPanelDrag(-30);
  expect(getByTestId('buttons').style.transform).toBe('translateY(30px)');
});

it('a page can be left while a panel is open', () => {
  const { unmount } = render(page);
  expect(unmount).not.toThrow();
});
