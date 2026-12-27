// ProjectHistory — owns the open project and what can be undone.
//
// A store rather than React state, because `edit` checks a command against the
// project as it is now and answers at once. State in a React reducer is only
// visible after the next render (spec 011, decision 2).

import { checkEdit } from './checkEdit';
import {
  ADD_TRACK,
  projectReducer,
  reverseProjectAction,
  type EditCommand,
  type ProjectAction,
  type ProjectState,
  type ReportedAction,
} from './projectPageReducer';

const MAX_STEPS = 50;

export type EditResult =
  | { ok: true; changed: boolean }
  | { ok: false; commandIndex: number; reason: string };

// What undoes, or redoes, one edit: actions in the order to apply them. What
// the agent does for one request is one step, also over several edits (spec
// 012, decision 5).
type Step = { actions: ProjectAction[]; requestId?: string };

/** Where the changes of one request stand (spec 012, decision 5). */
export type RequestStatus = {
  isUndone: boolean;
  /** Undoing, or redoing, takes exactly this request. */
  canUndo: boolean;
  canRedo: boolean;
};

class ProjectHistory {
  private state: ProjectState;
  private past: Step[] = [];
  private future: Step[] = [];
  private readonly undoneRequestIds = new Set<string>();
  private readonly listeners = new Set<() => void>();

  constructor(initialState: ProjectState) {
    this.state = initialState;
  }

  // Arrow functions, because React and the controls get them on their own.

  readonly getState = (): ProjectState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  readonly getRequestStatus = (requestId: string): RequestStatus => ({
    isUndone: this.undoneRequestIds.has(requestId),
    canUndo: this.isLatestRequest(requestId),
    canRedo: this.future.at(-1)?.requestId === requestId,
  });

  // Applies all commands as one undo step, or none of them. They join the
  // latest step if that belongs to the same request.
  readonly edit = (commands: EditCommand[], requestId?: string): EditResult => {
    let state = this.state;
    const reverseActions: ProjectAction[] = [];

    for (const [commandIndex, command] of commands.entries()) {
      const reason = checkEdit(state, command);
      if (reason !== null) return { ok: false, commandIndex, reason };

      const reverse = reverseProjectAction(state, command);
      if (reverse === null || isSameAction(command, reverse)) continue;
      state = projectReducer(state, command);
      reverseActions.unshift(reverse);
    }

    const changed = !isSameProject(this.state, state);
    if (changed && this.isLatestRequest(requestId)) {
      this.commitToLatestStep(state, reverseActions);
    } else if (changed) {
      this.commit(state, { actions: reverseActions, requestId });
    }
    return { ok: true, changed };
  };

  // For what the app reports itself: a new track can be undone, but a result
  // of an analysis is nothing that the user did.
  readonly dispatch = (action: ReportedAction): void => {
    const state = projectReducer(this.state, action);
    if (action[0] === ADD_TRACK) {
      this.commit(state, {
        actions: [reverseProjectAction(this.state, action)!],
      });
    } else {
      this.setState(state);
    }
  };

  readonly undo = (): void => {
    const requestId = this.past.at(-1)?.requestId;
    this.moveStep(this.past, this.future);
    // A request that the user interrupted has another step further back.
    const isUndone = !this.past.some((step) => step.requestId === requestId);
    if (requestId && isUndone) this.undoneRequestIds.add(requestId);
  };

  readonly redo = (): void => {
    const requestId = this.future.at(-1)?.requestId;
    if (requestId) this.undoneRequestIds.delete(requestId);
    this.moveStep(this.future, this.past);
  };

  private isLatestRequest(requestId: string | undefined): boolean {
    return requestId !== undefined && this.past.at(-1)?.requestId === requestId;
  }

  private commitToLatestStep(
    state: ProjectState,
    reverseActions: ProjectAction[],
  ): void {
    const step = this.past.pop()!;
    const actions = [...reverseActions, ...step.actions];
    const isTakenBack = isSameProject(applyStep(state, actions).state, state);
    if (isTakenBack) {
      // Otherwise the next undo would do nothing.
      this.future = [];
      this.setState(state);
    } else {
      this.commit(state, { ...step, actions });
    }
  }

  private commit(state: ProjectState, reverseStep: Step): void {
    this.past.push(reverseStep);
    if (this.past.length > MAX_STEPS) this.past.shift();
    this.future = [];
    this.setState(state);
  }

  // The way back is computed now, not when the step was made. That is what
  // brings back a track with the instrument that was found in the meantime.
  private moveStep(from: Step[], to: Step[]): void {
    const step = from.pop();
    if (!step) return;

    const { state, reverseActions } = applyStep(this.state, step.actions);
    to.push({ ...step, actions: reverseActions });
    this.setState(state);
  }

  private setState(state: ProjectState): void {
    this.state = state;
    for (const listener of [...this.listeners]) listener();
  }
}

function applyStep(initialState: ProjectState, actions: ProjectAction[]) {
  let state = initialState;
  const reverseActions: ProjectAction[] = [];
  for (const action of actions) {
    const reverse = reverseProjectAction(state, action);
    if (reverse !== null) reverseActions.unshift(reverse);
    state = projectReducer(state, action);
  }
  return { state, reverseActions };
}

function isSameAction(command: EditCommand, reverse: ProjectAction): boolean {
  if (command[0] !== reverse[0]) return false;
  const payload = command[1] as Record<string, unknown>;
  return Object.entries(reverse[1]).every(
    ([key, value]) => payload[key] === value,
  );
}

// Catches commands that cancel each other out.
function isSameProject(a: ProjectState, b: ProjectState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export default ProjectHistory;
