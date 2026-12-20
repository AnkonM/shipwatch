import { useMutation } from "@tanstack/react-query";
import { useId, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../api/client.js";
import { getLookup, type LookupParams } from "../api/endpoints.js";
import { errorMessage } from "../lib/errorMessage.js";
import { validateLookup, type LookupMode } from "../lib/lookup.js";
import { ErrorState } from "./ErrorState.js";
import { Loading } from "./Loading.js";
import { LookupResult } from "./LookupResult.js";

function lookupErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 404) return "Not found for this service";
  if (error instanceof ApiError && error.status === 502) {
    return "GitHub can't be reached right now. Try again.";
  }
  return errorMessage(error);
}

/** "Is my PR live?": one question, answered per environment. */
export function LookupBar({
  services,
  initialService,
}: {
  services: string[];
  initialService?: string;
}) {
  const [chosen, setChosen] = useState(initialService ?? services[0] ?? "");
  // The list can change under us; never query a service the select no longer offers.
  const service = services.includes(chosen) ? chosen : (services[0] ?? "");
  const [mode, setMode] = useState<LookupMode>("pr");
  const [value, setValue] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const lookup = useMutation({ mutationFn: (params: LookupParams) => getLookup(params) });

  function submit(event: FormEvent) {
    event.preventDefault();
    const checked = validateLookup(mode, value);
    if (!checked.ok) {
      setValidationError(checked.error);
      input.current?.focus();
      return;
    }
    setValidationError(null);
    lookup.mutate({ service, ...checked.lookup });
  }

  const inputLabel = mode === "pr" ? "PR number" : "Commit SHA";

  return (
    <section aria-labelledby="lookup-heading" className="lookup">
      <h2 id="lookup-heading">Is my change live?</h2>
      <form onSubmit={submit} noValidate className="lookup-form">
        <label>
          Service
          <select value={service} onChange={(e) => setChosen(e.target.value)}>
            {services.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Look up by
          <select
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as LookupMode);
              setValue("");
              setValidationError(null);
            }}
          >
            <option value="pr">PR number</option>
            <option value="sha">Commit SHA</option>
          </select>
        </label>
        <label>
          {inputLabel}
          <input
            ref={input}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-invalid={validationError ? true : undefined}
            aria-describedby={validationError ? errorId : undefined}
            autoComplete="off"
          />
        </label>
        <button type="submit" disabled={lookup.isPending}>
          Look up
        </button>
      </form>
      {validationError && (
        <p id={errorId} role="alert" className="field-error">
          <span aria-hidden="true">✕ </span>
          {validationError}
        </p>
      )}
      {lookup.isPending && <Loading what="the lookup result" />}
      {lookup.isError && (
        <ErrorState
          message={lookupErrorMessage(lookup.error)}
          onRetry={() => lookup.variables && lookup.mutate(lookup.variables)}
        />
      )}
      {lookup.isSuccess && <LookupResult result={lookup.data} />}
    </section>
  );
}
