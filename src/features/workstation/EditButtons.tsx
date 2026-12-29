import { type ReactNode } from 'react';

type ButtonProps = {
  onClick: () => void;
  disabled?: boolean;
};

type IconButtonProps = ButtonProps & { title: string; children: ReactNode };

export const IconButton = ({ title, children, ...props }: IconButtonProps) => (
  <button
    type="button"
    className="part-drawer__button part-drawer__button--icon"
    title={title}
    aria-label={title}
    {...props}
  >
    {children}
  </button>
);

type ToggleButtonProps = ActionButtonProps & { isOn: boolean };

export const ToggleButton = ({
  label,
  icon,
  isOn,
  ...props
}: ToggleButtonProps) => (
  <button
    type="button"
    className="part-drawer__button"
    aria-pressed={isOn}
    {...props}
  >
    {icon}
    {label}
  </button>
);

type ActionButtonProps = ButtonProps & {
  label: string;
  icon?: ReactNode;
  title?: string;
};

export const ActionButton = ({ label, icon, ...props }: ActionButtonProps) => (
  <button type="button" className="part-drawer__button" {...props}>
    {icon}
    {label}
  </button>
);
