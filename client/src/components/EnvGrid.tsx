import { Link } from "react-router";
import type { Overview } from "../api/types.js";
import { EnvCell } from "./EnvCell.js";
import { Promotions } from "./Promotions.js";

export function EnvGrid({ overview, now }: { overview: Overview; now: Date }) {
  return (
    <div className="table-scroll">
      <table className="grid">
        <caption className="sr-only">Live version of each service per environment</caption>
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
                <Link to={`/services/${encodeURIComponent(service.name)}`}>{service.name}</Link>
                <div className="muted">{service.repo}</div>
              </th>
              {overview.environments.map((env) => {
                const cell = service.cells.find((c) => c.environment === env);
                return <td key={env}>{cell && <EnvCell cell={cell} now={now} />}</td>;
              })}
              <td>
                <Promotions promotions={service.promotions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
