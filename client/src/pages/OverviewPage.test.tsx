import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as endpoints from "../api/endpoints.js";
import { ApiError } from "../api/client.js";
import { aService, anOverview } from "../test/builders.js";
import { renderWithProviders } from "../test/render.js";
import { OverviewPage } from "./OverviewPage.js";

vi.mock("../api/endpoints.js");
const getOverview = vi.mocked(endpoints.getOverview);

beforeEach(() => {
  getOverview.mockReset();
});

describe("OverviewPage", () => {
  it("has the page heading straight away", () => {
    getOverview.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<OverviewPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
  });

  it("shows a loading status while the overview loads", () => {
    getOverview.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<OverviewPage />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading the overview");
  });

  it("shows the grid once loaded", async () => {
    getOverview.mockResolvedValue(anOverview());
    renderWithProviders(<OverviewPage />);

    expect(await screen.findByRole("table")).toBeVisible();
    expect(screen.getByRole("link", { name: "api" })).toBeVisible();
  });

  it("puts the lookup bar above the grid, with every service to choose from", async () => {
    getOverview.mockResolvedValue(
      anOverview({ services: [aService({ name: "api" }), aService({ name: "web" })] }),
    );
    renderWithProviders(<OverviewPage />);

    const bar = await screen.findByRole("region", { name: "Is my change live?" });
    const table = screen.getByRole("table");

    expect(bar.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("option", { name: "web" })).toBeVisible();
  });

  it("has no lookup bar when there are no services", async () => {
    getOverview.mockResolvedValue(anOverview({ services: [] }));
    renderWithProviders(<OverviewPage />);
    await screen.findByText("No services yet");

    expect(screen.queryByRole("region", { name: "Is my change live?" })).toBeNull();
  });

  it("shows an empty state when there are no services", async () => {
    getOverview.mockResolvedValue(anOverview({ services: [] }));
    renderWithProviders(<OverviewPage />);

    expect(await screen.findByText("No services yet")).toBeVisible();
  });

  it("shows an alert with Retry when loading fails, and recovers on retry", async () => {
    getOverview
      .mockRejectedValueOnce(new ApiError(500, "INTERNAL", "Something broke"))
      .mockResolvedValue(anOverview());
    renderWithProviders(<OverviewPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Something broke");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("table")).toBeVisible();
  });

  it("fetches again when Refresh is pressed", async () => {
    getOverview.mockResolvedValue(anOverview());
    renderWithProviders(<OverviewPage />);
    await screen.findByRole("table");

    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(getOverview).toHaveBeenCalledTimes(2);
  });

  it("disables Refresh and says so while a refresh is running", async () => {
    getOverview.mockResolvedValueOnce(anOverview()).mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<OverviewPage />);
    await screen.findByRole("table");

    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(await screen.findByRole("button", { name: "Refreshing…" })).toBeDisabled();
  });
});
