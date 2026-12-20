import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client.js";
import * as endpoints from "../api/endpoints.js";
import { Layout } from "../components/Layout.js";
import { aDetail, aLookup } from "../test/builders.js";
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

  it("refreshes the timeline too, so the page never mixes old and new", async () => {
    getServiceDetail.mockResolvedValue(aDetail());
    renderPage();
    await screen.findByText("acme/shop-api");
    await screen.findByText("No deploys recorded");

    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));

    expect(getTimeline).toHaveBeenCalledTimes(2);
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

describe("ServicePage switching directly between services", () => {
  function renderWithLinks() {
    return renderWithProviders(
      <Layout>
        <Link to="/services/api">to api</Link>
        <Link to="/services/web">to web</Link>
        <Routes>
          <Route path="/services/:name" element={<ServicePage />} />
        </Routes>
      </Layout>,
      { route: "/services/api" },
    );
  }
  const select = (label: string) => screen.getByLabelText(label);
  const go = async (to: string, service: string) => {
    await userEvent.click(screen.getByRole("link", { name: to }));
    await waitFor(() => expect(select("Service")).toHaveValue(service));
  };
  /** Visits both pages once, so the next switch between them shows no loading state. */
  async function warmBothServices() {
    await screen.findByLabelText("Service");
    await go("to web", "web");
    await go("to api", "api");
  }

  beforeEach(() => {
    getServiceDetail.mockImplementation((name) => Promise.resolve(aDetail({ name })));
    vi.mocked(endpoints.getLookup).mockResolvedValue(
      aLookup({ target: { sha: "abc1234def", shortSha: "abc1234", title: "Looked up PR" } }),
    );
  });

  it("looks up in the service on screen after going back to a cached one", async () => {
    renderWithLinks();
    await warmBothServices();

    await userEvent.type(select("PR number"), "5{Enter}");

    expect(endpoints.getLookup).toHaveBeenCalledWith({ service: "api", pr: 5 });
  });

  it("clears the previous lookup result when the other service is cached", async () => {
    renderWithLinks();
    await warmBothServices();
    await userEvent.type(select("PR number"), "5{Enter}");
    await screen.findByText("Looked up PR");

    await go("to web", "web");

    expect(screen.queryByText("Looked up PR")).toBeNull();
  });

  it("resets the timeline's environment filter when the other service is cached", async () => {
    renderWithLinks();
    await warmBothServices();
    await userEvent.selectOptions(select("Environment"), "staging");

    await go("to web", "web");

    expect(select("Environment")).toHaveValue("");
  });

  it("moves focus to the new heading on a direct switch", async () => {
    renderWithLinks();
    await screen.findByLabelText("Service");

    await userEvent.click(screen.getByRole("link", { name: "to web" }));

    expect(await screen.findByRole("heading", { level: 1, name: "web" })).toHaveFocus();
  });
});
