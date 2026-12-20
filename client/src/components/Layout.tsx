import { useEffect, useRef, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router";
import { BrandMark } from "./Icon.js";
import { UpdatedAt } from "./UpdatedAt.js";

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const first = useRef(true);

  useEffect(() => {
    // Screen-reader and keyboard users get no page load on a client-side navigation, so move
    // focus to the new heading. Skipped on the first render, or the skip link would be bypassed.
    if (first.current) {
      first.current = false;
      return;
    }
    document.querySelector<HTMLElement>("#main h1")?.focus();
  }, [pathname]);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="sw-glass sw-glass--strong sw-topbar">
        <span className="sw-brand">
          <BrandMark />
          Shipwatch
        </span>
        <nav aria-label="Main" className="sw-tabs">
          <NavLink to="/" end className="sw-tab">
            Overview
          </NavLink>
          <NavLink to="/changes" className="sw-tab">
            What changed
          </NavLink>
        </nav>
        <div className="sw-topbar__end">
          <UpdatedAt />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="sw-page">
        {children}
      </main>
    </>
  );
}
