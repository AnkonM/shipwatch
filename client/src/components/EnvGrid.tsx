import { Link } from "react-router";
import type { Overview } from "../api/types.js";
import { EnvCell } from "./EnvCell.js";
import { Promotions } from "./Promotions.js";

export function EnvGrid({ overview, now }: { overview: Overview; now: Date }) {
  return (
    <div className="sw-glass sw-grid-wrap">
      <table className="sw-grid">
        <caption className="sw-visually-hidden">
          Live version of each service per environment
        </caption>
        <thead>
          <tr>
            <th scope="col">Service</th>
            {overview.environments.map((env) => (
              <th key={env} scope="col">
                {env}
              </th>
            ))}
            <th scope="col">Promotions</th>
          </tr>
        </thead>
        <tbody>
          {overview.services.map((service) => (
            <tr key={service.name}>
              <th scope="row">
                <Link
                  className="sw-link sw-svc__name"
                  to={`/services/${encodeURIComponent(service.name)}`}
                >
                  {service.name}
                </Link>
                <span className="sw-svc__repo">{service.repo}</span>
              </th>
              {overview.environments.map((env) => {
                const cell = service.cells.find((c) => c.environment === env);
                // data-label feeds the phone layout, where the column header row is gone.
                return (
                  <td key={env} data-label={env}>
                    {cell && <EnvCell cell={cell} now={now} />}
                  </td>
                );
              })}
              <td data-label="Promotions">
                <Promotions promotions={service.promotions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
