import { Settings } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../shared/ui/button';

const SettingsButton = () => {
  const navigate = useNavigate();

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => navigate('/settings')}
      title="Settings"
    >
      <Settings />
    </Button>
  );
};

export default SettingsButton;
