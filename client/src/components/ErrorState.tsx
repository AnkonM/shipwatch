import { Icon } from "./Icon.js";

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="sw-glass sw-state sw-state--error">
      <span className="sw-state__icon sw-state__icon--danger">
        <Icon name="offline" />
      </span>
      <p className="sw-state__title">{message}</p>
      {onRetry && (
        <button type="button" className="sw-btn" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
