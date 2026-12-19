import { useQuery } from "@tanstack/react-query";
import { getOverview } from "./endpoints.js";

export const useOverview = () =>
  useQuery({ queryKey: ["overview"], queryFn: ({ signal }) => getOverview(signal) });
