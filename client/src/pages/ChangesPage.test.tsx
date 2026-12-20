import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client.js";
import * as endpoints from "../api/endpoints.js";
import { aChanges, aService, anOverview, aSuspect } from "../test/builders.js";
import { renderWithProviders } from "../test/render.js";
import { ChangesPage } from "./ChangesPage.js";

vi.mock("../api/endpoints.js");
const getChanges = vi.mocked(endpoints.getChanges);
const getOverview = vi.mocked(endpoints.getOverview);

beforeEach(() => {
  getChanges.mockReset();
  getOverview.mockReset();
  getOverview.mockResolvedValue(
    anOverview({ services: [aService({ name: "api" }), aService({ name: "web" })] }),
  );
});

// The test clock stands at 2026-12-18T12:00 and TZ is UTC, so local time equals UTC here.
function setTime(value: string) {
  fireEvent.change(screen.getByLabelText("Incident time (your local time)"), {
    target: { value },
  });
}
const submit = () => userEvent.click(screen.getByRole("button", { name: "Find suspects" }));

describe("ChangesPage form", () => {
  it("has the heading and the heuristic disclaimer from the start", () => {
    renderWithProviders(<ChangesPage />);

    expect(screen.getByRole("heading", { level: 1, name: "What changed" })).toBeVisible();
    expect(screen.getByText("A ranking heuristic, not root-cause analysis.")).toBeVisible();
  });

  it("labels every input", () => {
    renderWithProviders(<ChangesPage />);

    expect(screen.getByLabelText("Incident time (your local time)")).toBeVisible();
    expect(screen.getByLabelText("Window (minutes)")).toBeVisible();
    expect(screen.getByLabelText("Environment")).toBeVisible();
    expect(screen.getByLabelText("Service (optional)")).toBeVisible();
  });

  it("starts with a 120 minute window", () => {
    renderWithProviders(<ChangesPage />);

    expect(screen.getByLabelText("Window (minutes)")).toHaveValue(120);
  });

  it("offers the environments and services from the overview", async () => {
    renderWithProviders(<ChangesPage />);

    expect(await screen.findByRole("option", { name: "staging" })).toBeVisible();
    expect(screen.getByRole("option", { name: "web" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Last environment (default)" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Any service" })).toBeVisible();
  });

  it("still works when the overview can't be loaded", async () => {
    getOverview.mockRejectedValue(new Error("down"));
    getChanges.mockResolvedValue(aChanges());
    renderWithProviders(<ChangesPage />);

    setTime("2026-12-18T11:00");
    await submit();

    expect(await screen.findByText("9fceb02")).toBeVisible();
  });

  it("says why the environment and service lists are empty when the overview failed", async () => {
    getOverview.mockRejectedValue(new Error("down"));
    renderWithProviders(<ChangesPage />);

    expect(await screen.findByText(/Couldn't load the environments and services/)).toBeVisible();
  });

  it("shows no such hint when the overview loaded", async () => {
    renderWithProviders(<ChangesPage />);
    await screen.findByRole("option", { name: "web" });

    expect(screen.queryByText(/Couldn't load the environments/)).toBeNull();
  });
});

describe("ChangesPage validation", () => {
  it("rejects an empty time without calling the API", async () => {
    renderWithProviders(<ChangesPage />);

    await submit();

    expect(screen.getByRole("alert")).toHaveTextContent("Enter the incident time");
    expect(getChanges).not.toHaveBeenCalled();
  });

  it("rejects a time in the future", async () => {
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-19T09:00");

    await submit();

    expect(screen.getByRole("alert")).toHaveTextContent("The incident time can't be in the future");
    expect(getChanges).not.toHaveBeenCalled();
  });

  it("rejects a window outside 1 to 1440", async () => {
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T09:00");
    fireEvent.change(screen.getByLabelText("Window (minutes)"), { target: { value: "2000" } });

    await submit();

    expect(screen.getByRole("alert")).toHaveTextContent("Window must be a whole number");
    expect(getChanges).not.toHaveBeenCalled();
  });

  it("ties the error to the field and marks it invalid", async () => {
    renderWithProviders(<ChangesPage />);

    await submit();

    const input = screen.getByLabelText("Incident time (your local time)");
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Enter the incident time");
  });
});

describe("ChangesPage results", () => {
  it("sends the time as an ISO instant and leaves defaults out", async () => {
    getChanges.mockResolvedValue(aChanges());
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T09:30");

    await submit();

    expect(getChanges).toHaveBeenCalledWith(
      { at: "2026-12-18T09:30:00.000Z", windowMinutes: 120 },
      expect.anything(),
    );
  });

  it("sends the chosen environment, service and window", async () => {
    getChanges.mockResolvedValue(aChanges());
    renderWithProviders(<ChangesPage />);
    await screen.findByRole("option", { name: "web" });
    setTime("2026-12-18T09:30");
    fireEvent.change(screen.getByLabelText("Window (minutes)"), { target: { value: "60" } });
    await userEvent.selectOptions(screen.getByLabelText("Environment"), "staging");
    await userEvent.selectOptions(screen.getByLabelText("Service (optional)"), "web");

    await submit();

    expect(getChanges).toHaveBeenCalledWith(
      {
        at: "2026-12-18T09:30:00.000Z",
        windowMinutes: 60,
        environment: "staging",
        service: "web",
      },
      expect.anything(),
    );
  });

  it("shows a loading status while it works", async () => {
    getChanges.mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T09:30");

    await submit();

    expect(screen.getByRole("status")).toHaveTextContent("Loading the suspects");
  });

  it("lists suspects in rank order with the facts", async () => {
    getChanges.mockResolvedValue(
      aChanges({
        suspects: [
          aSuspect(),
          aSuspect({ rank: 2, score: 0.4, service: "web", shortSha: "abcdef0", minutesBefore: 90 }),
        ],
      }),
    );
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");

    await submit();

    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("1");
    expect(items[0]).toHaveTextContent("0.92");
    expect(items[0]).toHaveTextContent("12 minutes before");
    expect(items[0]).toHaveTextContent("9fceb02");
    expect(items[0]).toHaveTextContent("1234567 to 9fceb02");
    expect(items[0]).toHaveTextContent("5 commits");
    expect(items[1]).toHaveTextContent("web");
  });

  it("links each service to its page", async () => {
    getChanges.mockResolvedValue(aChanges());
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");

    await submit();

    expect(await screen.findByRole("link", { name: "api" })).toHaveAttribute(
      "href",
      "/services/api",
    );
  });

  it("marks a rollback with its word and icon", async () => {
    getChanges.mockResolvedValue(aChanges({ suspects: [aSuspect({ kind: "rollback" })] }));
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");

    await submit();

    const item = (await screen.findByText("Rollback")).closest("li")!;
    expect(item.querySelector("svg[aria-hidden=true]")).toHaveAttribute("data-icon", "undo");
  });

  it("leaves out the commit count when it is not known", async () => {
    getChanges.mockResolvedValue(aChanges({ suspects: [aSuspect({ commitCount: null })] }));
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");

    await submit();

    await screen.findByText("9fceb02");
    expect(screen.queryByText(/commits?$/)).toBeNull();
  });

  it("says first deploy when there is no previous sha", async () => {
    getChanges.mockResolvedValue(
      aChanges({ suspects: [aSuspect({ previousSha: null, commitCount: null })] }),
    );
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");

    await submit();

    expect(await screen.findByText(/First deploy/)).toBeVisible();
  });

  it("says one commit in the singular", async () => {
    getChanges.mockResolvedValue(aChanges({ suspects: [aSuspect({ commitCount: 1 })] }));
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");

    await submit();

    expect(await screen.findByText(/1 commit$/)).toBeVisible();
  });

  it("shows the empty state when nothing was deployed in the window", async () => {
    getChanges.mockResolvedValue(aChanges({ suspects: [] }));
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");

    await submit();

    expect(await screen.findByText("No deploys in that window")).toBeVisible();
  });

  it("shows an alert and recovers with Retry", async () => {
    getChanges
      .mockRejectedValueOnce(new ApiError(400, "VALIDATION_ERROR", "Invalid request"))
      .mockResolvedValue(aChanges());
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");
    await submit();

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid request");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("9fceb02")).toBeVisible();
  });

  it("submits with Enter from the window field", async () => {
    getChanges.mockResolvedValue(aChanges());
    renderWithProviders(<ChangesPage />);
    setTime("2026-12-18T12:00");

    await userEvent.type(screen.getByLabelText("Window (minutes)"), "{Enter}");

    expect(getChanges).toHaveBeenCalledOnce();
  });
});
