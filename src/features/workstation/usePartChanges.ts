import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Span } from '../arrange/arrangeParts';
import {
  type ClipsPreview,
  type CurvesPreview,
  previewClips,
  previewCurves,
} from '../selection/clipsPreview';
import { usePartEditor } from '../selection/usePartEditor';
import {
  type ChangeKind,
  dragValue,
  type EditMode,
  type Measure,
  type PartValues,
  sayChange,
} from './partChanges';

/** What a change makes of the song, before it is one. */
export type Outcome = {
  /** What is reached of what was asked for. */
  value: number;
  /** Of each track that it changes. */
  clips: ClipsPreview;
  /** The fades that it changes. */
  curves?: CurvesPreview;
  /** Where the part is then. */
  span: Span;
  /** Makes it an edit. */
  store: () => void;
};

type PartChangesOptions = {
  /** As one would call it, or null if there is nothing to hold. */
  name: string | null;
  values: PartValues;
  /** Why something cannot be changed, in a few words, or null if it can. */
  reasons: Record<ChangeKind, string | null>;
  measure: Measure;
  /** What a finger changes. */
  mode: EditMode;
  /** What each value makes of the part as it is now. */
  plan: (kind: ChangeKind) => (value: number) => Outcome;
  /** So that it stays the same part, while a finger changes it. */
  onHold: () => void;
  /** Every new value on the way. */
  onChange?: (kind: ChangeKind, value: number) => void;
  /** Another object once something else has changed the song. */
  basis: unknown;
};

type Change = {
  kind: ChangeKind;
  from: number;
  asked: number;
  plan: (value: number) => Outcome;
  outcome: Outcome | null;
};

/**
 * Changes a part by a slider or a finger that holds it. While it is
 * dragged, only the picture shows it. Letting go is one edit, and anything that
 * comes in between leaves the project as it was (spec 014, goal 8).
 */
export function usePartChanges(options: PartChangesOptions) {
  const { name, values, reasons, measure, mode, basis } = options;
  const changeRef = useRef<Change | null>(null);
  const [shown, setShown] = useState<
    (Omit<Outcome, 'store'> & { kind: ChangeKind }) | null
  >(null);

  const begin = (kind: ChangeKind): Change => {
    const from = values[kind];
    return { kind, from, asked: from, plan: options.plan(kind), outcome: null };
  };

  const drag = (kind: ChangeKind, value: number): number => {
    if (changeRef.current?.kind !== kind) {
      changeRef.current = begin(kind);
      options.onHold();
    }
    const change = changeRef.current;
    if (change.asked !== value) {
      change.asked = value;
      const outcome = change.plan(value);
      change.outcome = outcome;
      setShown({ kind, ...outcome });
      options.onChange?.(kind, outcome.value);
    }
    return change.outcome?.value ?? change.from;
  };

  const end = () => {
    const change = changeRef.current;
    changeRef.current = null;
    setShown(null);
    return change;
  };

  const revert = () => void end();

  const commit = () => {
    const change = end();
    if (change && change.asked !== change.from) change.outcome?.store();
  };

  usePartEditor({
    getHeldName: () => name,
    change: (distance) => {
      // Something came in between.
      if (name === null) return '';
      const reason = reasons[mode];
      if (reason !== null) return reason;
      const isGoingOn = changeRef.current?.kind === mode;
      const from = isGoingOn ? changeRef.current!.from : values[mode];
      const goal = dragValue(mode, measure, from, distance);
      // Exactly as it was, if the finger goes back there.
      const isMoved = goal !== dragValue(mode, measure, from, 0);
      return sayChange(mode, drag(mode, isMoved ? goal : from), measure);
    },
    commit,
    revert,
  });

  const revertRef = useRef(revert);
  revertRef.current = revert;
  useEffect(() => () => revertRef.current(), [basis]);

  useLayoutEffect(() => previewClips(shown?.clips ?? null), [shown]);
  useLayoutEffect(() => previewCurves(shown?.curves ?? null), [shown]);
  useLayoutEffect(
    () => () => {
      previewClips(null);
      previewCurves(null);
    },
    [],
  );

  return {
    values: shown ? { ...values, [shown.kind]: shown.value } : values,
    reasons,
    measure,
    mode,
    /** Where the part would be, while it is changed. */
    span: shown?.span ?? null,
    drag,
    commit,
    revert,
  };
}

export type PartChanges = ReturnType<typeof usePartChanges>;
