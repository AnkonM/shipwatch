import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EmptyState } from "./EmptyState.js";
import { ErrorState } from "./ErrorState.js";
import { Loading } from "./Loading.js";

describe("Loading", () => {
  it("announces itself as a status with text", () => {
    render(<Loading what="services" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading services");
  });
});

describe("EmptyState", () => {
  it("shows the title and the hint", () => {
    render(<EmptyState title="No deploys in that window">Try a longer window.</EmptyState>);

    expect(screen.getByText("No deploys in that window")).toBeVisible();
    expect(screen.getByText("Try a longer window.")).toBeVisible();
  });
});

describe("ErrorState", () => {
  it("announces the message as an alert", () => {
    render(<ErrorState message="Unknown service" />);

    expect(screen.getByRole("alert")).toHaveTextContent("Unknown service");
  });

  it("offers Retry and calls it when pressed", async () => {
    const onRetry = vi.fn();
    render(<ErrorState message="Failed" onRetry={onRetry} />);

    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("has no Retry button when there is nothing to retry", () => {
    render(<ErrorState message="Failed" />);

    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});
