import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { aDetail, diff } from "../test/builders.js";
import { PromotionPipeline } from "./PromotionPipeline.js";

const ENVS = ["dev", "staging", "prod"];

describe("PromotionPipeline", () => {
  it("reads the counts and the limit out loud through one image label", () => {
    render(<PromotionPipeline environments={ENVS} promotions={aDetail().promotions} />);

    const label = screen.getByRole("img").getAttribute("aria-label");

    expect(label).toContain("dev to staging: in sync, within the limit");
    expect(label).toContain("staging to prod: 2 ahead, over the limit");
  });

  it("draws a dashed bar only for a promotion over its limit", () => {
    const { container } = render(
      <PromotionPipeline environments={ENVS} promotions={aDetail().promotions} />,
    );

    const bars = container.querySelectorAll(".sw-pipe__bar");

    expect(bars).toHaveLength(2);
    expect(bars[0]).not.toHaveClass("sw-pipe__bar--warn");
    expect(bars[1]).toHaveClass("sw-pipe__bar--warn");
  });

  it("keeps the bar solid when the diff is unavailable, since it is not over the limit", () => {
    const { container } = render(
      <PromotionPipeline
        environments={ENVS}
        promotions={[
          {
            from: "dev",
            to: "staging",
            diff: { state: "unavailable", level: "none" },
            commits: [],
          },
        ]}
      />,
    );

    expect(container.querySelector(".sw-pipe__bar--warn")).toBeNull();
  });

  it("shows the count above a bar that has commits waiting", () => {
    render(
      <PromotionPipeline
        environments={ENVS}
        promotions={[{ from: "dev", to: "staging", diff: diff.ahead(3), commits: [] }]}
      />,
    );

    expect(screen.getByText("3 ahead")).toBeVisible();
  });

  it("says a promotion is not known when the diff is unavailable", () => {
    render(
      <PromotionPipeline
        environments={ENVS}
        promotions={[
          {
            from: "dev",
            to: "staging",
            diff: { state: "unavailable", level: "none" },
            commits: [],
          },
        ]}
      />,
    );

    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("not known");
  });

  it("is left out when there is nothing to promote between", () => {
    const { container } = render(<PromotionPipeline environments={["prod"]} promotions={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
