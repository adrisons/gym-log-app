import { useState } from 'react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

/**
 * `MemoryRouter` on the kind of router the app uses (`main.tsx`), which a
 * screen that holds navigations back needs. `onRouter` hands the router over,
 * to go back as the browser would.
 */
export function MemoryDataRouter({
  initialEntries = ['/'],
  onRouter,
  children,
}: {
  initialEntries?: string[];
  onRouter?: (router: ReturnType<typeof createMemoryRouter>) => void;
  children: ReactNode;
}) {
  const [router] = useState(() => {
    const created = createMemoryRouter([{ path: '*', element: children }], {
      initialEntries,
    });
    onRouter?.(created);
    return created;
  });
  return <RouterProvider router={router} />;
}
