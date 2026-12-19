export function RefreshButton({
  onRefresh,
  refreshing,
}: {
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <button type="button" onClick={onRefresh} disabled={refreshing}>
      {refreshing ? "Refreshing…" : "Refresh"}
    </button>
  );
}
