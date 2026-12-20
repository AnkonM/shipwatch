import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { aCommit, aDetail, diff } from "../test/builders.js";
import { PendingChanges } from "./PendingChanges.js";

function renderPending(promotions = aDetail().promotions, repo = "acme/shop-api") {
  return render(<PendingChanges repo={repo} promotions={promotions} />);
}

describe("PendingChanges", () => {
  it("names each promotion with its summary", () => {
    renderPending();

    expect(screen.getByRole("heading", { name: /staging to prod: 2 ahead/ })).toBeVisible();
    expect(screen.getByRole("heading", { name: /dev to staging: in sync/ })).toBeVisible();
  });

  it("lists the pending commits with title, author and a sha linking to the commit", () => {
    renderPending();
    const item = screen.getByText("Fix retry loop").closest("li")!;

    expect(within(item).getByText("sam")).toBeVisible();
    expect(within(item).getByRole("link", { name: "1111111" })).toHaveAttribute(
      "href",
      "https://github.com/acme/shop-api/commit/1111111aaaa222222bbbb333333cccc444444dd",
    );
  });

  it("shows the sha as plain text when the commit url is not a GitHub address", () => {
    renderPending([
      {
        from: "staging",
        to: "prod",
        diff: diff.ahead(1),
        commits: [aCommit({ url: "javascript:alert(1)" })],
      },
    ]);

    expect(screen.queryByRole("link", { name: "1111111" })).toBeNull();
    expect(screen.getByText("1111111")).toBeVisible();
  });

  it("links each pull request to GitHub", () => {
    renderPending();

    expect(screen.getByRole("link", { name: "PR #123" })).toHaveAttribute(
      "href",
      "https://github.com/acme/shop-api/pull/123",
    );
  });

  it("shows several pull requests for one commit", () => {
    const promotions = [
      {
        from: "staging",
        to: "prod",
        diff: diff.ahead(1),
        commits: [aCommit({ prNumbers: [5, 6] })],
      },
    ];
    renderPending(promotions);

    expect(screen.getByRole("link", { name: "PR #5" })).toBeVisible();
    expect(screen.getByRole("link", { name: "PR #6" })).toBeVisible();
  });

  it("shows no pull request link for a commit without one", () => {
    renderPending();
    const item = screen.getByText("Add cache").closest("li")!;

    expect(within(item).queryByRole("link", { name: /^PR/ })).toBeNull();
  });

  it("says the list is cut when more than 50 are pending", () => {
    const commits = Array.from({ length: 50 }, (_, i) => aCommit({ shortSha: `c${i}` }));
    renderPending([{ from: "staging", to: "prod", diff: diff.ahead(80, true), commits }]);

    expect(screen.getByText("Showing the oldest 50 of 80 pending commits")).toBeVisible();
  });

  it("also says so for 51 to 250 pending, where GitHub's own cap is not hit", () => {
    const commits = Array.from({ length: 50 }, (_, i) => aCommit({ shortSha: `c${i}` }));
    renderPending([{ from: "staging", to: "prod", diff: diff.ahead(60, false), commits }]);

    expect(screen.getByText("Showing the oldest 50 of 60 pending commits")).toBeVisible();
  });

  it("has no cut note when every pending commit is listed", () => {
    renderPending();

    expect(screen.queryByText(/Showing the oldest/)).toBeNull();
  });

  it("shows the unavailable wording, not an error, when GitHub failed", () => {
    renderPending([
      {
        from: "staging",
        to: "prod",
        diff: { state: "unavailable", level: "none" },
        commits: [],
      },
    ]);

    expect(screen.getByText("GitHub unavailable, showing what we have")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says nothing is pending when the environments are in sync", () => {
    renderPending();

    expect(screen.getByText("Nothing waiting to ship from dev to staging.")).toBeVisible();
  });

  it("shows a badge with text for the diff state", () => {
    renderPending();

    expect(screen.getByText("Ahead")).toBeVisible();
    expect(screen.getByText("In sync")).toBeVisible();
  });
});
