import { useEffect } from "react";

/**
 * The page's h1. tabIndex -1 lets Layout move focus here after a route change without adding a
 * tab stop; the tab title follows it, since a client-side navigation never reloads the page.
 */
export function PageHeading({ children }: { children: string }) {
  useEffect(() => {
    document.title = `${children} · Shipwatch`;
  }, [children]);

  return (
    <h1 tabIndex={-1} className="sw-display page-heading">
      {children}
    </h1>
  );
}
