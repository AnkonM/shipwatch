import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { aService, anOverview, GENERATED_AT } from "../test/builders.js";
import { EnvGrid } from "./EnvGrid.js";

function renderGrid(overview = anOverview()) {
  return render(
    <MemoryRouter>
      <EnvGrid overview={overview} now={new Date(GENERATED_AT)} />
    </MemoryRouter>,
  );
}

describe("EnvGrid", () => {
  it("is a real table with a caption", () => {
    renderGrid();

    expect(
      screen.getByRole("table", { name: "Live version of each service per environment" }),
    ).toBeVisible();
  });

  it("has a column header per environment, in the response's order", () => {
    renderGrid();

    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);

    expect(headers).toEqual(["Service", "dev", "staging", "prod", "Promotions"]);
  });

  it("scopes column headers to columns and the service name to its row", () => {
    renderGrid();

    for (const header of screen.getAllByRole("columnheader")) {
      expect(header).toHaveAttribute("scope", "col");
    }
    expect(screen.getByRole("rowheader", { name: /api/ })).toHaveAttribute("scope", "row");
  });

  it("links the service name to its page", () => {
    renderGrid();

    expect(screen.getByRole("link", { name: "api" })).toHaveAttribute("href", "/services/api");
  });

  it("encodes unusual characters in the service link", () => {
    renderGrid(anOverview({ services: [aService({ name: "a b" })] }));

    expect(screen.getByRole("link", { name: "a b" })).toHaveAttribute("href", "/services/a%20b");
  });

  it("shows the repo under the service name", () => {
    renderGrid();

    expect(screen.getByText("acme/shop-api")).toBeVisible();
  });

  it("puts a cell in every environment column, with Not deployed yet for an empty one", () => {
    const empty = aService({
      cells: [
        { environment: "dev", live: null, age: { days: 0, level: "none" }, lastAttempt: null },
        { environment: "staging", live: null, age: { days: 0, level: "none" }, lastAttempt: null },
        { environment: "prod", live: null, age: { days: 0, level: "none" }, lastAttempt: null },
      ],
      promotions: [],
    });
    renderGrid(anOverview({ services: [empty] }));

    expect(screen.getAllByText("Not deployed yet")).toHaveLength(3);
  });

  it("describes each promotion with a text badge", () => {
    renderGrid();
    const row = screen.getByRole("row", { name: /api/ });

    expect(within(row).getByText(/staging to prod: 14 ahead/)).toBeVisible();
    expect(within(row).getByText("Ahead")).toBeVisible();
    expect(within(row).getByText(/dev to staging: in sync/)).toBeVisible();
    expect(within(row).getByText("In sync")).toBeVisible();
  });

  it("shows the unavailable wording instead of an error when GitHub failed", () => {
    const service = aService({
      promotions: [{ from: "staging", to: "prod", diff: { state: "unavailable", level: "none" } }],
    });
    renderGrid(anOverview({ services: [service] }));

    expect(screen.getByText(/GitHub unavailable, showing what we have/)).toBeVisible();
    expect(screen.getByText("Unavailable")).toBeVisible();
  });

  it("shows the truncated note", () => {
    const service = aService({
      promotions: [
        {
          from: "staging",
          to: "prod",
          diff: { state: "ahead", aheadBy: 80, level: "stale", truncated: false },
        },
      ],
    });
    renderGrid(anOverview({ services: [service] }));

    expect(screen.getByText("Only the oldest 50 are listed")).toBeVisible();
  });
});
