import { Link } from "react-router";
import { PageHeading } from "../components/PageHeading.js";

export function NotFoundPage() {
  return (
    <>
      <PageHeading>Page not found</PageHeading>
      <p>
        <Link className="sw-link" to="/">
          Back to the overview
        </Link>
      </p>
    </>
  );
}
