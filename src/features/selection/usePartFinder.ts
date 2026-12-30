import { useLayoutEffect, useRef } from 'react';
import { type PartFinder, registerPartFinder } from './partFinder';

/** Answers the timeline for as long as the component is there. */
export function usePartFinder(finder: PartFinder): void {
  const latestRef = useRef(finder);
  latestRef.current = finder;
  useLayoutEffect(
    () =>
      registerPartFinder({
        findRest: (time) => latestRef.current.findRest(time),
        findView: () => latestRef.current.findView(),
        onOpen: (history) => latestRef.current.onOpen(history),
        onZoom: (history) => latestRef.current.onZoom(history),
      }),
    [],
  );
}
