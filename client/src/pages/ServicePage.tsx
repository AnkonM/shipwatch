import { useQueryClient } from "@tanstack/react-query";
import { Fragment } from "react";
import { useParams } from "react-router";
import { useServiceDetail } from "../api/queries.js";
import { EnvCell } from "../components/EnvCell.js";
import { LookupBar } from "../components/LookupBar.js";
import { PageHeading } from "../components/PageHeading.js";
import { PromotionPipeline } from "../components/PromotionPipeline.js";
import { PendingChanges } from "../components/PendingChanges.js";
import { QueryView } from "../components/QueryView.js";
import { RefreshButton } from "../components/RefreshButton.js";
import { Timeline } from "../components/Timeline.js";
import { useNow } from "../lib/clock.js";

export function ServicePage() {
  // The route guarantees :name; "" only keeps the type honest.
  const { name = "" } = useParams();
  const query = useServiceDetail(name);
  const queryClient = useQueryClient();
  const now = useNow();

  return (
    <>
      <div className="sw-page__head">
        <PageHeading>{name}</PageHeading>
        <RefreshButton
          // The pending list and the timeline describe the same moment, so they refresh together.
          onRefresh={() => {
            void queryClient.invalidateQueries({ queryKey: ["service", name] });
            void queryClient.invalidateQueries({ queryKey: ["timeline", name] });
          }}
          refreshing={query.isFetching}
        />
      </div>
      <QueryView query={query} what="the service">
        {(detail) => (
          // Keyed by service: React reuses this tree when only :name changes, and a cached service
          // shows no loading state to remount it, so the old choice and result would carry over.
          <Fragment key={name}>
            <p className="sw-page__sub">
              <a className="sw-link sw-repo" href={`https://github.com/${detail.repo}`}>
                {detail.repo}
              </a>
            </p>
            <LookupBar services={[name]} initialService={name} />
            <h2 className="sw-section">Live now</h2>
            <div className="sw-env-cards">
              {detail.cells.map((cell) => (
                <div key={cell.environment} className="sw-glass sw-env-card cell-card">
                  <h3 className="sw-env-card__name">{cell.environment}</h3>
                  <EnvCell cell={cell} now={now} />
                </div>
              ))}
            </div>
            <h2 className="sw-section">Waiting to ship</h2>
            <PromotionPipeline
              environments={detail.cells.map((c) => c.environment)}
              promotions={detail.promotions}
            />
            <PendingChanges repo={detail.repo} promotions={detail.promotions} />
            <h2 className="sw-section">Timeline</h2>
            <div className="sw-glass sw-panel">
              <Timeline service={name} environments={detail.cells.map((c) => c.environment)} />
            </div>
          </Fragment>
        )}
      </QueryView>
    </>
  );
}
