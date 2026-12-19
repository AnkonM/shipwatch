export function Loading({ what }: { what: string }) {
  return (
    <div role="status" className="state">
      Loading {what}…
    </div>
  );
}
