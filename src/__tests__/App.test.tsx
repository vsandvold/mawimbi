import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import App from '../App';

vi.mock('../features/home/HomePage', () => ({
  default: () => <div data-testid="home-page"></div>,
}));
vi.mock('../features/workstation/ProjectPage', () => ({
  default: () => <div data-testid="project-page"></div>,
}));

it('renders route to home page', () => {
  const { getByTestId } = render(
    <MemoryRouter initialEntries={['/']}>
      <App />
    </MemoryRouter>,
  );

  expect(getByTestId('home-page')).toBeInTheDocument();
});

it('renders route to project page with id param', () => {
  const { getByTestId } = render(
    <MemoryRouter initialEntries={['/project/abc-123']}>
      <App />
    </MemoryRouter>,
  );

  expect(getByTestId('project-page')).toBeInTheDocument();
});

it('renders unknown route for /project without id', () => {
  const { queryByTestId } = render(
    <MemoryRouter initialEntries={['/project']}>
      <App />
    </MemoryRouter>,
  );

  expect(queryByTestId('project-page')).not.toBeInTheDocument();
});

it('says that there is no such page, and has a way back', () => {
  render(
    <MemoryRouter initialEntries={['/unknown/route']}>
      <App />
    </MemoryRouter>,
  );

  expect(screen.getByText(/There is no page at/)).toBeInTheDocument();
  expect(screen.getByTitle('Back')).toHaveAttribute('href', '/');
});
