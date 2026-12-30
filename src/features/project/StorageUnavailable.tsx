import { Button } from '../../shared/ui/button';
import PageNotice from '../../shared/layout/PageNotice';

/** In place of projects that are probably there, but cannot be read. */
const StorageUnavailable = () => (
  <PageNotice role="alert">
    <p>
      The storage of this browser could not be opened, so your projects cannot
      be shown. That does not mean that they are gone.
    </p>
    <Button variant="secondary" onClick={() => window.location.reload()}>
      Reload
    </Button>
  </PageNotice>
);

export default StorageUnavailable;
