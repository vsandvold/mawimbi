import { useLayoutEffect, useRef } from 'react';
import { type PartEditor, registerPartEditor } from './partEditor';

/** Answers the timeline for as long as the component is there. */
export function usePartEditor(editor: PartEditor): void {
  const latestRef = useRef(editor);
  latestRef.current = editor;
  useLayoutEffect(
    () =>
      registerPartEditor({
        getHeldName: () => latestRef.current.getHeldName(),
        change: (kind, amount) => latestRef.current.change(kind, amount),
        commit: () => latestRef.current.commit(),
        revert: () => latestRef.current.revert(),
      }),
    [],
  );
}
