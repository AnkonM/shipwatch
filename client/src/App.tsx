import { Route, Routes } from "react-router";
import { ErrorBoundary } from "./components/ErrorBoundary.js";
import { Layout } from "./components/Layout.js";
import { ChangesPage } from "./pages/ChangesPage.js";
import { NotFoundPage } from "./pages/NotFoundPage.js";
import { OverviewPage } from "./pages/OverviewPage.js";
import { ServicePage } from "./pages/ServicePage.js";

export function App() {
  return (
    <ErrorBoundary>
      <Layout>
        <Routes>
          <Route path="/" element={<OverviewPage />} />
          <Route path="/services/:name" element={<ServicePage />} />
          <Route path="/changes" element={<ChangesPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Layout>
    </ErrorBoundary>
  );
}
