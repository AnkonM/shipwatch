import { describe, expect, it } from "vitest";
import { deepFreeze } from "../../test/deepFreeze.js";
import { adjacentPairs, orderEnvironments } from "./envOrder.js";

const configured = ["dev", "staging", "prod"];

describe("orderEnvironments", () => {
  it.each([
    {
      name: "puts all configured environments in configured order",
      names: ["prod", "dev", "staging"],
      expected: ["dev", "staging", "prod"],
    },
    {
      name: "keeps only the configured environments that are present",
      names: ["prod", "dev"],
      expected: ["dev", "prod"],
    },
    {
      name: "sorts unknown environments after configured ones, alphabetically",
      names: ["qa", "dev", "perf"],
      expected: ["dev", "perf", "qa"],
    },
    { name: "removes duplicates", names: ["dev", "dev"], expected: ["dev"] },
    { name: "returns nothing for no environments", names: [], expected: [] },
  ])("$name", ({ names, expected }) => {
    expect(orderEnvironments(names, configured)).toEqual(expected);
  });

  it("does not mutate its inputs", () => {
    const names = deepFreeze(["prod", "qa", "dev"]);
    expect(() => orderEnvironments(names, deepFreeze([...configured]))).not.toThrow();
  });
});

describe("adjacentPairs", () => {
  it.each([
    {
      name: "pairs each environment with the next one",
      ordered: ["dev", "staging", "prod"],
      expected: [
        ["dev", "staging"],
        ["staging", "prod"],
      ],
    },
    { name: "has no pairs for a single environment", ordered: ["prod"], expected: [] },
  ])("$name", ({ ordered, expected }) => {
    expect(adjacentPairs(deepFreeze(ordered))).toEqual(expected);
  });
});
