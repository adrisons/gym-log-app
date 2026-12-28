/** The router shows its own page for an error unless a route handles it. This
 * hands it to the app's `ErrorBoundary`. */
import { useRouteError } from 'react-router-dom';

export function RethrowRouteError(): never {
  throw useRouteError();
}
