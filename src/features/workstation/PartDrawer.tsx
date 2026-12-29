import { type ReactNode } from 'react';
import { type FocusSheet } from '../timeline/timelineTrackTier';
import './PartDrawer.css';

export type DrawerName = NonNullable<FocusSheet>;

type Height = { usual: number; onShortScreen: number };

/** Edit has a row of buttons above its sliders. */
export const PART_DRAWER_HEIGHT_PX: Record<DrawerName, Height> = {
  edit: { usual: 168, onShortScreen: 112 },
  effects: { usual: 118, onShortScreen: 62 },
};

type PartDrawerProps = {
  drawer: DrawerName;
  /** What one can do beside the sliders. */
  actions?: ReactNode;
  /** Four sliders. */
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

/** Two by two, or side by side on a short screen. */
export const SliderGrid = ({ children }: { children: ReactNode }) => (
  <div className="part-drawer__sliders">{children}</div>
);

export default PartDrawer;
