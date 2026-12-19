import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Badge, Center, Loader, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { Spotlight } from "@mantine/spotlight";
import { IconSearch } from "@tabler/icons-react";
import { ENTITIES } from "../../../shared/entities";
import { api } from "../api";
import { ENTITY_ICON, PAGE_ICON } from "../entityMeta";

interface Hit { entity: string; label: string; id: number; title: string; subtitle?: string }

export default function CommandPalette() {
  const nav = useNavigate();
  const [query, setQuery] = useState("");
  const [debounced] = useDebouncedValue(query.trim(), 200);
  const { data: hits, isFetching } = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => api.get<Hit[]>(`/api/search?q=${encodeURIComponent(debounced)}`),
    enabled: debounced.length >= 2,
  });

  const pages = useMemo(
    () => [
      { to: "/", label: "Compliance overview", icon: PAGE_ICON.dashboard, hint: "Dashboard" },
      ...ENTITIES.map((e) => ({ to: `/r/${e.key}`, label: e.plural, icon: ENTITY_ICON[e.key], hint: e.group })),
      ...ENTITIES.filter((e) => e.key !== "merchant-profiles").map((e) => ({ to: `/r/${e.key}/new`, label: `Add ${e.label.toLowerCase()}`, icon: ENTITY_ICON[e.key], hint: "Create" })),
      { to: "/admin/audit", label: "Audit trail", icon: PAGE_ICON.audit, hint: "Administration" },
      { to: "/account", label: "My account", icon: PAGE_ICON.account, hint: "Settings" },
    ],
    [],
  );
  const q = query.trim().toLowerCase();
  const pageMatches = (q ? pages.filter((p) => p.label.toLowerCase().includes(q)) : pages.slice(0, 8)).slice(0, 8);
  const records = debounced.length >= 2 ? hits ?? [] : [];

  return (
    <Spotlight.Root query={query} onQueryChange={setQuery} shortcut={["mod + K", "/"]} scrollable maxHeight={460} radius="lg" shadow="xl">
      <Spotlight.Search placeholder="Search records or jump to a page…" leftSection={<IconSearch size={18} stroke={1.7} />} rightSection={isFetching ? <Loader size="xs" /> : undefined} />
      <Spotlight.ActionsList>
        {records.length > 0 && (
          <Spotlight.ActionsGroup label="Records">
            {records.map((h) => {
              const IconC = ENTITY_ICON[h.entity];
              return (
                <Spotlight.Action
                  key={`${h.entity}-${h.id}`}
                  label={h.title}
                  description={h.subtitle}
                  leftSection={<IconC size={18} stroke={1.6} />}
                  rightSection={<Badge variant="default" size="sm">{h.label}</Badge>}
                  highlightQuery
                  onClick={() => nav(`/r/${h.entity}/${h.id}`)}
                />
              );
            })}
          </Spotlight.ActionsGroup>
        )}
        {pageMatches.length > 0 && (
          <Spotlight.ActionsGroup label={q ? "Pages and actions" : "Go to"}>
            {pageMatches.map((p) => (
              <Spotlight.Action
                key={p.to}
                label={p.label}
                leftSection={<p.icon size={18} stroke={1.6} />}
                rightSection={<Text fz="xs" c="dimmed">{p.hint}</Text>}
                highlightQuery
                onClick={() => nav(p.to)}
              />
            ))}
          </Spotlight.ActionsGroup>
        )}
        {records.length === 0 && pageMatches.length === 0 && (
          <Spotlight.Empty>
            <Center py="md">{isFetching ? "Searching…" : `No results for "${query}"`}</Center>
          </Spotlight.Empty>
        )}
      </Spotlight.ActionsList>
    </Spotlight.Root>
  );
}
