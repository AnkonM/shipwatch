import { EmptyState } from "../components/EmptyState.js";
import { EnvGrid } from "../components/EnvGrid.js";
import { LookupBar } from "../components/LookupBar.js";
import { PageHeading } from "../components/PageHeading.js";
import { QueryView } from "../components/QueryView.js";
import { RefreshButton } from "../components/RefreshButton.js";
import { useOverview } from "../api/queries.js";

export function OverviewPage() {
  const query = useOverview();
  return (
    <>
      <div className="page-title-row">
        <PageHeading>Overview</PageHeading>
        <RefreshButton onRefresh={() => void query.refetch()} refreshing={query.isFetching} />
      </div>
      <QueryView query={query} what="the overview">
        {(overview) =>
          overview.services.length === 0 ? (
            <EmptyState title="No services yet">
              Services appear here after the first deploy event is reported.
            </EmptyState>
          ) : (
            // Ages are measured from when the server built the response, so they match the data.
            <>
              <LookupBar services={overview.services.map((s) => s.name)} />
              <EnvGrid overview={overview} now={new Date(overview.generatedAt)} />
            </>
          )
        }
      </QueryView>
    </>
  );
}
