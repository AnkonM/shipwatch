import { useQuery } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { getChanges } from "../api/endpoints.js";
import { useOverview } from "../api/queries.js";
import { Icon } from "../components/Icon.js";
import { EmptyState } from "../components/EmptyState.js";
import { PageHeading } from "../components/PageHeading.js";
import { QueryView } from "../components/QueryView.js";
import { SuspectList } from "../components/SuspectList.js";
import { useNow } from "../lib/clock.js";
import { validateChanges } from "../lib/changes.js";

interface Submitted {
  at: string;
  windowMinutes: number;
  environment?: string;
  service?: string;
}

export function ChangesPage() {
  const now = useNow();
  const overview = useOverview();
  const [at, setAt] = useState("");
  const [windowMinutes, setWindowMinutes] = useState("120");
  const [environment, setEnvironment] = useState("");
  const [service, setService] = useState("");
  const [error, setError] = useState<{ field: "at" | "windowMinutes"; message: string } | null>(
    null,
  );
  const [submitted, setSubmitted] = useState<Submitted | null>(null);
  const errorId = useId();

  const query = useQuery({
    queryKey: ["changes", submitted],
    queryFn: ({ signal }) => getChanges(submitted as Submitted, signal),
    enabled: submitted !== null,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validateChanges({ at, windowMinutes }, now);
    if (!checked.ok) {
      setError({ field: checked.field, message: checked.error });
      return;
    }
    setError(null);
    // Left out when unchosen, so the server applies its own defaults.
    setSubmitted({
      ...checked.params,
      ...(environment && { environment }),
      ...(service && { service }),
    });
  }

  const invalid = (field: "at" | "windowMinutes") =>
    error?.field === field ? { "aria-invalid": true, "aria-describedby": errorId } : {};

  return (
    <>
      <PageHeading>What changed</PageHeading>
      <p className="sw-page__sub">A ranking heuristic, not root-cause analysis.</p>
      <form onSubmit={submit} noValidate className="sw-glass sw-panel sw-form">
        <label className="sw-field">
          <span className="sw-label">Incident time (your local time)</span>
          <input
            className="sw-input"
            type="datetime-local"
            value={at}
            onChange={(e) => setAt(e.target.value)}
            {...invalid("at")}
          />
        </label>
        <label className="sw-field">
          <span className="sw-label">Window (minutes)</span>
          <input
            className="sw-input"
            type="number"
            min={1}
            max={1440}
            value={windowMinutes}
            onChange={(e) => setWindowMinutes(e.target.value)}
            {...invalid("windowMinutes")}
          />
        </label>
        <label className="sw-field">
          <span className="sw-label">Environment</span>
          <span className="sw-select">
            <select value={environment} onChange={(e) => setEnvironment(e.target.value)}>
              <option value="">Last environment (default)</option>
              {overview.data?.environments.map((env) => (
                <option key={env} value={env}>
                  {env}
                </option>
              ))}
            </select>
            <Icon name="chevron-down" />
          </span>
        </label>
        <label className="sw-field">
          <span className="sw-label">Service (optional)</span>
          <span className="sw-select">
            <select value={service} onChange={(e) => setService(e.target.value)}>
              <option value="">Any service</option>
              {overview.data?.services.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
            <Icon name="chevron-down" />
          </span>
        </label>
        <button type="submit" className="sw-btn sw-btn--primary">
          Find suspects
        </button>
      </form>
      {overview.isError && (
        <p className="sw-muted">
          Couldn't load the environments and services, so only the defaults are offered. The search
          still works.
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="sw-error-text">
          <Icon name="alert" small />
          {error.message}
        </p>
      )}
      {submitted && (
        <QueryView query={query} what="the suspects">
          {(changes) =>
            changes.suspects.length === 0 ? (
              <EmptyState title="No deploys in that window">
                Nothing was deployed to {changes.environment} in the {changes.windowMinutes} minutes
                before that time.
              </EmptyState>
            ) : (
              <>
                <h2 className="sw-section">
                  Deploys to {changes.environment} in the {changes.windowMinutes} minutes before
                  that time
                </h2>
                <SuspectList suspects={changes.suspects} now={now} />
              </>
            )
          }
        </QueryView>
      )}
    </>
  );
}
