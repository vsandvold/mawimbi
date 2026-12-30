import { createContext, useContext } from 'react';
import { type Curves } from '../tracks/curves';

/** Those of the open project, or `undefined` without any. */
export const MixCurves = createContext<Curves | undefined>(undefined);

export const useMixCurves = () => useContext(MixCurves);
