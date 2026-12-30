import { Route, Routes, useLocation } from 'react-router-dom';
import HomePage from './features/home/HomePage';
import ProjectPage from './features/workstation/ProjectPage';
import SettingsPage from './features/settings/SettingsPage';
import { FloatingBackButton } from './shared/layout/BackButton';
import { PageContent, PageLayout } from './shared/layout/PageLayout';
import PageNotice from './shared/layout/PageNotice';

const App = () => {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/project/:id" element={<ProjectPage />} />
      <Route path="/settings" element={<SettingsPage />} />
      <Route path="*" element={<NoMatch />} />
    </Routes>
  );
};

const NoMatch = () => {
  const location = useLocation();

  return (
    <PageLayout>
      <PageContent>
        <PageNotice>
          <p>There is no page at {location.pathname}</p>
        </PageNotice>
      </PageContent>
      <FloatingBackButton />
    </PageLayout>
  );
};

export default App;
