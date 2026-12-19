import { useEffect, useRef, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router";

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
      <header className="site-header">
        <div className="container header-inner">
          <span className="brand">Shipwatch</span>
          <nav aria-label="Main">
            <NavLink to="/" end>
              Overview
            </NavLink>
            <NavLink to="/changes">What changed</NavLink>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="container page">
        {children}
      </main>
    </>
  );
}
