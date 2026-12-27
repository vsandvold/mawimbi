import React, { createContext, useContext } from 'react';
import { type ReportedAction } from './projectPageReducer';

export const ProjectDispatch = createContext<React.Dispatch<ReportedAction>>(
  () => {},
);

const useProjectDispatch = () => {
  return useContext(ProjectDispatch);
};

export default useProjectDispatch;
