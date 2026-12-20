import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ClockContext } from "../lib/clock.js";
import { aDetail, anOverview } from "../test/builders.js";
import { TEST_NOW, testQueryClient } from "../test/render.js";
import { UpdatedAt } from "./UpdatedAt.js";

const FIVE_MINUTES_AGO = TEST_NOW.getTime() - 5 * 60_000;

function renderAt(
  route: string,
  seed: (client: ReturnType<typeof testQueryClient>) => void,
  clock: () => Date = () => TEST_NOW,
) {
  const client = testQueryClient();
  seed(client);
  return render(
    <ClockContext.Provider value={clock}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[route]}>
          <UpdatedAt />
        </MemoryRouter>
      </QueryClientProvider>
    </ClockContext.Provider>,
  );
}

describe("UpdatedAt", () => {
  afterEach(() => vi.useRealTimers());

  it("counts up while the page sits open, without anything else re-rendering it", () => {
    vi.useFakeTimers();
    let current = TEST_NOW;
    renderAt(
      "/",
      (c) => c.setQueryData(["overview"], anOverview(), { updatedAt: TEST_NOW.getTime() }),
      () => current,
    );
    expect(screen.getByText("Updated just now")).toBeVisible();

    current = new Date(TEST_NOW.getTime() + 10 * 60_000);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });

    expect(screen.getByText("Updated 10 minutes ago")).toBeVisible();
  });

  it("does not throw on a service path that is not valid percent-encoding", () => {
    expect(() => renderAt("/services/%E0%A4%A", () => undefined)).not.toThrow();
  });

  it("says how long ago the overview was fetched", () => {
    renderAt("/", (c) =>
      c.setQueryData(["overview"], anOverview(), { updatedAt: FIVE_MINUTES_AGO }),
    );

    expect(screen.getByText("Updated 5 minutes ago")).toBeVisible();
  });

  it("follows the service on screen on a service page", () => {
    renderAt("/services/api", (c) =>
      c.setQueryData(["service", "api"], aDetail(), { updatedAt: FIVE_MINUTES_AGO }),
    );

    expect(screen.getByText("Updated 5 minutes ago")).toBeVisible();
  });

  it("shows nothing before the data has arrived", () => {
    const { container } = renderAt("/", () => undefined);

    expect(container).toBeEmptyDOMElement();
  });

  it("shows nothing on a page with no data of its own", () => {
    const { container } = renderAt("/changes", (c) =>
      c.setQueryData(["overview"], anOverview(), { updatedAt: FIVE_MINUTES_AGO }),
    );

    expect(container).toBeEmptyDOMElement();
  });
});
