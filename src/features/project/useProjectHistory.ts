import { useState, useSyncExternalStore } from 'react';
import ProjectHistory from './ProjectHistory';
import { type ProjectState } from './projectPageReducer';

const useProjectHistory = (initialState: ProjectState) => {
  const [history] = useState(() => new ProjectHistory(initialState));
  const state = useSyncExternalStore(history.subscribe, history.getState);

  return {
    history,
    state,
    // Every step changes the state, so these are never stale.
    canUndo: history.canUndo,
    canRedo: history.canRedo,
  };
};

export default useProjectHistory;
