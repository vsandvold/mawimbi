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
const SMALL_SCREEN_BREAKPOINT = 425;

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
  snapPoints?: number[];
  /** Opening height, for content that needs less than usual. */
  snapPoint?: number;
  /** Opening height on a short screen, for content that needs more. */
  smallSnapPoint?: number;
  /** Distance from the bottom, to stay above an on-screen keyboard. */
  bottomInset?: number;
  children: ReactNode;
};

/**
 * All panels are this one. Its header holds the title, undo, redo and close,
 * and nothing more. Whatever else a panel needs is in its content.
 */
const BottomSheet = ({
  isOpen,
  onOpenChange,
  onHeightChange,
  title,
  history,
  isLocked = false,
  snapPoints: customSnapPoints,
  snapPoint = SNAP_POINT_PX,
  smallSnapPoint = SNAP_POINT_SMALL_PX,
  bottomInset = 0,
  children,
}: BottomSheetProps) => {
  const [defaultSnap, setDefaultSnap] = useState(() =>
    getDefaultSnap(snapPoint, smallSnapPoint),
  );
  const [sheetHeight, setSheetHeight] = useState(0);
  const isDraggingRef = useRef(false);

  // Also when the content needs more or less than before
  useEffect(() => {
    const handleResize = () =>
      setDefaultSnap(getDefaultSnap(snapPoint, smallSnapPoint));
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [snapPoint, smallSnapPoint]);

  const topSnap = Math.round(window.innerHeight * TOP_SNAP_RATIO);
  const snapPoints = useMemo(
    () => customSnapPoints ?? [0, defaultSnap, topSnap],
    [customSnapPoints, defaultSnap, topSnap],
  );
  const totalHeight = sheetHeight + HEADER_HEIGHT;

  // For timeline scaling, cap height at the default snap point.
  // Beyond that the sheet overlays the timeline.
  const heightCap = customSnapPoints
    ? customSnapPoints[customSnapPoints.length - 1]
    : defaultSnap;

  const handleHeightChange = useCallback(
    (height: number) => {
      setSheetHeight(height);
      const clamped = Math.min(height, heightCap);
      onHeightChange(clamped + HEADER_HEIGHT);
    },
    [onHeightChange, heightCap],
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

  // The initial open height is the first snap point for custom snap points,
  // or the default snap for built-in snap points.
  const initialSnap = customSnapPoints ? customSnapPoints[0] : defaultSnap;

  // Animate open/close
  useEffect(() => {
    if (isOpen) {
      setSheetHeight(initialSnap);
      setHeight(initialSnap);
      onHeightChange(initialSnap + HEADER_HEIGHT);
    } else {
      setSheetHeight(0);
      setHeight(0);
      onHeightChange(0);
    }
  }, [isOpen, initialSnap, setHeight, onHeightChange]);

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

function getDefaultSnap(snapPoint: number, smallSnapPoint: number): number {
  if (window.innerHeight < SMALL_SCREEN_BREAKPOINT) {
    return smallSnapPoint;
  }
  return snapPoint;
}

export default BottomSheet;
