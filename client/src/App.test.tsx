import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { App } from "./App.js";

describe("App", () => {
  it("renders the product name as the page heading", () => {
    expect(renderToStaticMarkup(<App />)).toContain("<h1>Shipwatch</h1>");
  });
});
