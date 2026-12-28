import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useNavigate } from 'react-router-dom';
import { afterEach, beforeAll, vi } from 'vitest';
import type { StoredProject } from '../../storage/ProjectStorageService';
import HomePage from '../HomePage';

// matchMedia is used by responsive components
beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

const {
  mockListProjects,
  mockDeleteProject,
  mockGetStorageEstimate,
  mockIsStorageKept,
} = vi.hoisted(() => ({
  mockListProjects: vi.fn(),
  mockDeleteProject: vi.fn(),
  mockGetStorageEstimate: vi.fn(),
  mockIsStorageKept: vi.fn(),
}));

vi.mock('../../storage/ProjectStorageService', () => ({
  listProjects: mockListProjects,
  deleteProject: mockDeleteProject,
  getStorageEstimate: mockGetStorageEstimate,
  isStorageKept: mockIsStorageKept,
}));

const PROJECT_A: StoredProject = {
  id: 'project-a',
  title: 'My Song',
  tracks: [
    {
      trackId: 'track-1',
      color: { r: 77, g: 238, b: 234 },
      fileName: 'drums.wav',
      index: 0,
      startTime: 0,
    },
    {
      trackId: 'track-2',
      color: { r: 116, g: 238, b: 21 },
      fileName: 'bass.wav',
      index: 1,
      startTime: 0,
    },
  ],
  nextColorId: 2,
  nextIndex: 2,
  createdAt: Date.now() - 3_600_000,
  updatedAt: Date.now() - 60_000,
};

const PROJECT_B: StoredProject = {
  id: 'project-b',
  title: 'Demo',
  tracks: [],
  nextColorId: 0,
  nextIndex: 0,
  createdAt: Date.now() - 86_400_000,
  updatedAt: Date.now() - 86_400_000,
};

function setupMocks(
  projects: StoredProject[] = [],
  estimate: StorageEstimate = { usage: 1024, quota: 1073741824 },
) {
  mockListProjects.mockResolvedValue(projects);
  mockDeleteProject.mockResolvedValue(undefined);
  mockGetStorageEstimate.mockResolvedValue(estimate);
  mockIsStorageKept.mockResolvedValue(false);
}

it('shows empty state when no projects exist', async () => {
  setupMocks([]);
  render(<HomePage />);

  await waitFor(() => {
    expect(screen.getByText('Mawimbi')).toBeInTheDocument();
  });
  expect(
    screen.getByText('No projects yet. Create one to get started.'),
  ).toBeInTheDocument();
  expect(screen.getByText('Create Project')).toBeInTheDocument();
});

it('says so when the projects cannot be read, instead of that there are none', async () => {
  setupMocks();
  mockListProjects.mockRejectedValue(new DOMException('no', 'UnknownError'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<HomePage />);

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'That does not mean that they are gone.',
  );
  expect(screen.queryByText(/No projects yet/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
});

it('renders project list with track count and relative time', async () => {
  setupMocks([PROJECT_A, PROJECT_B]);
  render(<HomePage />);

  await waitFor(() => {
    expect(screen.getByText('My Song')).toBeInTheDocument();
  });
  expect(screen.getByText('Demo')).toBeInTheDocument();
  expect(screen.getByText('2 tracks')).toBeInTheDocument();
  expect(screen.getByText('0 tracks')).toBeInTheDocument();
  expect(screen.getByText('1 minute ago')).toBeInTheDocument();
  expect(screen.getByText('1 day ago')).toBeInTheDocument();
});

it('navigates to new project with UUID on create', async () => {
  setupMocks([PROJECT_A]);
  render(<HomePage />);

  await waitFor(() => {
    expect(screen.getByLabelText('New project')).toBeInTheDocument();
  });

  fireEvent.click(screen.getByLabelText('New project'));

  const navigate = useNavigate();
  expect(navigate).toHaveBeenCalledWith(
    expect.stringMatching(
      /^\/project\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    ),
  );
});

it('navigates to new project from empty state', async () => {
  setupMocks([]);
  render(<HomePage />);

  await waitFor(() => {
    expect(screen.getByText('Create Project')).toBeInTheDocument();
  });

  fireEvent.click(screen.getByText('Create Project'));

  const navigate = useNavigate();
  expect(navigate).toHaveBeenCalledWith(
    expect.stringMatching(
      /^\/project\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    ),
  );
});

it('opens a project on click', async () => {
  setupMocks([PROJECT_A]);
  render(<HomePage />);

  await waitFor(() => {
    expect(screen.getByText('My Song')).toBeInTheDocument();
  });

  fireEvent.click(screen.getByText('My Song'));

  const navigate = useNavigate();
  expect(navigate).toHaveBeenCalledWith('/project/project-a');
});

it('deletes a project after confirmation', async () => {
  setupMocks([PROJECT_A, PROJECT_B]);
  render(<HomePage />);

  await waitFor(() => {
    expect(screen.getByText('My Song')).toBeInTheDocument();
  });

  const deleteButtons = screen.getAllByLabelText('Delete project');
  fireEvent.click(deleteButtons[0]);

  // AlertDialog should appear
  await waitFor(() => {
    expect(screen.getByText('Delete project?')).toBeInTheDocument();
  });

  // Confirm via the destructive action button in the AlertDialog
  const confirmButtons = screen.getAllByRole('button', { name: 'Delete' });
  const confirmButton = confirmButtons.find(
    (btn) => btn.closest('[data-slot="alert-dialog-content"]') !== null,
  )!;
  fireEvent.click(confirmButton);

  await waitFor(() => {
    expect(mockDeleteProject).toHaveBeenCalledWith('project-a');
  });

  // Project should be removed from the list
  await waitFor(() => {
    expect(screen.queryByText('My Song')).not.toBeInTheDocument();
  });
});

it('displays storage usage when projects exist', async () => {
  setupMocks([PROJECT_A], { usage: 47185920, quota: 2147483648 });
  render(<HomePage />);

  await waitFor(() => {
    expect(screen.getByText('Using 45.0 MB of 2.0 GB')).toBeInTheDocument();
  });
});

describe('whether the browser keeps the projects', () => {
  const KEPT = 'Your browser keeps these projects.';
  const AT_RISK =
    "Your browser may delete these projects if you don't visit for a while.";
  const HOME_SCREEN_HINT = ' Opening Mawimbi from the Home Screen helps.';
  const COPY_HINT =
    ' To keep a copy, open a project and save a project file from the "More" menu.';
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)';
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
  const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9)';

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    { device: 'iPhone', userAgent: IPHONE, touch: 5, kept: true, text: KEPT },
    {
      device: 'iPhone',
      userAgent: IPHONE,
      touch: 5,
      kept: false,
      text: AT_RISK + HOME_SCREEN_HINT + COPY_HINT,
    },
    {
      device: 'iPad',
      userAgent: MAC,
      touch: 5,
      kept: false,
      text: AT_RISK + HOME_SCREEN_HINT + COPY_HINT,
    },
    {
      device: 'Mac',
      userAgent: MAC,
      touch: 0,
      kept: false,
      text: AT_RISK + COPY_HINT,
    },
    {
      device: 'Android',
      userAgent: ANDROID,
      touch: 5,
      kept: false,
      text: AT_RISK + COPY_HINT,
    },
  ])('$device, kept: $kept', async ({ userAgent, touch, kept, text }) => {
    vi.stubGlobal('navigator', { userAgent, maxTouchPoints: touch });
    setupMocks([PROJECT_A]);
    mockIsStorageKept.mockResolvedValue(kept);
    const { container } = render(<HomePage />);

    await waitFor(() =>
      expect(
        container.querySelector('.home__storage-safety'),
      ).toHaveTextContent(new RegExp(`^${text}$`)),
    );
  });
});

it('hides storage usage when no projects exist', async () => {
  setupMocks([], { usage: 0, quota: 2147483648 });
  render(<HomePage />);

  await waitFor(() => {
    expect(screen.getByText('Create Project')).toBeInTheDocument();
  });

  expect(screen.queryByText(/Using/)).not.toBeInTheDocument();
});
