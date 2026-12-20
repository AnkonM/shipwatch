import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as endpoints from "../api/endpoints.js";
import { anEntry } from "../test/builders.js";
import { renderWithProviders } from "../test/render.js";
import { Timeline } from "./Timeline.js";

vi.mock("../api/endpoints.js");
const getTimeline = vi.mocked(endpoints.getTimeline);

beforeEach(() => {
  getTimeline.mockReset();
});

const renderTimeline = () =>
  renderWithProviders(<Timeline service="api" environments={["dev", "staging", "prod"]} />);

describe("Timeline", () => {
  it("shows a loading status first", () => {
    getTimeline.mockReturnValue(new Promise(() => undefined));
    renderTimeline();

    expect(screen.getByRole("status")).toHaveTextContent("Loading the timeline");
  });

  it("lists entries with environment, sha, version, who and when", async () => {
    getTimeline.mockResolvedValue({ entries: [anEntry()], nextBefore: null });
    renderTimeline();

    const item = (await screen.findByText("9fceb02")).closest("li")!;

    expect(item).toHaveTextContent("prod");
    expect(item).toHaveTextContent("v1.4.2");
    expect(item).toHaveTextContent("ankon");
    expect(item).toHaveTextContent("3 hours ago");
  });

  it.each([
    ["deploy", "Deploy", "arrow-up"],
    ["redeploy", "Redeploy", "refresh"],
    ["rollback", "Rollback", "undo"],
    ["failed", "Failed", "alert"],
  ] as const)("marks a %s entry with the word and an icon", async (kind, label, icon) => {
    getTimeline.mockResolvedValue({ entries: [anEntry({ kind })], nextBefore: null });
    renderTimeline();

    const item = (await screen.findByText(label)).closest("li")!;

    expect(item.querySelector("svg[aria-hidden=true]")).toHaveAttribute("data-icon", icon);
  });

  it("asks for all environments at first", async () => {
    getTimeline.mockResolvedValue({ entries: [], nextBefore: null });
    renderTimeline();
    await screen.findByText("No deploys recorded");

    expect(getTimeline).toHaveBeenCalledWith("api", { environment: undefined }, expect.anything());
  });

  it("filters by the chosen environment through a labelled select", async () => {
    getTimeline.mockResolvedValue({ entries: [anEntry()], nextBefore: null });
    renderTimeline();
    await screen.findByText("9fceb02");

    await userEvent.selectOptions(screen.getByLabelText("Environment"), "staging");

    expect(getTimeline).toHaveBeenLastCalledWith(
      "api",
      { environment: "staging" },
      expect.anything(),
    );
  });

  it("offers every environment plus All", async () => {
    getTimeline.mockResolvedValue({ entries: [], nextBefore: null });
    renderTimeline();
    await screen.findByText("No deploys recorded");

    const options = screen.getAllByRole("option").map((o) => o.textContent);

    expect(options).toEqual(["All environments", "dev", "staging", "prod"]);
  });

  it("loads older entries with the cursor and appends them", async () => {
    getTimeline
      .mockResolvedValueOnce({
        entries: [anEntry({ id: "e2", shortSha: "aaaaaaa" })],
        nextBefore: "c1",
      })
      .mockResolvedValueOnce({
        entries: [anEntry({ id: "e1", shortSha: "bbbbbbb" })],
        nextBefore: null,
      });
    renderTimeline();
    await screen.findByText("aaaaaaa");

    await userEvent.click(screen.getByRole("button", { name: "Load older entries" }));

    expect(await screen.findByText("bbbbbbb")).toBeVisible();
    expect(screen.getByText("aaaaaaa")).toBeVisible();
    expect(getTimeline).toHaveBeenLastCalledWith(
      "api",
      { environment: undefined, before: "c1" },
      expect.anything(),
    );
  });

  it("hides Load older entries when there are no more", async () => {
    getTimeline.mockResolvedValue({ entries: [anEntry()], nextBefore: null });
    renderTimeline();
    await screen.findByText("9fceb02");

    expect(screen.queryByRole("button", { name: "Load older entries" })).toBeNull();
  });

  it("shows an empty state when nothing was deployed", async () => {
    getTimeline.mockResolvedValue({ entries: [], nextBefore: null });
    renderTimeline();

    expect(await screen.findByText("No deploys recorded")).toBeVisible();
  });

  it("shows an alert with Retry when loading fails", async () => {
    getTimeline.mockRejectedValue(new Error("x"));
    renderTimeline();

    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
  });
});
