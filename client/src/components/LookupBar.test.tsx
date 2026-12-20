import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../api/client.js";
import * as endpoints from "../api/endpoints.js";
import { aLookup } from "../test/builders.js";
import { renderWithProviders } from "../test/render.js";
import { LookupBar } from "./LookupBar.js";

vi.mock("../api/endpoints.js");
const getLookup = vi.mocked(endpoints.getLookup);

beforeEach(() => {
  getLookup.mockReset();
});

const renderBar = (props: { initialService?: string } = {}) =>
  renderWithProviders(<LookupBar services={["api", "web"]} {...props} />);

async function lookUpPr(value: string) {
  await userEvent.type(screen.getByLabelText("PR number"), value);
  await userEvent.click(screen.getByRole("button", { name: "Look up" }));
}

describe("LookupBar form", () => {
  it("labels every control", () => {
    renderBar();

    expect(screen.getByLabelText("Service")).toBeVisible();
    expect(screen.getByLabelText("Look up by")).toBeVisible();
    expect(screen.getByLabelText("PR number")).toBeVisible();
  });

  it("lists the services and starts on the first", () => {
    renderBar();

    expect(screen.getByLabelText("Service")).toHaveValue("api");
    expect(screen.getAllByRole("option", { name: /^(api|web)$/ })).toHaveLength(2);
  });

  it("preselects the given service", () => {
    renderBar({ initialService: "web" });

    expect(screen.getByLabelText("Service")).toHaveValue("web");
  });

  it("relabels the input when looking up by commit", async () => {
    renderBar();

    await userEvent.selectOptions(screen.getByLabelText("Look up by"), "sha");

    expect(screen.getByLabelText("Commit SHA")).toBeVisible();
  });
});

describe("LookupBar validation", () => {
  it("rejects an empty PR number without calling the API", async () => {
    renderBar();

    await userEvent.click(screen.getByRole("button", { name: "Look up" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Enter a PR number");
    expect(getLookup).not.toHaveBeenCalled();
  });

  it("rejects a non-numeric PR number", async () => {
    renderBar();

    await lookUpPr("abc");

    expect(screen.getByRole("alert")).toHaveTextContent("PR number must be a whole number");
    expect(getLookup).not.toHaveBeenCalled();
  });

  it.each(["abc12", "zzzzzzz", "a".repeat(41)])("rejects the sha %j", async (sha) => {
    renderBar();
    await userEvent.selectOptions(screen.getByLabelText("Look up by"), "sha");

    await userEvent.type(screen.getByLabelText("Commit SHA"), sha);
    await userEvent.click(screen.getByRole("button", { name: "Look up" }));

    expect(screen.getByRole("alert")).toHaveTextContent("SHA must be 7 to 40 hex characters");
    expect(getLookup).not.toHaveBeenCalled();
  });

  it("ties the error to the input and marks it invalid", async () => {
    renderBar();

    await userEvent.click(screen.getByRole("button", { name: "Look up" }));

    const input = screen.getByLabelText("PR number");
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Enter a PR number");
  });

  it("clears the error after a valid lookup", async () => {
    getLookup.mockResolvedValue(aLookup());
    renderBar();
    await userEvent.click(screen.getByRole("button", { name: "Look up" }));

    await lookUpPr("123");

    expect(await screen.findByText("Fix retry loop")).toBeVisible();
    expect(screen.queryByText("Enter a PR number")).toBeNull();
  });
});

describe("LookupBar results", () => {
  it("looks up a PR in the chosen service", async () => {
    getLookup.mockResolvedValue(aLookup());
    renderBar();
    await userEvent.selectOptions(screen.getByLabelText("Service"), "web");

    await lookUpPr("123");

    expect(getLookup).toHaveBeenCalledWith({ service: "web", pr: 123 });
  });

  it("looks up a sha, trimmed and lowercased", async () => {
    getLookup.mockResolvedValue(aLookup());
    renderBar();
    await userEvent.selectOptions(screen.getByLabelText("Look up by"), "sha");

    await userEvent.type(screen.getByLabelText("Commit SHA"), " ABC1234 {Enter}");

    expect(getLookup).toHaveBeenCalledWith({ service: "api", sha: "abc1234" });
  });

  it("submits with Enter from the input", async () => {
    getLookup.mockResolvedValue(aLookup());
    renderBar();

    await userEvent.type(screen.getByLabelText("PR number"), "123{Enter}");

    expect(getLookup).toHaveBeenCalledOnce();
  });

  it("shows a loading status and disables the button while waiting", async () => {
    getLookup.mockReturnValue(new Promise(() => undefined));
    renderBar();

    await lookUpPr("123");

    expect(screen.getByRole("status")).toHaveTextContent("Loading the lookup result");
    expect(screen.getByRole("button", { name: "Look up" })).toBeDisabled();
  });

  it("names the target", async () => {
    getLookup.mockResolvedValue(aLookup());
    renderBar();

    await lookUpPr("123");

    expect(await screen.findByText("Fix retry loop")).toBeVisible();
    expect(screen.getByText(/#123/)).toBeVisible();
    expect(screen.getByText("abc1234")).toBeVisible();
  });

  it("answers yes, no and unknown per environment, in words", async () => {
    getLookup.mockResolvedValue(aLookup());
    renderBar();

    await lookUpPr("123");

    const dev = (await screen.findByText("dev")).closest("li")!;
    const staging = screen.getByText("staging").closest("li")!;
    const prod = screen.getByText("prod").closest("li")!;
    expect(dev).toHaveTextContent("Yes");
    expect(staging).toHaveTextContent("No");
    expect(prod).toHaveTextContent("Unknown");
  });

  it("says nothing is deployed where there is no deploy", async () => {
    getLookup.mockResolvedValue(aLookup());
    renderBar();

    await lookUpPr("123");

    expect(await screen.findByText("Nothing deployed there yet")).toBeVisible();
  });

  it("says it could not check when GitHub failed for an environment", async () => {
    getLookup.mockResolvedValue(
      aLookup({
        environments: [
          { environment: "dev", deployedSha: "aaaaaaa1", contained: null, reason: "unavailable" },
        ],
      }),
    );
    renderBar();

    await lookUpPr("123");

    expect(await screen.findByText("Couldn't check right now")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says an unmerged PR isn't merged yet and lists no environments", async () => {
    getLookup.mockResolvedValue(aLookup({ state: "not_merged", environments: [] }));
    renderBar();

    await lookUpPr("123");

    expect(await screen.findByText("This PR isn't merged yet")).toBeVisible();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("says not found for a 404", async () => {
    getLookup.mockRejectedValue(new ApiError(404, "NOT_FOUND", "PR not found"));
    renderBar();

    await lookUpPr("123");

    expect(await screen.findByRole("alert")).toHaveTextContent("Not found for this service");
  });

  it("says GitHub can't be reached for a 502", async () => {
    getLookup.mockRejectedValue(new ApiError(502, "UPSTREAM_ERROR", "bad gateway"));
    renderBar();

    await lookUpPr("123");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "GitHub can't be reached right now. Try again.",
    );
  });

  it("shows other errors with the shared wording", async () => {
    getLookup.mockRejectedValue(new Error("boom"));
    renderBar();

    await lookUpPr("123");

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
  });

  it("tries the same lookup again with Retry", async () => {
    getLookup
      .mockRejectedValueOnce(new ApiError(502, "UPSTREAM_ERROR", "x"))
      .mockResolvedValue(aLookup());
    renderBar();
    await lookUpPr("123");

    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Fix retry loop")).toBeVisible();
    expect(getLookup).toHaveBeenCalledTimes(2);
  });
});

describe("LookupBar when the service list changes", () => {
  function Harness() {
    const [services, setServices] = useState(["api", "web"]);
    return (
      <>
        <button type="button" onClick={() => setServices(["web"])}>
          Drop api
        </button>
        <LookupBar services={services} initialService="api" />
      </>
    );
  }

  it("falls back to a listed service if the chosen one disappears", async () => {
    getLookup.mockResolvedValue(aLookup());
    renderWithProviders(<Harness />);

    await userEvent.click(screen.getByRole("button", { name: "Drop api" }));
    await lookUpPr("5");

    expect(getLookup).toHaveBeenCalledWith({ service: "web", pr: 5 });
    expect(screen.getByLabelText("Service")).toHaveValue("web");
  });
});
