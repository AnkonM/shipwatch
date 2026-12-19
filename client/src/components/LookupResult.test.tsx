import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { aLookup } from "../test/builders.js";
import { LookupResult } from "./LookupResult.js";

describe("LookupResult", () => {
  it("names a commit lookup by its short sha when there is no PR or title", () => {
    render(
      <LookupResult result={aLookup({ target: { sha: "abc1234def", shortSha: "abc1234" } })} />,
    );

    expect(screen.getByText("abc1234")).toBeVisible();
    expect(screen.queryByText(/#/)).toBeNull();
  });

  it("shows which sha is live where it is known", () => {
    render(<LookupResult result={aLookup()} />);

    expect(screen.getByText("live is aaaaaaa")).toBeVisible();
  });

  it("gives No a text badge, not just a colour", () => {
    render(<LookupResult result={aLookup()} />);

    expect(screen.getByText("No")).toBeVisible();
  });
});
