import { type CSSProperties } from 'react';
import './CountIn.css';

type CountInProps = {
  beat: number;
  /** px. How much of the screen a panel covers from below. */
  covered?: number;
};

const CountIn = (props: CountInProps) => {
  const { beat, covered = 0 } = props;

  return (
    <div
      className="count-in"
      style={{ '--covered': `${covered}px` } as CSSProperties}
    >
      <span key={beat} className="count-in__beat">
        {beat}
      </span>
    </div>
  );
};

export default CountIn;
