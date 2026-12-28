import {
  type CSSProperties,
  forwardRef,
  useImperativeHandle,
  useRef,
} from 'react';
import { getPartEditor, type HeldChange } from '../selection/partEditor';

type Point = { x: number; y: number };

export type LiftedPartHandle = {
  /** `at` is where the finger is on the page. */
  lift: (at: Point) => void;
  drag: (kind: HeldChange, amount: number, at: Point) => void;
  letGo: (isReleased: boolean) => void;
};

const HAPTIC_MS = 8;
/** Between the text and the edge of the picture. */
const MARGIN_PX = 8;
/** With less room above the finger, below the song strip, the text is below it. */
const ROOM_ABOVE_PX = 150;

/**
 * A ring around the finger that holds the selection, and what it makes of it.
 * Hands the changes to the edit sheet, and sets no React state while the
 * finger moves.
 */
const LiftedPart = forwardRef<LiftedPartHandle, { style?: CSSProperties }>(
  ({ style }, ref) => {
    const layerRef = useRef<HTMLDivElement>(null);
    const markRef = useRef<HTMLDivElement>(null);
    const textRef = useRef<HTMLDivElement>(null);

    const show = (text: string, { x, y }: Point) => {
      const layer = layerRef.current!.getBoundingClientRect();
      const [left, top] = [x - layer.left, y - layer.top];
      const mark = markRef.current!;
      mark.hidden = false;
      mark.style.transform = `translate(${left}px, ${top}px)`;
      const label = textRef.current!;
      label.textContent = text;
      const room = label.offsetWidth / 2 + MARGIN_PX;
      const middle = Math.max(room, Math.min(left, layer.width - room));
      label.style.left = `${middle - left}px`;
      label.classList.toggle('lifted-part__text--below', top < ROOM_ABOVE_PX);
    };

    useImperativeHandle(ref, () => ({
      lift: (at) => {
        const name = getPartEditor()?.getHeldName();
        if (!name) return;
        navigator.vibrate?.(HAPTIC_MS);
        show(name, at);
      },
      drag: (kind, amount, at) => {
        const editor = getPartEditor();
        if (editor) show(editor.change(kind, amount), at);
      },
      letGo: (isReleased) => {
        markRef.current!.hidden = true;
        const editor = getPartEditor();
        if (isReleased) editor?.commit();
        else editor?.revert();
      },
    }));

    return (
      <div
        ref={layerRef}
        className="lifted-part"
        style={style}
        aria-hidden="true"
      >
        <div ref={markRef} className="lifted-part__mark" hidden>
          <div className="lifted-part__ring" />
          <div ref={textRef} className="lifted-part__text" />
        </div>
      </div>
    );
  },
);

LiftedPart.displayName = 'LiftedPart';

export default LiftedPart;
