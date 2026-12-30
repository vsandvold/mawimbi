import { type ReactNode } from 'react';
import { Button } from '../../shared/ui/button';

type ButtonProps = {
  onClick: () => void;
  disabled?: boolean;
};

type IconButtonProps = ButtonProps & {
  title: string;
  'aria-pressed'?: boolean;
  children: ReactNode;
};

export const IconButton = (props: IconButtonProps) => (
  <Button variant="secondary" size="bar" aria-label={props.title} {...props} />
);

type ActionButtonProps = ButtonProps & {
  label: string;
  icon?: ReactNode;
  title?: string;
  'aria-pressed'?: boolean;
};

export const ActionButton = ({ label, icon, ...props }: ActionButtonProps) => (
  <Button variant="secondary" size="tile" {...props}>
    {icon}
    {label}
  </Button>
);

type ToggleButtonProps = ActionButtonProps & { isOn: boolean };

export const ToggleButton = ({ isOn, ...props }: ToggleButtonProps) => (
  <ActionButton aria-pressed={isOn} {...props} />
);
