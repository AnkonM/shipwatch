import { Component, type ErrorInfo, type ReactNode } from "react";
import { ErrorState } from "./ErrorState.js";

/** Last line of defence: a crash in any page shows a plain message instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // Details go to the console for whoever debugs; the page itself shows none of them.
    console.error(error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page">
        <ErrorState
          message="Something went wrong."
          onRetry={() => {
            window.location.reload();
          }}
        />
      </main>
    );
  }
}
