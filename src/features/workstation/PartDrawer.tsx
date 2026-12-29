import { type ReactNode } from 'react';
import { type FocusSheet } from '../timeline/timelineTrackTier';
import './PartDrawer.css';

/**
 * Three rows, or two on a short screen. The same for both drawers, so that the
 * picture stays when one goes from one to the other (spec 014, decision 2).
 */
export const PART_DRAWER_HEIGHT_PX = 218;
export const PART_DRAWER_SMALL_HEIGHT_PX = 112;

export type DrawerName = NonNullable<FocusSheet>;

type PartDrawerProps = {
  className?: string;
  /** Where one is: the path between its two arrows. */
  path: ReactNode;
  drawer: DrawerName;
  onDrawerChange: (drawer: DrawerName) => void;
  /** Beside the switch between the drawers: what one can do. */
  actions?: ReactNode;
  /** Four sliders. */
  children: ReactNode;
};

/** What the drawers Edit and Effects have in common (spec 014, decision 5). */
const PartDrawer = ({
  className = '',
  path,
  drawer,
  onDrawerChange,
  actions,
  children,
}: PartDrawerProps) => (
  <div className={`part-drawer ${className}`}>
    <div className="part-drawer__path">{path}</div>
    <div className="part-drawer__tabs" role="group" aria-label="Drawer">
      <Tab
        name="Edit"
        isOpen={drawer === 'edit'}
        onOpen={() => onDrawerChange('edit')}
      />
      <Tab
        name="Effects"
        isOpen={drawer === 'effects'}
        onOpen={() => onDrawerChange('effects')}
      />
    </div>
    <div className="part-drawer__actions">{actions}</div>
    {children}
  </div>
);

/** Two by two, or side by side on a short screen. */
export const SliderGrid = ({ children }: { children: ReactNode }) => (
  <div className="part-drawer__sliders">{children}</div>
);

type TabProps = { name: string; isOpen: boolean; onOpen: () => void };

const Tab = ({ name, isOpen, onOpen }: TabProps) => (
  <button
    type="button"
    className="part-drawer__button"
    aria-pressed={isOpen}
    onClick={isOpen ? undefined : onOpen}
  >
    {name}
  </button>
);

export default PartDrawer;
