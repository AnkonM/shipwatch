import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { ClockContext } from "../lib/clock.js";
import { aDetail, anOverview } from "../test/builders.js";
import { TEST_NOW, testQueryClient } from "../test/render.js";
import { UpdatedAt } from "./UpdatedAt.js";

const FIVE_MINUTES_AGO = TEST_NOW.getTime() - 5 * 60_000;

function renderAt(route: string, seed: (client: ReturnType<typeof testQueryClient>) => void) {
  const client = testQueryClient();
  seed(client);
  return render(
    <ClockContext.Provider value={() => TEST_NOW}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[route]}>
          <UpdatedAt />
        </MemoryRouter>
      </QueryClientProvider>
    </ClockContext.Provider>,
  );
}

describe("UpdatedAt", () => {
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
