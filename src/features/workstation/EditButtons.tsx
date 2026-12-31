import { type ReactNode } from 'react';
import { Button } from '../../shared/ui/button';

type ButtonProps = {
  onClick: () => void;
  disabled?: boolean;
};

type ActionButtonProps = ButtonProps & {
  label: string;
  icon?: ReactNode;
  title?: string;
  'aria-pressed'?: boolean;
  'aria-expanded'?: boolean;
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
