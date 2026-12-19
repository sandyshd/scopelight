import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "@mantine/hooks";
import { Badge, Box, CloseButton, Group, Pagination, Paper, Select, Skeleton, Table, Text, TextInput, Tooltip } from "@mantine/core";
import { IconSearch, IconShieldLock } from "@tabler/icons-react";
import { api, fmtDateTime, type Paged } from "../api";
import { PAGE_ICON } from "../entityMeta";
import { ACTION_COLOR, actionLabel, EmptyBlock, ErrorAlert, PageHeader, relativeTime } from "../components/ui";

interface Log { id: number; userEmail: string | null; action: string; entityType: string | null; entityId: number | null; detail: string | null; ip: string | null; createdAt: string }
const ACTIONS = ["CREATE", "UPDATE", "ARCHIVE", "RESTORE", "DELETE", "UPLOAD", "DELETE_DOCUMENT", "IMPORT", "EXPORT", "COMMENT", "LOGIN", "LOGIN_FAILED", "PASSWORD_CHANGED"];

export default function AuditLog() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [query] = useDebouncedValue(q.trim(), 300);
  const { data, error, isLoading, isFetching } = useQuery({
    queryKey: ["audit", page, action, query],
    queryFn: () => api.get<Paged<Log>>(`/api/admin/audit-log?page=${page}&action=${action ?? ""}&q=${encodeURIComponent(query)}`),
    placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <PageHeader
        title="Audit trail"
        icon={PAGE_ICON.audit}
        description="Every sign-in and change, with who made it, when, and from where (PCI DSS requirement 10). The app has no way to edit or delete an entry."
        badges={<Badge variant="light" color="gray" leftSection={<IconShieldLock size={12} />}>Append-only</Badge>}
      />
      <ErrorAlert error={error} />
      <Paper p={0} style={{ overflow: "hidden" }}>
        <Group px="md" py={12} gap="sm" style={{ borderBottom: "1px solid var(--app-border)" }}>
          <TextInput
            aria-label="Search audit trail"
            placeholder="Search user, record or detail"
            leftSection={<IconSearch size={15} />}
            value={q}
            onChange={(e) => { setQ(e.currentTarget.value); setPage(1); }}
            rightSection={q ? <CloseButton size="sm" aria-label="Clear search" onClick={() => setQ("")} /> : null}
            w={300}
          />
          <Select
            aria-label="Filter by action"
            placeholder="All actions"
            data={ACTIONS.map((a) => ({ value: a, label: actionLabel(a) }))}
            value={action}
            onChange={(v) => { setAction(v); setPage(1); }}
            clearable
            allowDeselect
            w={200}
          />
        </Group>
        <Table.ScrollContainer minWidth={900}>
          <Table className="data-table" verticalSpacing={9} style={{ opacity: isFetching && !isLoading ? 0.65 : 1 }}>
            <Table.Thead>
              <Table.Tr><Table.Th w={170}>When</Table.Th><Table.Th>User</Table.Th><Table.Th w={150}>Action</Table.Th><Table.Th>Record</Table.Th><Table.Th>Detail</Table.Th><Table.Th w={130}>IP address</Table.Th></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && Array.from({ length: 8 }).map((_, i) => <Table.Tr key={i}><Table.Td colSpan={6}><Skeleton h={16} /></Table.Td></Table.Tr>)}
              {data?.items.map((l) => (
                <Table.Tr key={l.id}>
                  <Table.Td>
                    <Tooltip label={relativeTime(l.createdAt)}><Text fz="sm" className="tabular" w="fit-content" style={{ whiteSpace: "nowrap" }}>{fmtDateTime(l.createdAt)}</Text></Tooltip>
                  </Table.Td>
                  <Table.Td><Text fz="sm" className="mono" style={{ wordBreak: "break-all" }}>{l.userEmail ?? "—"}</Text></Table.Td>
                  <Table.Td><Badge color={ACTION_COLOR[l.action] ?? "gray"} variant="light">{actionLabel(l.action)}</Badge></Table.Td>
                  <Table.Td>
                    {l.entityType ? (
                      <Text fz="sm">{l.entityType}{l.entityId ? <Text span c="dimmed" className="mono" fz="xs"> #{l.entityId}</Text> : null}</Text>
                    ) : <Text c="dimmed">—</Text>}
                  </Table.Td>
                  <Table.Td><Text fz="sm" c="dimmed" lineClamp={2} style={{ wordBreak: "break-word" }}>{l.detail ?? ""}</Text></Table.Td>
                  <Table.Td><Text fz="xs" className="mono" c="dimmed">{l.ip ?? ""}</Text></Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {data?.items.length === 0 && <EmptyBlock icon={IconSearch} title="No matching entries" description="Try another search term or action." />}
        {data && data.total > 0 && (
          <Group justify="space-between" px="md" py={10} style={{ borderTop: "1px solid var(--app-border)" }}>
            <Text fz="xs" c="dimmed" className="tabular">
              {(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} of {data.total} entries
            </Text>
            {pages > 1 && <Pagination size="sm" total={pages} value={page} onChange={setPage} />}
          </Group>
        )}
      </Paper>
      <Box mt="sm"><Text fz="xs" c="dimmed">Times are shown in your browser's time zone.</Text></Box>
    </>
  );
}
