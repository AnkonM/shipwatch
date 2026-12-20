export function Loading({ what }: { what: string }) {
  return (
    <div role="status" aria-busy="true" className="sw-glass sw-panel sw-loading">
      <span className="sw-skel sw-skel--wide" aria-hidden="true" />
      <span className="sw-skel" aria-hidden="true" />
      <span className="sw-skel sw-skel--short" aria-hidden="true" />
      <span className="sw-small sw-muted">Loading {what}…</span>
    </div>
  );
}
