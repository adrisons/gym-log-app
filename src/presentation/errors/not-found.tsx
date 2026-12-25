/** An address with nothing behind it (spec 013 FR-004). */
import { Link } from 'react-router-dom';
import { useSetScreenTitle } from '@/presentation/nav/screen-title';

export function NotFound({ message }: { message: string }) {
  return (
    <section className="card message-card">
      <p>{message}</p>
      <Link to="/diary" className="button button--primary">
        Go to the diary
      </Link>
    </section>
  );
}

export function NotFoundScreen() {
  useSetScreenTitle('Page not found');
  return (
    <main className="screen" aria-label="Page not found">
      <NotFound message="There is nothing at this address." />
    </main>
  );
}
