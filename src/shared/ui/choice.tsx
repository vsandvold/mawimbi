import { type ReactNode } from 'react';
import { RadioGroup } from 'radix-ui';
import { Button } from './button';

export type Choice<T extends string> = {
  value: T;
  label: string;
  icon: ReactNode;
};

type ChoiceGroupProps<T extends string> = {
  /** What is chosen. */
  label: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
};

/** One of a few, all in view. The arrow keys go through them. */
export function ChoiceGroup<T extends string>({
  label,
  value,
  choices,
  onChange,
}: ChoiceGroupProps<T>) {
  return (
    <RadioGroup.Root
      aria-label={label}
      className="flex gap-2"
      value={value}
      onValueChange={(chosen) => onChange(chosen as T)}
    >
      {choices.map((choice) => (
        <RadioGroup.Item key={choice.value} value={choice.value} asChild>
          <Button
            variant="secondary"
            size="icon"
            title={choice.label}
            aria-label={choice.label}
          >
            {choice.icon}
          </Button>
        </RadioGroup.Item>
      ))}
    </RadioGroup.Root>
  );
}
