import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';
import { Drawer } from '@base-ui/react/drawer';
import { Redo, Undo, X } from 'lucide-react';
import { Button } from '../ui/button';
import { reportPanelDrag } from './panelMotion';
import './BottomSheet.css';

// Handle and title row
const HEADER_PX = 64;
const HEADER_SMALL_PX = 56;

// Default snap point heights (px)
const SNAP_POINT_PX = 280;
const SNAP_POINT_SMALL_PX = 160;
// Also for the largest phones held sideways. PartDrawer.css has the same limit.
const SMALL_SCREEN_BREAKPOINT = 481;

// Near-top snap point (fraction of viewport)
const TOP_SNAP_RATIO = 0.85;
/** Of the picture, so that one can see what the panel lies on. */
const MIN_ABOVE_PX = 48;

/** Only the header, the usual height, and most of the screen. */
type Snap = 0 | 1 | 2;
const DEFAULT_SNAP: Snap = 1;
type SnapPoints = [number, number, number];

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
const BottomSheet = ({ isOpen, ...props }: BottomSheetProps) =>
  isOpen ? <OpenSheet {...props} /> : null;

/** Dragging, snapping and Escape come from the library. */
const OpenSheet = ({
  onOpenChange,
  onHeightChange,
  title,
  history,
  isLocked = false,
  bottomInset = 0,
  children,
}: Omit<BottomSheetProps, 'isOpen'>) => {
  const snapPoints = useSnapPoints();
  const [snap, setSnap] = useState<Snap>(DEFAULT_SNAP);
  const [opener] = useState(findKeyboardOpener);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const measureRef = useVisibleHeight(snapPoints[DEFAULT_SNAP], onHeightChange);

  const handleSnapPointChange = (point: Drawer.Root.SnapPoint | null) => {
    const index = snapPoints.findIndex((height) => height === point);
    if (index >= 0) setSnap(index as Snap);
  };

  const handleOpenChange = (
    open: boolean,
    details: Drawer.Root.ChangeEventDetails,
  ) => {
    // An Escape that closes a menu, or lets go of a track, is meant for it.
    const isForContent =
      details.reason === 'escape-key' && details.event.defaultPrevented;
    if (isForContent) details.allowPropagation();
    if (isLocked || isForContent) details.cancel();
    else onOpenChange(open);
  };

  return (
    // In here instead of at the end of the page, where it would cover messages.
    <div ref={setContainer}>
      <Drawer.Root
        open
        onOpenChange={handleOpenChange}
        modal={false}
        disablePointerDismissal
        snapPoints={snapPoints}
        snapPoint={snapPoints[snap]}
        onSnapPointChange={handleSnapPointChange}
      >
        <Drawer.Portal container={container}>
          <Drawer.Viewport
            className="bottom-sheet-viewport"
            style={{ '--keyboard': `${bottomInset}px` } as CSSProperties}
          >
            <Drawer.Popup
              className="bottom-sheet-popup"
              style={getPosition(snapPoints, snap)}
              initialFocus={opener !== null}
              finalFocus={() => opener ?? false}
            >
              <div ref={measureRef} className="bottom-sheet">
                <div className="bottom-sheet__header">
                  <div className="bottom-sheet__handle-bar" />
                  <div className="bottom-sheet__title-row">
                    <Drawer.Title className="bottom-sheet__title">
                      {title}
                    </Drawer.Title>
                    <div className="bottom-sheet__history">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Undo"
                        onClick={history.undo}
                        disabled={isLocked || !history.canUndo}
                      >
                        <Undo />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Redo"
                        onClick={history.redo}
                        disabled={isLocked || !history.canRedo}
                      >
                        <Redo />
                      </Button>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Close"
                      onClick={() => onOpenChange(false)}
                      disabled={isLocked}
                    >
                      <X />
                    </Button>
                  </div>
                </div>
                {/* What is in here is scrolled and dragged itself. */}
                <div
                  className="bottom-sheet__content"
                  data-base-ui-swipe-ignore=""
                >
                  {children}
                </div>
              </div>
            </Drawer.Popup>
          </Drawer.Viewport>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
};

/**
 * How much of it is below the screen. The library says so as well, but only
 * after it has measured the panel, which is then drawn too high at first.
 */
function getPosition(snapPoints: SnapPoints, snap: Snap): CSSProperties {
  const height = snapPoints.at(-1)!;
  const hidden = height - snapPoints[snap];
  return { height, '--snap-offset': `${hidden}px` } as CSSProperties;
}

/**
 * What opened the panel, if that was a key. Only then does the focus move: after
 * a tap, a text field in the panel would bring up the keyboard.
 */
function findKeyboardOpener(): HTMLElement | null {
  const focused = document.activeElement;
  const isByKey = focused?.matches('button:focus-visible') ?? false;
  return isByKey ? (focused as HTMLElement) : null;
}

/**
 * Reports how much of the screen it takes at rest. While it is dragged, whoever
 * moves along hears of it through `panelMotion`, without a render per frame.
 */
function useVisibleHeight(
  usualHeight: number,
  onHeightChange: (height: number) => void,
) {
  useLayoutEffect(() => {
    onHeightChange(usualHeight);
  }, [usualHeight, onHeightChange]);
  useLayoutEffect(
    () => () => {
      reportPanelDrag(null);
      onHeightChange(0);
    },
    [onHeightChange],
  );

  return useCallback(
    (element: HTMLDivElement | null) => {
      if (!element) return;
      const popup = element.closest('.bottom-sheet-popup')!;
      let atRest = usualHeight;
      const observer = new ResizeObserver(() => {
        // Beyond its usual height, the sheet overlays the timeline.
        const height = Math.min(element.offsetHeight, usualHeight);
        if (popup.hasAttribute('data-swiping')) {
          reportPanelDrag(height - atRest);
          return;
        }
        atRest = height;
        reportPanelDrag(null);
        onHeightChange(height);
      });
      observer.observe(element);
      return () => observer.disconnect();
    },
    [usualHeight, onHeightChange],
  );
}

/** What a panel covers when it opens, without the edge below it. */
export function useUsualPanelHeight(): number {
  return useSnapPoints()[DEFAULT_SNAP];
}

function useSnapPoints(): SnapPoints {
  const [snapPoints, setSnapPoints] = useState(getSnapPoints);
  useEffect(() => {
    const handleResize = () => setSnapPoints(getSnapPoints());
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);
  return snapPoints;
}

function getSnapPoints(): SnapPoints {
  const { innerHeight } = window;
  const isSmall = innerHeight < SMALL_SCREEN_BREAKPOINT;
  const header = isSmall ? HEADER_SMALL_PX : HEADER_PX;
  const usual = isSmall ? SNAP_POINT_SMALL_PX : SNAP_POINT_PX;
  const highest = Math.min(
    header + Math.round(innerHeight * TOP_SNAP_RATIO),
    innerHeight - MIN_ABOVE_PX,
  );
  return [header, header + usual, highest];
}

export default BottomSheet;
