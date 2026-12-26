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

// What undoes, or redoes, one edit: actions in the order to apply them.
type Step = ProjectAction[];

class ProjectHistory {
  private state: ProjectState;
  private past: Step[] = [];
  private future: Step[] = [];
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

  // Applies all commands as one undo step, or none of them.
  readonly edit = (commands: EditCommand[]): EditResult => {
    let state = this.state;
    const reverseStep: Step = [];

    for (const [commandIndex, command] of commands.entries()) {
      const reason = checkEdit(state, command);
      if (reason !== null) return { ok: false, commandIndex, reason };

      const reverse = reverseProjectAction(state, command);
      if (reverse === null || isSameAction(command, reverse)) continue;
      state = projectReducer(state, command);
      reverseStep.unshift(reverse);
    }

    const changed = !isSameProject(this.state, state);
    if (changed) this.commit(state, reverseStep);
    return { ok: true, changed };
  };

  // For what the app reports itself: a new track can be undone, but a result
  // of an analysis is nothing that the user did.
  readonly dispatch = (action: ReportedAction): void => {
    const state = projectReducer(this.state, action);
    if (action[0] === ADD_TRACK) {
      this.commit(state, [reverseProjectAction(this.state, action)!]);
    } else {
      this.setState(state);
    }
  };

  readonly undo = (): void => this.moveStep(this.past, this.future);

  readonly redo = (): void => this.moveStep(this.future, this.past);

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

    let state = this.state;
    const reverseStep: Step = [];
    for (const action of step) {
      const reverse = reverseProjectAction(state, action);
      if (reverse !== null) reverseStep.unshift(reverse);
      state = projectReducer(state, action);
    }
    to.push(reverseStep);
    this.setState(state);
  }

  private setState(state: ProjectState): void {
    this.state = state;
    for (const listener of [...this.listeners]) listener();
  }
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
