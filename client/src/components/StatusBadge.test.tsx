import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusBadge } from "./StatusBadge.js";

describe("StatusBadge", () => {
  it.each([
    ["ok", "OK", "check"],
    ["warn", "Warning", "arrow-up"],
    ["stale", "Stale", "alert"],
    ["none", "No data", "circle-dashed"],
  ] as const)("shows the %s level as text and an icon", (level, text, icon) => {
    const { container } = render(<StatusBadge level={level} />);

    expect(screen.getByText(text)).toBeVisible();
    expect(container.querySelector("svg[aria-hidden=true]")).toHaveAttribute("data-icon", icon);
  });

  it("uses the given text instead of the level's label", () => {
    render(<StatusBadge level="warn" text="Age: warning" />);

    expect(screen.getByText("Age: warning")).toBeVisible();
  });

  it("hides the icon from assistive technology so the text is read once", () => {
    const { container } = render(<StatusBadge level="ok" />);

    expect(container.querySelector("svg[aria-hidden=true]")).not.toBeNull();
  });
});
