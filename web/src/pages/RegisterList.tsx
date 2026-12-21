import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDebouncedValue } from "@mantine/hooks";
import {
  ActionIcon, Anchor, Badge, Box, Button, Checkbox, CloseButton, Group, Menu, Pagination, Paper, Pill, SegmentedControl, Select, Skeleton, Table, Text, TextInput, Tooltip,
} from "@mantine/core";
import {
  IconArchive, IconArrowBackUp, IconChevronDown, IconChevronUp, IconDots, IconDownload, IconEye, IconFilterOff, IconPencil, IconPlus, IconSearch, IconSelector, IconUpload,
} from "@tabler/icons-react";
import { api, type Paged, type Row } from "../api";
import { useAuth } from "../auth";
import { ENTITY_ICON } from "../entityMeta";
import { EmptyBlock, ErrorAlert, FieldValue, notify, PageHeader, prettyOption, useEntity, useOptions } from "../components/ui";
import type { EntityDef, FieldDef } from "../../../shared/entities";

const PAGE_SIZES = ["10", "25", "50", "100"];

function RefFilter({ field, value, onChange }: { field: FieldDef; value: string | null; onChange: (v: string | null) => void }) {
  const { data } = useOptions(field.ref);
  return (
    <Select
      aria-label={`Filter by ${field.label}`}
      placeholder={field.label}
      data={(data ?? []).map((o) => ({ value: String(o.id), label: o.title ?? `#${o.id}` }))}
      value={value}
      onChange={onChange}
      clearable
      searchable
      allowDeselect
      w={190}
      comboboxProps={{ width: 260, position: "bottom-start" }}
    />
  );
}

/** A filter that came in through the URL (e.g. "View all" from a linked record) and has no control in the toolbar. */
function FilterPill({ field, value, onRemove }: { field: FieldDef; value: string; onRemove: () => void }) {
  const { data } = useOptions(field.ref, field.type === "ref" || field.type === "multiref");
  const shown =
    field.type === "ref" || field.type === "multiref"
      ? data?.find((o) => String(o.id) === value)?.title ?? `#${value}`
      : field.type === "bool"
        ? (value === "true" ? "Yes" : "No")
        : prettyOption(value);
  return (
    <Pill withRemoveButton onRemove={onRemove} size="md">
      <Text span fz="xs" c="dimmed">{field.label}:</Text> <Text span fz="xs" fw={600}>{shown}</Text>
    </Pill>
  );
}

const CODE_LIKE = /code$|^merchantId$|^serialNumber$|^ipAddress$/i;
/** Free text wraps (within a sensible width); codes, links, badges and dates stay on one line. */
const cellStyle = (f: FieldDef, isLink: boolean): CSSProperties =>
  f.type === "textarea" || (f.type === "text" && !CODE_LIKE.test(f.name))
    ? { minWidth: isLink ? 200 : 160, maxWidth: 340 }
    : { whiteSpace: "nowrap" };

function titleOf(entity: EntityDef, f: FieldDef, row: Row) {
  const v = row[f.name];
  if (v === null || v === undefined || v === "") return "Untitled";
  if (f.type === "select") return prettyOption(String(v));
  if (f.type === "ref") return v.title ?? `#${v.id}`;
  return String(v ?? row[entity.titleField]);
}

export default function RegisterList() {
  const entity = useEntity();
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [debounced] = useDebouncedValue(q, 300);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const set = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    if (k !== "page") p.delete("page");
    setParams(p, { replace: true });
  };

  useEffect(() => setQ(params.get("q") ?? ""), [entity?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if ((params.get("q") ?? "") !== debounced.trim()) set("q", debounced.trim());
  }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps

  const qs = params.toString();
  useEffect(() => setSelected([]), [qs, entity?.key]);

  const { data, error, isLoading, isFetching } = useQuery({
    queryKey: ["list", entity?.key, qs],
    queryFn: () => api.get<Paged<Row>>(`/api/entities/${entity!.key}?${qs}`),
    enabled: !!entity,
    placeholderData: keepPreviousData,
  });

  const cols = useMemo(() => entity?.fields.filter((f) => f.list) ?? [], [entity]);
  if (!entity) return <EmptyBlock icon={IconSearch} title="Register not found" description="Pick a register from the menu on the left." />;

  const IconE = ENTITY_ICON[entity.key];
  const linkField = cols.find((f) => f.name === entity.titleField) ?? cols[0];
  const filterFields = entity.fields.filter((f) => f.list && (f.type === "select" || f.type === "ref") && f.name !== "parentId").slice(0, 3);
  const extraFilters = [...params.entries()]
    .filter(([k]) => k.startsWith("f.") && !filterFields.some((f) => `f.${f.name}` === k))
    .map(([k, v]) => ({ k, v, field: entity.fields.find((f) => f.name === k.slice(2)) }))
    .filter((x): x is { k: string; v: string; field: FieldDef } => !!x.field);
  const sort = params.get("sort");
  const dir = params.get("dir") ?? "desc";
  const archived = params.get("archived") === "true";
  const page = Number(params.get("page") ?? 1);
  const pageSize = params.get("pageSize") ?? "25";
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = !!params.get("q") || [...params.keys()].some((k) => k.startsWith("f."));
  const rows = data?.items ?? [];
  const allChecked = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  const someChecked = rows.some((r) => selected.includes(r.id));
  const noun = (n: number) => (n === 1 ? entity.label.toLowerCase() : entity.plural.toLowerCase());

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["list", entity.key] });
    qc.invalidateQueries({ queryKey: ["record", entity.key] });
    qc.invalidateQueries({ queryKey: ["counts"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    qc.invalidateQueries({ queryKey: ["options", entity.key] });
  };

  const bulk = async (action: "archive" | "restore", ids: number[]) => {
    setBusy(true);
    try {
      const r = await api.post<{ updated: number }>(`/api/entities/${entity.key}/bulk`, { action, ids });
      notify.ok(`${r.updated} ${noun(r.updated)} ${action === "archive" ? "archived" : "restored"}.`);
      setSelected([]);
      refresh();
    } catch (e) {
      notify.error(e);
    } finally {
      setBusy(false);
    }
  };

  const clearFilters = () => {
    const p = new URLSearchParams();
    if (archived) p.set("archived", "true");
    if (params.get("pageSize")) p.set("pageSize", pageSize);
    setQ("");
    setParams(p, { replace: true });
  };

  const exportXlsx = () => api.download(`/api/import/${entity.key}/export`, `${entity.key}.xlsx`).catch(notify.error);

  const sortHeader = (f: FieldDef) => {
    const sortable = !["ref", "multiref", "sharedref", "sharedmultiref"].includes(f.type);
    const active = sort === f.name;
    if (!sortable) return f.label;
    const SortIcon = active ? (dir === "asc" ? IconChevronUp : IconChevronDown) : IconSelector;
    return (
      <button
        className="sort-btn"
        onClick={() => {
          const p = new URLSearchParams(params);
          p.set("sort", f.name);
          p.set("dir", active && dir === "asc" ? "desc" : "asc");
          setParams(p, { replace: true });
        }}
      >
        {f.label}
        <SortIcon size={13} stroke={2} style={{ opacity: active ? 1 : 0.45 }} />
      </button>
    );
  };

  return (
    <>
      <PageHeader
        title={entity.plural}
        icon={IconE}
        description={entity.description}
        badges={data ? <Badge variant="default" radius="sm" className="tabular">{data.total}</Badge> : null}
        actions={
          <>
            <Button variant="default" leftSection={<IconDownload size={16} />} onClick={exportXlsx}>Export</Button>
            {canWrite && entity.importable && (
              <Button variant="default" leftSection={<IconUpload size={16} />} component={Link} to={`/r/${entity.key}/upload`}>Bulk upload</Button>
            )}
            {canWrite && (
              <Button leftSection={<IconPlus size={16} />} component={Link} to={`/r/${entity.key}/new`}>Add {entity.label.toLowerCase()}</Button>
            )}
          </>
        }
      />
      <ErrorAlert error={error} />

      <Paper p={0} style={{ overflow: "hidden" }}>
        {selected.length > 0 ? (
          <Group justify="space-between" px="md" py={10} bg="var(--mantine-color-brand-light)" mih={57}>
            <Group gap="sm">
              <Text fz="sm" fw={600} c="var(--mantine-color-brand-light-color)">{selected.length} selected</Text>
              {!archived ? (
                <Button size="xs" variant="white" leftSection={<IconArchive size={14} />} loading={busy} onClick={() => bulk("archive", selected)}>Archive</Button>
              ) : (
                <Button size="xs" variant="white" leftSection={<IconArrowBackUp size={14} />} loading={busy} onClick={() => bulk("restore", selected)}>Restore</Button>
              )}
            </Group>
            <Button size="xs" variant="subtle" onClick={() => setSelected([])}>Clear selection</Button>
          </Group>
        ) : (
          <Group justify="space-between" px="md" py={12} gap="sm" style={{ borderBottom: "1px solid var(--app-border)" }}>
            <Group gap="sm" wrap="wrap">
              <TextInput
                role="search"
                aria-label={`Search ${entity.plural.toLowerCase()}`}
                placeholder={`Search ${entity.plural.toLowerCase()}`}
                leftSection={<IconSearch size={15} />}
                value={q}
                onChange={(e) => setQ(e.currentTarget.value)}
                rightSection={q ? <CloseButton size="sm" aria-label="Clear search" onClick={() => setQ("")} /> : null}
                w={260}
              />
              {filterFields.map((f) =>
                f.type === "ref" ? (
                  <RefFilter key={f.name} field={f} value={params.get(`f.${f.name}`)} onChange={(v) => set(`f.${f.name}`, v)} />
                ) : (
                  <Select
                    key={f.name}
                    aria-label={`Filter by ${f.label}`}
                    placeholder={f.label}
                    data={f.options!.map((o) => ({ value: o, label: prettyOption(o) }))}
                    value={params.get(`f.${f.name}`)}
                    onChange={(v) => set(`f.${f.name}`, v)}
                    clearable
                    allowDeselect
                    w={170}
                    comboboxProps={{ width: 240, position: "bottom-start" }}
                  />
                ),
              )}
              {extraFilters.map((x) => <FilterPill key={x.k} field={x.field} value={x.v} onRemove={() => set(x.k, null)} />)}
              {filtered && (
                <Button variant="subtle" color="gray" size="xs" leftSection={<IconFilterOff size={14} />} onClick={clearFilters}>Clear</Button>
              )}
            </Group>
            <SegmentedControl
              size="xs"
              aria-label="Show active or archived records"
              value={archived ? "archived" : "active"}
              onChange={(v) => set("archived", v === "archived" ? "true" : null)}
              data={[{ value: "active", label: "Active" }, { value: "archived", label: "Archived" }]}
            />
          </Group>
        )}

        <Table.ScrollContainer minWidth={Math.max(640, cols.length * 150)} type="native">
          <Table className="data-table" verticalSpacing={9} horizontalSpacing="md" style={{ opacity: isFetching && !isLoading ? 0.65 : 1, transition: "opacity 120ms" }}>
            <Table.Thead>
              <Table.Tr>
                {canWrite && (
                  <Table.Th w={44}>
                    <Checkbox
                      size="xs"
                      aria-label="Select all rows on this page"
                      checked={allChecked}
                      indeterminate={someChecked && !allChecked}
                      onChange={() => setSelected(allChecked ? [] : rows.map((r) => r.id))}
                    />
                  </Table.Th>
                )}
                {cols.map((f) => (
                  <Table.Th key={f.name} aria-sort={sort === f.name ? (dir === "asc" ? "ascending" : "descending") : undefined}>
                    {sortHeader(f)}
                  </Table.Th>
                ))}
                <Table.Th w={52}><Box component="span" className="sr-only">Actions</Box></Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <Table.Tr key={i}>
                    {canWrite && <Table.Td><Skeleton h={14} w={14} /></Table.Td>}
                    {cols.map((f, j) => <Table.Td key={f.name}><Skeleton h={12} w={j === 0 ? "70%" : "50%"} /></Table.Td>)}
                    <Table.Td />
                  </Table.Tr>
                ))}
              {rows.map((row) => {
                const isSel = selected.includes(row.id);
                return (
                  <Table.Tr key={row.id} data-selected={isSel || undefined}>
                    {canWrite && (
                      <Table.Td>
                        <Checkbox
                          size="xs"
                          aria-label={`Select ${titleOf(entity, linkField, row)}`}
                          checked={isSel}
                          onChange={() => setSelected((s) => (isSel ? s.filter((x) => x !== row.id) : [...s, row.id]))}
                        />
                      </Table.Td>
                    )}
                    {cols.map((f) => (
                      <Table.Td key={f.name} style={cellStyle(f, f === linkField)}>
                        {f === linkField ? (
                          <Anchor component={Link} to={`/r/${entity.key}/${row.id}`} fz="sm" fw={600}>{titleOf(entity, f, row)}</Anchor>
                        ) : CODE_LIKE.test(f.name) && row[f.name] ? (
                          <Text span fz="xs" className="mono">{String(row[f.name])}</Text>
                        ) : (
                          <FieldValue field={f} value={row[f.name]} />
                        )}
                      </Table.Td>
                    ))}
                    <Table.Td>
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target>
                          <ActionIcon aria-label={`Actions for ${titleOf(entity, linkField, row)}`}><IconDots size={16} /></ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconEye size={15} />} onClick={() => nav(`/r/${entity.key}/${row.id}`)}>View details</Menu.Item>
                          {canWrite && !row.archived && (
                            <Menu.Item leftSection={<IconPencil size={15} />} onClick={() => nav(`/r/${entity.key}/${row.id}/edit`)}>Edit</Menu.Item>
                          )}
                          {canWrite && (
                            <>
                              <Menu.Divider />
                              {row.archived ? (
                                <Menu.Item leftSection={<IconArrowBackUp size={15} />} onClick={() => bulk("restore", [row.id])}>Restore</Menu.Item>
                              ) : (
                                <Menu.Item leftSection={<IconArchive size={15} />} color="amber.8" onClick={() => bulk("archive", [row.id])}>Archive</Menu.Item>
                              )}
                            </>
                          )}
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>

        {data && rows.length === 0 && (
          <EmptyBlock
            icon={filtered ? IconSearch : IconE}
            title={filtered ? "No matching records" : archived ? `No archived ${entity.plural.toLowerCase()}` : `No ${entity.plural.toLowerCase()} yet`}
            description={
              filtered
                ? "Try a different search term or remove a filter."
                : archived
                  ? "Records you archive are kept here and can be restored."
                  : `Add your first ${entity.label.toLowerCase()}${entity.importable ? " or upload a spreadsheet" : ""} to start tracking it.`
            }
            action={
              filtered ? (
                <Button variant="default" onClick={clearFilters}>Clear search and filters</Button>
              ) : canWrite && !archived ? (
                <Button leftSection={<IconPlus size={16} />} component={Link} to={`/r/${entity.key}/new`}>Add {entity.label.toLowerCase()}</Button>
              ) : null
            }
          />
        )}

        {data && data.total > 0 && (
          <Group justify="space-between" px="md" py={10} style={{ borderTop: "1px solid var(--app-border)" }} gap="sm">
            <Group gap="sm">
              <Text fz="xs" c="dimmed" className="tabular">
                {(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} of {data.total} {noun(data.total)}
              </Text>
              <Group gap={6}>
                <Text fz="xs" c="dimmed">Rows per page</Text>
                <Select size="xs" w={72} data={PAGE_SIZES} value={pageSize} onChange={(v) => set("pageSize", v === "25" ? null : v)} aria-label="Rows per page" />
              </Group>
            </Group>
            {pages > 1 && <Pagination size="sm" total={pages} value={page} onChange={(p) => set("page", p === 1 ? null : String(p))} />}
          </Group>
        )}
      </Paper>

      {entity.legacy && (
        <Tooltip label="The legacy screen this register replaces" position="bottom-start">
          <Text fz="xs" c="dimmed" mt="sm" w="fit-content">Replaces: {entity.legacy}</Text>
        </Tooltip>
      )}
    </>
  );
}

