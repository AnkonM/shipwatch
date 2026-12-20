import type { ReactNode } from "react";
import { Icon } from "./Icon.js";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="sw-glass sw-state">
      <span className="sw-state__icon">
        <Icon name="inbox" />
      </span>
      <p className="sw-state__title">{title}</p>
      {children && <p className="sw-state__text">{children}</p>}
    </div>
  );
}
