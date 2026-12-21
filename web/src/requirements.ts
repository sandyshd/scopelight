import { useQuery } from "@tanstack/react-query";
import { api } from "./api";

export interface Requirement {
  id: number;
  number: string;
  principal: string;
  summary: string;
  appliesTo: string;
  frequency: string | null;
  effectiveDate: string | null;
  milestone: number | null;
  saqTypes: string[];
}

/** The newest PCI DSS requirement list. It only changes when the server loads a new data file. */
export function useRequirements() {
  return useQuery({
    queryKey: ["requirements"],
    staleTime: Infinity,
    queryFn: async () => {
      const standards = await api.get<{ id: number; name: string }[]>("/api/standards");
      const pci = standards.find((s) => s.name === "PCI DSS"); // newest version first
      return pci ? api.get<Requirement[]>(`/api/standards/${pci.id}/requirements`) : [];
    },
  });
}
