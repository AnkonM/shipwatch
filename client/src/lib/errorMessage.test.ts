import { describe, expect, it } from "vitest";
import { ApiError, ContractError } from "../api/client.js";
import { errorMessage } from "./errorMessage.js";

describe("errorMessage", () => {
  it("uses the server's message for an API error", () => {
    expect(errorMessage(new ApiError(404, "NOT_FOUND", "Unknown service"))).toBe("Unknown service");
  });

  it("explains a network failure", () => {
    expect(errorMessage(new ApiError(0, "NETWORK", "Could not reach the server"))).toBe(
      "Could not reach the server. Check your connection and try again.",
    );
  });

  it("says the response was unexpected for a contract error", () => {
    expect(errorMessage(new ContractError("/overview", "mismatch"))).toBe(
      "The server sent a response this page can't read.",
    );
  });

  it("hides the details of anything else", () => {
    expect(errorMessage(new Error("TypeError: x is undefined at line 3"))).toBe(
      "Something went wrong.",
    );
  });
});
