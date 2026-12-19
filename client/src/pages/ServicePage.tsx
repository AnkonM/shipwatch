import { useParams } from "react-router";
import { PageHeading } from "../components/PageHeading.js";

export function ServicePage() {
  const { name } = useParams();
  return <PageHeading>{name}</PageHeading>;
}
