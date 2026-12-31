// What the timeline tells the edit sheet when a finger holds the selection and
// drags it (spec 016). Without the sheet, nobody answers.

export type PartEditor = {
  /** What there is to hold, as in "Phrase 5", or null for nothing. */
  getHeldName: () => string | null;
  /**
   * Shows what the change would be, and returns how to say it, or why it cannot
   * be. The sheet knows what it is about. `distance` is how far the finger went
   * since, in pixels, more if positive.
   */
  change: (distance: number) => string;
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
