import { ArrowUp } from 'lucide-react';
import { type FormEvent } from 'react';
import { Button } from '../../shared/ui/button';

type AgentFormProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  isDisabled: boolean;
};

const AgentForm = (props: AgentFormProps) => {
  const { label, value, onChange, onSubmit, isDisabled } = props;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (value.trim() === '' || isDisabled) return;
    onSubmit();
    // Closes the on-screen keyboard, which covers the answer's surroundings.
    (document.activeElement as HTMLElement | null)?.blur();
  };

  return (
    <form className="agent-form" onSubmit={handleSubmit}>
      <input
        className="agent-form__field"
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        enterKeyHint="send"
      />
      <Button
        type="submit"
        size="icon-lg"
        className="agent-form__send"
        aria-label="Send"
        disabled={value.trim() === '' || isDisabled}
      >
        <ArrowUp />
      </Button>
    </form>
  );
};

export default AgentForm;
