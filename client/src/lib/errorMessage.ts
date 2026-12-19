import { ApiError, ContractError } from "../api/client.js";

/** Text safe to show a person: never a stack trace or an internal message. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "NETWORK") {
      return "Could not reach the server. Check your connection and try again.";
    }
    return error.message;
  }
  if (error instanceof ContractError) return "The server sent a response this page can't read.";
  return "Something went wrong.";
}
