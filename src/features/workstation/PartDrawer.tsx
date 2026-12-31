import { type ReactNode } from 'react';
import { type FocusSheet } from '../timeline/timelineTrackTier';
import './PartDrawer.css';

export type DrawerName = NonNullable<FocusSheet>;

type PartDrawerProps = {
  drawer: DrawerName;
  /** What one can do beside the sliders. */
  actions?: ReactNode;
  /** Sliders, or what takes their place. */
  children: ReactNode;
};

/** What the drawers Edit and Effects have in common (spec 014, decision 5). */
const PartDrawer = ({ drawer, actions, children }: PartDrawerProps) => (
  <div
    className={`part-drawer ${drawer === 'effects' ? 'effects-drawer' : 'edit-sheet'}`}
  >
    {actions && <div className="part-drawer__actions">{actions}</div>}
    {children}
  </div>
);

/** Below each other, or two by two on a short screen. */
export const SliderGrid = ({ children }: { children: ReactNode }) => (
  <div className="part-drawer__sliders">{children}</div>
);

export default PartDrawer;
