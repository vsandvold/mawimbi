import classNames from 'classnames';
import { type ReactNode } from 'react';
import './PageNotice.css';

type PageNoticeProps = {
  children: ReactNode;
  role?: 'alert' | 'status';
  /** Waits a moment, for what is probably over before one can read it. */
  isLate?: boolean;
};

/** In the middle of a page that has nothing else to show. */
const PageNotice = ({ children, role, isLate }: PageNoticeProps) => (
  <div
    className={classNames('page-notice', { 'page-notice--late': isLate })}
    role={role}
  >
    {children}
  </div>
);

export default PageNotice;
