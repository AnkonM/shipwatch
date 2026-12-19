import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client.js";
import * as endpoints from "../api/endpoints.js";
import { aDetail } from "../test/builders.js";
import { renderWithProviders } from "../test/render.js";
import { ServicePage } from "./ServicePage.js";

vi.mock("../api/endpoints.js");
const getServiceDetail = vi.mocked(endpoints.getServiceDetail);
const getTimeline = vi.mocked(endpoints.getTimeline);

beforeEach(() => {
  getServiceDetail.mockReset();
  getTimeline.mockReset();
  getTimeline.mockResolvedValue({ entries: [], nextBefore: null });
});

const renderPage = (name = "api") =>
  renderWithProviders(
    <Routes>
      <Route path="/services/:name" element={<ServicePage />} />
    </Routes>,
    { route: `/services/${name}` },
  );

describe("ServicePage", () => {
  it("has the service name as the heading straight away", () => {
    getServiceDetail.mockReturnValue(new Promise(() => undefined));
    renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "api" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Loading the service");
  });

  it("asks for the service in the address", async () => {
    getServiceDetail.mockResolvedValue(aDetail({ name: "web" }));
    renderPage("web");
    await screen.findByText("acme/shop-api");

    expect(getServiceDetail).toHaveBeenCalledWith("web", expect.anything());
  });

  it("shows the repo linked to GitHub", async () => {
    getServiceDetail.mockResolvedValue(aDetail());
    renderPage();

    expect(await screen.findByRole("link", { name: "acme/shop-api" })).toHaveAttribute(
      "href",
      "https://github.com/acme/shop-api",
    );
  });

  it("shows what is live in each environment", async () => {
    getServiceDetail.mockResolvedValue(aDetail());
    renderPage();

    expect(await screen.findByRole("heading", { level: 2, name: "Live now" })).toBeVisible();
    expect(screen.getAllByText("9fceb02").length).toBeGreaterThanOrEqual(3);
  });

  it("shows the pending changes and the timeline sections", async () => {
    getServiceDetail.mockResolvedValue(aDetail());
    renderPage();

    expect(await screen.findByRole("heading", { level: 2, name: "Waiting to ship" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Timeline" })).toBeVisible();
  });

  it("has the lookup bar with this service preselected", async () => {
    getServiceDetail.mockResolvedValue(aDetail({ name: "web" }));
    renderPage("web");

    expect(await screen.findByLabelText("Service")).toHaveValue("web");
  });

  it("shows the server's message with Retry when the service is not found", async () => {
    getServiceDetail.mockRejectedValue(new ApiError(404, "NOT_FOUND", "Service not found"));
    renderPage("ghost");

    expect(await screen.findByRole("alert")).toHaveTextContent("Service not found");
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
  });

  it("keeps the page when GitHub is unavailable", async () => {
    getServiceDetail.mockResolvedValue(
      aDetail({
        promotions: [
          {
            from: "staging",
            to: "prod",
            diff: { state: "unavailable", level: "none" },
            commits: [],
          },
        ],
      }),
    );
    renderPage();

    expect(await screen.findByText("GitHub unavailable, showing what we have")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("refreshes the detail when Refresh is pressed", async () => {
    getServiceDetail.mockResolvedValue(aDetail());
    renderPage();
    await screen.findByText("acme/shop-api");

    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(getServiceDetail).toHaveBeenCalledTimes(2);
  });
});
