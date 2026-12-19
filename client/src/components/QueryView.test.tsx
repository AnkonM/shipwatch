import { useQuery } from "@tanstack/react-query";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render.js";
import { QueryView } from "./QueryView.js";

function Probe({ fn }: { fn: () => Promise<string> }) {
  const query = useQuery({ queryKey: ["probe"], queryFn: fn });
  return (
    <QueryView query={query} what="the probe">
      {(data) => <p>Got {data}</p>}
    </QueryView>
  );
}

describe("QueryView", () => {
  it("shows a loading status while the data is on its way", () => {
    renderWithProviders(<Probe fn={() => new Promise(() => undefined)} />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading the probe");
  });

  it("renders the data once it arrives", async () => {
    renderWithProviders(<Probe fn={() => Promise.resolve("42")} />);

    expect(await screen.findByText("Got 42")).toBeVisible();
  });

  it("shows an alert with the error message when the call fails", async () => {
    renderWithProviders(<Probe fn={() => Promise.reject(new Error("boom"))} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong.");
  });

  it("tries again when Retry is pressed", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error("boom")).mockResolvedValue("ok");
    renderWithProviders(<Probe fn={fn} />);

    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Got ok")).toBeVisible();
  });
});
