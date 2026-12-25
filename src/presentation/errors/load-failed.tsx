/** What a screen shows when it can't load (spec 013 FR-001). */
export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="card message-card" role="alert">
      <p>Your data couldn&rsquo;t be loaded. It hasn&rsquo;t been changed.</p>
      <button
        type="button"
        className="button button--primary"
        onClick={onRetry}
      >
        Try again
      </button>
    </section>
  );
}
