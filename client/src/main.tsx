import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App.js";
import { createQueryClient } from "./lib/queryClient.js";
// Order matters: tokens define the variables the component styles and the app layer read.
import "./styles/tokens.css";
import "./styles/components.css";
import "./styles/app.css";

const container = document.getElementById("root");
if (!container) throw new Error("index.html is missing the #root element");

const queryClient = createQueryClient();

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
