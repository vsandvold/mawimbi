import { createContext, useContext } from 'react';
import type ProjectHistory from './ProjectHistory';

export const ProjectEdit = createContext<ProjectHistory['edit']>(() => ({
  ok: true,
  changed: false,
}));

const useProjectEdit = () => {
  return useContext(ProjectEdit);
};

export default useProjectEdit;
