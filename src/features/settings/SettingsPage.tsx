import { useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { isSignedIn, signOut } from '../agent/signIn';
import { type Theme, useTheme } from '../../shared/hooks/useTheme';
import { Button } from '../../shared/ui/button';
import { type Choice, ChoiceGroup } from '../../shared/ui/choice';
import BackButton from '../../shared/layout/BackButton';
import { PageContent, PageLayout } from '../../shared/layout/PageLayout';
import './SettingsPage.css';

const THEMES: Choice<Theme>[] = [
  { value: 'system', label: 'System', icon: <Monitor /> },
  { value: 'light', label: 'Light', icon: <Sun /> },
  { value: 'dark', label: 'Dark', icon: <Moon /> },
];

const SettingsPage = () => {
  const { theme, setTheme } = useTheme();
  const [canSignOut, setCanSignOut] = useState(isSignedIn);

  const handleSignOut = () => {
    signOut();
    setCanSignOut(false);
  };

  return (
    <PageLayout>
      <PageContent>
        <div className="settings">
          <div className="settings__header">
            <div className="settings__header-row">
              <BackButton />
              <h1 className="settings__title">Settings</h1>
            </div>
          </div>
          <div className="settings__body">
            <div className="settings__section">
              <div className="settings__item">
                <span className="settings__item-label">Application theme</span>
                <ChoiceGroup
                  label="Application theme"
                  value={theme}
                  choices={THEMES}
                  onChange={setTheme}
                />
              </div>
            </div>
            {canSignOut && (
              <div className="settings__section">
                <div className="settings__item">
                  <span className="settings__item-label">
                    Assistant, signed in with Google
                  </span>
                  <Button variant="secondary" onClick={handleSignOut}>
                    Sign out
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </PageContent>
    </PageLayout>
  );
};

export default SettingsPage;
