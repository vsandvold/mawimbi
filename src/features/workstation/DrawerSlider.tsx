import { type ComponentProps, type ReactNode } from 'react';
import { Slider } from '../../shared/ui/slider';
import './DrawerSlider.css';

type DrawerSliderProps = Omit<ComponentProps<typeof Slider>, 'className'> & {
  /** At the end of the row. */
  children?: ReactNode;
};

/** A slider with its name in front of it. */
const DrawerSlider = ({ children, ...props }: DrawerSliderProps) => (
  <div className="drawer-slider">
    <span className="drawer-slider__label" aria-hidden="true">
      {props.label}
    </span>
    <Slider {...props} className="drawer-slider__control" />
    {children}
  </div>
);

export default DrawerSlider;
