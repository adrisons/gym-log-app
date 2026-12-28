import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useRef, useState } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { PageFocusProvider, usePageTitle } from '@/presentation/nav/page-title';

function Screen({ name, late = false }: { name: string; late?: boolean }) {
  const [ready, setReady] = useState(!late);
  useEffect(() => {
    if (late) setTimeout(() => setReady(true), 20);
  }, [late]);
  usePageTitle(ready ? name : undefined);
  return (
    <main>
      {ready && <h1>{name}</h1>}
      <Link to="/">Diary link</Link>
      <Link to="/insights">Insights link</Link>
      <Link to="/late">Late link</Link>
      <Link to="/form">Form link</Link>
    </main>
  );
}

function Form() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  usePageTitle('Form');
  return (
    <main>
      <h1>Form</h1>
      <input ref={ref} aria-label="Name" />
    </main>
  );
}

function renderApp() {
  render(
    <MemoryRouter>
      <PageFocusProvider>
        <Routes>
          <Route path="/" element={<Screen key="d" name="Diary" />} />
          <Route
            path="/insights"
            element={<Screen key="i" name="Insights" />}
          />
          <Route path="/late" element={<Screen key="l" name="Bench" late />} />
          <Route path="/form" element={<Form />} />
        </Routes>
      </PageFocusProvider>
    </MemoryRouter>,
  );
}

const heading = (name: string) => screen.getByRole('heading', { name });

describe('page titles and focus (spec 019 FR-001)', () => {
  it('names the page, and leaves focus alone on first load', async () => {
    renderApp();
    expect(document.title).toBe('Diary · gym-log');
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(document.body).toHaveFocus();
  });

  it('moves focus to the title of the next screen, going back too', async () => {
    renderApp();
    await userEvent.click(screen.getByText('Insights link'));
    await waitFor(() => expect(heading('Insights')).toHaveFocus());
    expect(document.title).toBe('Insights · gym-log');

    await userEvent.click(screen.getByText('Diary link'));
    await waitFor(() => expect(heading('Diary')).toHaveFocus());
  });

  it('waits for a title that arrives later', async () => {
    renderApp();
    await userEvent.click(screen.getByText('Late link'));
    await waitFor(() => expect(heading('Bench')).toHaveFocus());
    expect(document.title).toBe('Bench · gym-log');
  });

  it('leaves focus where the new screen put it', async () => {
    renderApp();
    await userEvent.click(screen.getByText('Form link'));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByLabelText('Name')).toHaveFocus();
  });
});
