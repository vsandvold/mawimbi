// What the timeline tells the edit sheet when a finger holds the selection and
// drags it (spec 014, decision 4). Without the sheet, nobody answers.

/** What a drag or a second finger changes. */
export type HeldChange = 'pitch' | 'time' | 'length';

export type PartEditor = {
  /** What there is to hold, as in "Phrase 5", or null for nothing. */
  getHeldName: () => string | null;
  /**
   * Shows what the change would be, and returns how to say it, or why it cannot
   * be. `amount` is in steps from where it was, and for length a ratio.
   */
  change: (kind: HeldChange, amount: number) => string;
  /** Makes it an edit. */
  commit: () => void;
  /** All is as it was. */
  revert: () => void;
};

let partEditor: PartEditor | null = null;

export function getPartEditor(): PartEditor | null {
  return partEditor;
}

/** Returns how to take it back. */
export function registerPartEditor(editor: PartEditor): () => void {
  partEditor = editor;
  return () => {
    if (partEditor === editor) partEditor = null;
  };
}
