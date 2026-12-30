import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Redo, Undo, X } from 'lucide-react';
import { Button } from '../ui/button';
import './BottomSheet.css';
import { useBottomSheetDrag } from './useBottomSheetDrag';

// Handle and title row
const HEADER_HEIGHT = 56;

// Default snap point heights (px)
const SNAP_POINT_PX = 280;
const SNAP_POINT_SMALL_PX = 160;
// Also for the largest phones held sideways. PartDrawer.css has the same limit.
const SMALL_SCREEN_BREAKPOINT = 481;

// Near-top snap point (fraction of viewport)
const TOP_SNAP_RATIO = 0.85;

/** Those of the toolbar are behind the sheet. */
export type HistoryControls = {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
};

type BottomSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onHeightChange: (height: number) => void;
  title: string;
  history: HistoryControls;
  /** While it can neither be closed nor anything be undone. */
  isLocked?: boolean;
  /** Distance from the bottom, to stay above an on-screen keyboard. */
  bottomInset?: number;
  children: ReactNode;
};

/**
 * All panels are this one. Its header holds the title, undo, redo and close,
 * and nothing more, and all have the same heights. What a panel needs has to fit
 * into the smallest of them, or it has to scroll.
 */
const BottomSheet = ({
  isOpen,
  onOpenChange,
  onHeightChange,
  title,
  history,
  isLocked = false,
  bottomInset = 0,
  children,
}: BottomSheetProps) => {
  const [defaultSnap, setDefaultSnap] = useState(getDefaultSnap);
  const [sheetHeight, setSheetHeight] = useState(0);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    const handleResize = () => setDefaultSnap(getDefaultSnap());
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const topSnap = Math.round(window.innerHeight * TOP_SNAP_RATIO);
  const snapPoints = useMemo(
    () => [0, defaultSnap, topSnap],
    [defaultSnap, topSnap],
  );
  const totalHeight = sheetHeight + HEADER_HEIGHT;

  const handleHeightChange = useCallback(
    (height: number) => {
      setSheetHeight(height);
      // Beyond its usual height, the sheet overlays the timeline.
      const clamped = Math.min(height, defaultSnap);
      onHeightChange(clamped + HEADER_HEIGHT);
    },
    [onHeightChange, defaultSnap],
  );

  const handleClose = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const { handlePointerDown, handlePointerMove, handlePointerUp, setHeight } =
    useBottomSheetDrag({
      snapPoints,
      isDraggingRef,
      onHeightChange: handleHeightChange,
    });

  // Animate open/close
  useEffect(() => {
    if (isOpen) {
      setSheetHeight(defaultSnap);
      setHeight(defaultSnap);
      onHeightChange(defaultSnap + HEADER_HEIGHT);
    } else {
      setSheetHeight(0);
      setHeight(0);
      onHeightChange(0);
    }
  }, [isOpen, defaultSnap, setHeight, onHeightChange]);

  if (!isOpen) return null;

  return (
    <div
      className="bottom-sheet"
      style={{
        height: totalHeight,
        bottom: bottomInset,
        transition: isDraggingRef.current ? 'none' : undefined,
      }}
    >
      <div
        className="bottom-sheet__header"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div className="bottom-sheet__handle-bar" />
        <div className="bottom-sheet__title-row">
          <h2 className="bottom-sheet__title">{title}</h2>
          <div className="bottom-sheet__history">
            <Button
              variant="ghost"
              size="icon-lg"
              title="Undo"
              onClick={history.undo}
              disabled={isLocked || !history.canUndo}
            >
              <Undo />
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              title="Redo"
              onClick={history.redo}
              disabled={isLocked || !history.canRedo}
            >
              <Redo />
            </Button>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            className="bottom-sheet__close"
            title="Close"
            onClick={handleClose}
            disabled={isLocked}
          >
            <X size={16} />
          </Button>
        </div>
      </div>
      <div className="bottom-sheet__content" style={{ height: sheetHeight }}>
        {children}
      </div>
    </div>
  );
};

function getDefaultSnap(): number {
  if (window.innerHeight < SMALL_SCREEN_BREAKPOINT) {
    return SNAP_POINT_SMALL_PX;
  }
  return SNAP_POINT_PX;
}

export default BottomSheet;
