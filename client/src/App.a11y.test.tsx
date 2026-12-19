import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App.js";
import { ApiError } from "./api/client.js";
import * as endpoints from "./api/endpoints.js";
import { aDetail, aService, anOverview, anEntry } from "./test/builders.js";
import { renderWithProviders } from "./test/render.js";

vi.mock("./api/endpoints.js");
const api = vi.mocked(endpoints);

beforeEach(() => {
  vi.resetAllMocks();
  api.getOverview.mockResolvedValue(anOverview());
  api.getServiceDetail.mockResolvedValue(aDetail());
  api.getTimeline.mockResolvedValue({ entries: [anEntry()], nextBefore: "c1" });
});

/** Presses Tab until the element has focus; fails if it can't be reached by keyboard alone. */
async function tabTo(element: HTMLElement, max = 60) {
  for (let i = 0; i < max; i++) {
    if (element === document.activeElement) return;
    await userEvent.tab();
  }
  expect(element).toHaveFocus();
}

describe("keyboard", () => {
  it("walks from the skip link through the navigation to the page", async () => {
    renderWithProviders(<App />);
    await screen.findByRole("table");

    await userEvent.tab();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("link", { name: "Overview" })).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("link", { name: "What changed" })).toHaveFocus();
  });

  it("reaches every control on the overview", async () => {
    renderWithProviders(<App />);
    await screen.findByRole("table");

    for (const control of [
      screen.getByRole("button", { name: "Refresh" }),
      screen.getByLabelText("Service"),
      screen.getByLabelText("Look up by"),
      screen.getByLabelText("PR number"),
      screen.getByRole("button", { name: "Look up" }),
      screen.getByRole("link", { name: "api" }),
    ]) {
      await tabTo(control);
    }
  });

  it("answers a lookup with the keyboard only", async () => {
    api.getLookup.mockResolvedValue({
      service: "api",
      target: { sha: "abc1234def", shortSha: "abc1234", prNumber: 12, title: "Fix it" },
      state: "ok",
      environments: [{ environment: "dev", deployedSha: "aaaaaaa1", contained: true }],
    });
    renderWithProviders(<App />);
    await screen.findByRole("table");

    await tabTo(screen.getByLabelText("PR number"));
    await userEvent.keyboard("12{Enter}");

    expect(await screen.findByText("Fix it")).toBeVisible();
  });

  it("opens a service from the grid with Enter and lands on its heading", async () => {
    renderWithProviders(<App />);
    await tabTo(await screen.findByRole("link", { name: "api" }));

    await userEvent.keyboard("{Enter}");

    expect(await screen.findByRole("heading", { level: 1, name: "api" })).toHaveFocus();
  });

  it("reaches the timeline filter and Load older entries on the service page", async () => {
    renderWithProviders(<App />, { route: "/services/api" });

    await tabTo(await screen.findByLabelText("Environment"));
    await tabTo(await screen.findByRole("button", { name: "Load older entries" }));
  });

  it("reaches every field of the what-changed form", async () => {
    renderWithProviders(<App />, { route: "/changes" });

    for (const label of [
      "Incident time (your local time)",
      "Window (minutes)",
      "Environment",
      "Service (optional)",
    ]) {
      await tabTo(screen.getByLabelText(label));
    }
    await tabTo(screen.getByRole("button", { name: "Find suspects" }));
  });
});

describe("focus on route change", () => {
  it.each([
    ["What changed", "What changed"],
    ["Overview", "Overview"],
  ])("moves focus to the heading after following %s", async (link, heading) => {
    renderWithProviders(<App />, { route: link === "Overview" ? "/changes" : "/" });
    await userEvent.click(screen.getByRole("link", { name: link }));

    expect(await screen.findByRole("heading", { level: 1, name: heading })).toHaveFocus();
  });

  it("moves focus again when only the service in the address changes", async () => {
    api.getOverview.mockResolvedValue(
      anOverview({ services: [aService({ name: "api" }), aService({ name: "web" })] }),
    );
    renderWithProviders(<App />);
    await userEvent.click(await screen.findByRole("link", { name: "api" }));
    await screen.findByRole("heading", { level: 1, name: "api" });

    await userEvent.click(screen.getByRole("link", { name: "Overview" }));
    await userEvent.click(await screen.findByRole("link", { name: "web" }));

    expect(await screen.findByRole("heading", { level: 1, name: "web" })).toHaveFocus();
  });
});

describe("roles and structure", () => {
  it.each([
    ["/changes", "What changed · Shipwatch"],
    ["/services/api", "api · Shipwatch"],
    ["/nope", "Page not found · Shipwatch"],
  ])("titles the tab for %s so a screen reader hears where it is", (route, title) => {
    renderWithProviders(<App />, { route });

    expect(document.title).toBe(title);
  });

  it.each(["/", "/services/api"])("announces loading as a status on %s", (route) => {
    api.getOverview.mockReturnValue(new Promise(() => undefined));
    api.getServiceDetail.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<App />, { route });

    expect(screen.getByRole("status")).toBeVisible();
  });

  it.each(["/", "/services/api"])(
    "announces a failure as an alert with Retry on %s",
    async (route) => {
      api.getOverview.mockRejectedValue(new ApiError(500, "INTERNAL", "Broken"));
      api.getServiceDetail.mockRejectedValue(new ApiError(500, "INTERNAL", "Broken"));
      renderWithProviders(<App />, { route });

      expect(await screen.findByRole("alert")).toHaveTextContent("Broken");
      expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
    },
  );

  it.each(["/", "/services/api", "/changes", "/nope"])(
    "has exactly one h1 on %s",
    async (route) => {
      renderWithProviders(<App />, { route });
      await screen.findByRole("heading", { level: 1 });

      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    },
  );

  it("has one main landmark and one labelled navigation", async () => {
    renderWithProviders(<App />);
    await screen.findByRole("table");

    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("navigation")).toHaveLength(1);
  });

  it("marks the current page in the navigation", () => {
    renderWithProviders(<App />, { route: "/changes" });

    expect(screen.getByRole("link", { name: "What changed" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });
});

describe("meaning never rests on colour alone", () => {
  it("gives every badge on the overview readable text and a hidden icon", async () => {
    api.getOverview.mockResolvedValue(
      anOverview({
        services: [
          aService({
            promotions: [
              {
                from: "dev",
                to: "staging",
                diff: { state: "target_ahead", targetAheadBy: 1, level: "warn" },
              },
              { from: "staging", to: "prod", diff: { state: "unavailable", level: "none" } },
            ],
          }),
        ],
      }),
    );
    const { container } = renderWithProviders(<App />);
    await screen.findByRole("table");

    const badges = container.querySelectorAll(".badge");
    expect(badges.length).toBeGreaterThan(0);
    for (const badge of badges) {
      expect(badge.querySelector("[aria-hidden=true]")?.textContent).toBeTruthy();
      expect(
        badge.textContent
          ?.replace(badge.querySelector("[aria-hidden=true]")!.textContent, "")
          .trim(),
      ).not.toBe("");
    }
  });

  it("marks every timeline entry with a word and an icon", async () => {
    api.getTimeline.mockResolvedValue({
      entries: [
        anEntry({ id: "1", kind: "deploy" }),
        anEntry({ id: "2", kind: "rollback" }),
        anEntry({ id: "3", kind: "failed", status: "failed" }),
      ],
      nextBefore: null,
    });
    const { container } = renderWithProviders(<App />, { route: "/services/api" });
    await screen.findByText("Rollback");

    for (const kind of container.querySelectorAll(".timeline-kind")) {
      expect(kind.querySelector("[aria-hidden=true]")?.textContent).toBeTruthy();
    }
    expect(container.querySelectorAll(".timeline-kind")).toHaveLength(3);
  });

  it("puts a symbol in front of every error message", async () => {
    api.getOverview.mockRejectedValue(new Error("x"));
    renderWithProviders(<App />);

    const alert = await screen.findByRole("alert");

    expect(alert.querySelector("[aria-hidden=true]")).toHaveTextContent("✕");
  });
});
