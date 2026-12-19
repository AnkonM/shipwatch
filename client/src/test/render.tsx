import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { ClockContext } from "../lib/clock.js";
import { GENERATED_AT } from "./builders.js";

/** A fresh client per test with retries off, so a failing call fails at once and nothing leaks. */
export function testQueryClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15_000 } } });
}

/** Time is fixed at the overview's generatedAt, so "3 hours ago" never depends on the real clock. */
export const TEST_NOW = new Date(GENERATED_AT);

export function renderWithProviders(ui: ReactElement, { route = "/" }: { route?: string } = {}) {
  const client = testQueryClient();
  return {
    client,
    ...render(
      <ClockContext.Provider value={() => TEST_NOW}>
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
        </QueryClientProvider>
      </ClockContext.Provider>,
    ),
  };
}
