import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { aCell, GENERATED_AT } from "../test/builders.js";
import { EnvCell } from "./EnvCell.js";

const NOW = new Date(GENERATED_AT);

describe("EnvCell", () => {
  it("shows the short sha, version, deploy time and deployer", () => {
    render(<EnvCell cell={aCell()} now={NOW} />);

    expect(screen.getByText("9fceb02")).toBeVisible();
    expect(screen.getByText("v1.4.2")).toBeVisible();
    expect(screen.getByText(/3 hours ago/)).toBeVisible();
    expect(screen.getByText(/ankon/)).toBeVisible();
  });

  it("shows an age badge with text for a non-final environment", () => {
    render(<EnvCell cell={aCell({ age: { days: 5, level: "warn" } })} now={NOW} />);

    expect(screen.getByText("Age: Warning")).toBeVisible();
  });

  it("shows no age badge when the level is none, as for the final environment", () => {
    render(
      <EnvCell cell={aCell({ environment: "prod", age: { days: 5, level: "none" } })} now={NOW} />,
    );

    expect(screen.queryByText(/^Age:/)).toBeNull();
  });

  it("says nothing has been deployed when live is null", () => {
    render(<EnvCell cell={aCell({ live: null, age: { days: 0, level: "none" } })} now={NOW} />);

    expect(screen.getByText("Not deployed yet")).toBeVisible();
  });

  it("flags a failed attempt newer than the live version", () => {
    const cell = aCell({
      lastAttempt: { status: "failed", at: "2026-12-18T11:00:00.000Z", sha: "abcdef0123456789" },
    });
    render(<EnvCell cell={cell} now={NOW} />);

    expect(screen.getByText("Last attempt failed")).toBeVisible();
    expect(screen.getByText(/1 hour ago/)).toBeVisible();
    expect(screen.getByText("9fceb02")).toBeVisible();
  });

  it("flags a failed attempt even when nothing is live", () => {
    const cell = aCell({
      live: null,
      age: { days: 0, level: "none" },
      lastAttempt: { status: "failed", at: "2026-12-18T11:00:00.000Z", sha: "abcdef0123456789" },
    });
    render(<EnvCell cell={cell} now={NOW} />);

    expect(screen.getByText("Not deployed yet")).toBeVisible();
    expect(screen.getByText("Last attempt failed")).toBeVisible();
  });

  it("copes with a deploy that has no version or deployer", () => {
    const base = aCell();
    const live = { ...base.live!, version: undefined, deployedBy: undefined };
    render(<EnvCell cell={{ ...base, live }} now={NOW} />);

    expect(screen.getByText("9fceb02")).toBeVisible();
  });
});
