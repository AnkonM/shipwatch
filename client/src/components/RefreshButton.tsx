import { Icon } from "./Icon.js";

export function RefreshButton({
  onRefresh,
  refreshing,
}: {
  onRefresh: () => void;
  refreshing: boolean;
}) {
  return (
    <button
      type="button"
      className="sw-btn"
      onClick={onRefresh}
      disabled={refreshing}
      aria-busy={refreshing || undefined}
    >
      {refreshing ? <span className="sw-spinner" aria-hidden="true" /> : <Icon name="refresh" />}
      {refreshing ? "Refreshing…" : "Refresh"}
    </button>
  );
}
