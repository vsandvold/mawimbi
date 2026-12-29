import { type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './EditStatus.css';

/** In the timeline, beside the transport buttons. There while a drawer is. */
export type StatusSlot = HTMLElement | null;

type EditStatusProps = { slot: StatusSlot; name: string; detail: ReactNode };

/** What is selected, and what was changed about it. */
const EditStatus = ({ slot, name, detail }: EditStatusProps) =>
  slot &&
  createPortal(
    <>
      <span className="edit-status__name">{name}</span>
      {detail && <span className="edit-status__detail">{detail}</span>}
    </>,
    slot,
  );

export default EditStatus;
