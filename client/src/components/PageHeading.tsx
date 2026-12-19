import type { ReactNode } from "react";

/** tabIndex -1 lets Layout move focus here after a route change without adding a tab stop. */
export function PageHeading({ children }: { children: ReactNode }) {
  return (
    <h1 tabIndex={-1} className="page-heading">
      {children}
    </h1>
  );
}
