import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "./App.js";
import { renderWithProviders } from "./test/render.js";

describe("App shell", () => {
  it("puts the skip link first in the tab order", async () => {
    renderWithProviders(<App />);

    await userEvent.tab();

    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
  });

  it("points the skip link at the main region", () => {
    renderWithProviders(<App />);

    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
  });

  it("has navigation to the overview and the changes page", () => {
    renderWithProviders(<App />);
    const nav = screen.getByRole("navigation", { name: "Main" });

    expect(nav).toHaveTextContent("Overview");
    expect(nav).toHaveTextContent("What changed");
  });

  it("shows a not-found page for an unknown route", () => {
    renderWithProviders(<App />, { route: "/nope" });

    expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  });

  it("does not steal focus on the first render", () => {
    renderWithProviders(<App />, { route: "/nope" });

    expect(screen.getByRole("heading", { level: 1 })).not.toHaveFocus();
  });

  it("moves focus to the page heading after navigating", async () => {
    renderWithProviders(<App />, { route: "/nope" });

    await userEvent.click(screen.getByRole("link", { name: "What changed" }));

    expect(await screen.findByRole("heading", { level: 1, name: "What changed" })).toHaveFocus();
  });
});
