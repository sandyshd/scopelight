import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Anchor, Badge, Box, Button, Grid, Group, Paper, RingProgress, SimpleGrid, Skeleton, Stack, Table, Text, ThemeIcon, Timeline, Title, Tooltip, UnstyledButton,
} from "@mantine/core";
import {
  IconAlertTriangle, IconArrowRight, IconCalendarDue, IconCircleCheck, IconClipboardCheck, IconDevices, IconPlus, IconUpload,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { api, fmtDate } from "../api";
import { pct, shortTypeLabel, type AssessmentSummary } from "../assessments";
import AssessmentBar from "../components/AssessmentBar";
import { useAuth } from "../auth";
import { ENTITY_ICON } from "../entityMeta";
import { scoreColor } from "../theme";
import { ACTION_COLOR, actionLabel, daysUntil, ErrorAlert, PageHeader, relativeTime, StatusBadge } from "../components/ui";

interface Area { key: string; label: string; register: string; score: number; status: string; detail: string }
interface Dash {
  overall: number;
  overallStatus: string;
  areas: Area[];
  risks: { open: number; byRating: { HIGH: number; MEDIUM: number; LOW: number }; overdue: number };
  totals: { assets: number; channels: number; policies: number; thirdParties: number };
  assetsByType: { type: string; count: number }[];
  expiries: { what: string; register: string; id: number; date: string; overdue: boolean }[];
  recent: { id: number; action: string; entityType: string | null; entityId: number | null; detail: string | null; userEmail: string | null; createdAt: string }[];
  channels: { id: number; name: string; channelType: string; saqType: string | null; aocExpiry: string | null; aocValid: boolean }[];
  assessments: AssessmentSummary[];
}

/** Progress of the organisation's current assessments. */
function Assessments({ items }: { items: AssessmentSummary[] }) {
  return (
    <Panel title="Assessments" action={<Anchor component={Link} to="/assessments" fz="xs">All assessments</Anchor>}>
      {items.length === 0 ? (
        <Group gap="xs">
          <IconClipboardCheck size={18} color="var(--app-ink-soft)" />
          <Text fz="sm" c="dimmed">No assessments yet. <Anchor component={Link} to="/assessments?start=true" fz="sm">Start one</Anchor> to answer each requirement in your SAQ.</Text>
        </Group>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="lg">
          {items.map((a) => (
            <UnstyledButton key={a.id} component={Link} to={`/assessments/${a.id}`} className="assessment-card">
              <Group justify="space-between" wrap="nowrap" mb={8} gap="xs">
                <Text fz="sm" fw={600} truncate="end">{a.name}</Text>
                <StatusBadge value={a.status} size="sm" />
              </Group>
              <AssessmentBar progress={a.progress} />
              <Group justify="space-between" mt={6}>
                <Text fz="xs" c="dimmed">{shortTypeLabel(a.type)} · {a.progress.answered} of {a.progress.total} answered</Text>
                <Text fz="xs" fw={700} className="tabular">{pct(a.progress)}%</Text>
              </Group>
            </UnstyledButton>
          ))}
        </SimpleGrid>
      )}
    </Panel>
  );
}

function Panel({ title, action, children, flush = false, fill = false }: { title: string; action?: ReactNode; children: ReactNode; flush?: boolean; fill?: boolean }) {
  return (
    <Paper p={0} h={fill ? "100%" : undefined}>
      <Group justify="space-between" px="lg" pt="md" pb="sm" wrap="nowrap">
        <Title order={2} fz={15}>{title}</Title>
        {action}
      </Group>
      <Box px={flush ? 0 : "lg"} pb={flush ? 0 : "lg"}>{children}</Box>
    </Paper>
  );
}

function Kpi({ label, value, sub, icon, color, to }: { label: string; value: ReactNode; sub: ReactNode; icon: ReactNode; color: string; to?: string }) {
  const body = (
    <Paper p="lg" h="100%">
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <Stack gap={6}>
          <Text fz="sm" c="dimmed" fw={500}>{label}</Text>
          <Text fz={30} fw={700} lh={1} className="tabular">{value}</Text>
          <Text fz="xs" c="dimmed">{sub}</Text>
        </Stack>
        <ThemeIcon size={40} radius="md" variant="light" color={color}>{icon}</ThemeIcon>
      </Group>
    </Paper>
  );
  return to ? <UnstyledButton component={Link} to={to} h="100%" display="block">{body}</UnstyledButton> : body;
}

function DueBadge({ date, overdue }: { date: string; overdue: boolean }) {
  const d = daysUntil(date);
  if (overdue) return <Badge color="red" variant="light">{Math.abs(d)} {Math.abs(d) === 1 ? "day" : "days"} overdue</Badge>;
  if (d <= 14) return <Badge color="amber" variant="light">{d === 0 ? "Due today" : `Due in ${d} days`}</Badge>;
  return <Badge color="gray" variant="light">Due in {d} days</Badge>;
}

export default function Dashboard() {
  const { orgName } = useAuth();
  const { data, error, isLoading, dataUpdatedAt } = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<Dash>("/api/dashboard") });

  const header = (
    <PageHeader
      title="Compliance overview"
      description={`${orgName ?? ""} · PCI DSS v4.0.1${dataUpdatedAt ? ` · Updated ${relativeTime(new Date(dataUpdatedAt))}` : ""}`}
      actions={
        <>
          <Button variant="default" leftSection={<IconPlus size={16} />} component={Link} to="/r/risks/new">Log a risk</Button>
          <Button leftSection={<IconUpload size={16} />} component={Link} to="/r/assets/upload">Bulk upload assets</Button>
        </>
      }
    />
  );
  if (error) return <>{header}<ErrorAlert error={error} /></>;
  if (isLoading || !data)
    return (
      <>
        {header}
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} mb="lg">{[0, 1, 2, 3].map((i) => <Skeleton key={i} h={120} radius="md" />)}</SimpleGrid>
        <Skeleton h={480} radius="md" />
      </>
    );

  const compliantAreas = data.areas.filter((a) => a.score >= 90).length;
  const overdue = data.expiries.filter((e) => e.overdue).length;
  const attention = [...data.areas].filter((a) => a.score < 90).sort((a, b) => a.score - b.score).slice(0, 4);
  const r = data.risks.byRating;
  const riskTotal = Math.max(1, data.risks.open);
  const types = [...data.assetsByType].sort((a, b) => b.count - a.count);
  const maxType = Math.max(1, ...types.map((a) => a.count));

  return (
    <>
      {header}

      <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} mb="lg" spacing="lg">
        <Paper p="lg">
          <Group wrap="nowrap" gap="md">
            <RingProgress
              size={84}
              thickness={8}
              roundCaps
              sections={[{ value: data.overall, color: `${scoreColor(data.overall)}.7` }]}
              label={<Text ta="center" fw={700} fz={18} className="tabular">{data.overall}%</Text>}
            />
            <Stack gap={6}>
              <Text fz="sm" c="dimmed" fw={500}>Overall compliance</Text>
              <Box><StatusBadge value={data.overallStatus} /></Box>
              <Text fz="xs" c="dimmed">{compliantAreas} of {data.areas.length} areas compliant</Text>
            </Stack>
          </Group>
        </Paper>
        <Kpi
          label="Open risks" to="/r/risks?f.status=OPEN" color="red"
          icon={<IconAlertTriangle size={20} stroke={1.7} />}
          value={<Text span inherit c={r.HIGH ? "red.7" : undefined}>{data.risks.open}</Text>}
          sub={`${r.HIGH} high · ${data.risks.overdue} past resolve-by date`}
        />
        <Kpi
          label="Assets in scope" to="/r/assets" color="brand"
          icon={<IconDevices size={20} stroke={1.7} />}
          value={data.totals.assets}
          sub={`Across ${data.totals.channels} payment channels`}
        />
        <Kpi
          label="Deadlines past due" color={overdue ? "red" : "green"}
          icon={<IconCalendarDue size={20} stroke={1.7} />}
          value={<Text span inherit c={overdue ? "red.7" : undefined}>{overdue}</Text>}
          sub={`${data.expiries.length - overdue} more due within 60 days`}
        />
      </SimpleGrid>

      <Box mb="lg"><Assessments items={data.assessments ?? []} /></Box>

      <Grid gap="lg" mb="lg">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Panel
            title="Compliance by area"
            flush
            fill
            action={
              <Group gap="md" visibleFrom="sm">
                {[["green", "90% and above"], ["amber", "60–89%"], ["red", "Below 60%"]].map(([c, l]) => (
                  <Group key={c} gap={6}><Box w={8} h={8} bg={`${c}.7`} style={{ borderRadius: 8 }} /><Text fz="xs" c="dimmed">{l}</Text></Group>
                ))}
              </Group>
            }
          >
            <Table.ScrollContainer minWidth={620}>
              <Table className="data-table" verticalSpacing={10}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th w="32%">Area</Table.Th>
                    <Table.Th>Evidence</Table.Th>
                    <Table.Th w={70} ta="right">Score</Table.Th>
                    <Table.Th w={160}>Status</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.areas.map((a) => {
                    const IconC = ENTITY_ICON[a.register] ?? IconCircleCheck;
                    return (
                      <Table.Tr key={a.key} className="area-row">
                        <Table.Td>
                          <Group gap={10} wrap="nowrap">
                            <IconC size={17} stroke={1.6} color="var(--app-ink-soft)" />
                            <Anchor component={Link} to={`/r/${a.register}`} fz="sm" fw={550} c="var(--mantine-color-text)">{a.label}</Anchor>
                          </Group>
                        </Table.Td>
                        <Table.Td>
                          <div className="bar" aria-hidden><div style={{ width: `${a.score}%`, background: `var(--mantine-color-${scoreColor(a.score)}-7)` }} /></div>
                          <Text fz="xs" c="dimmed" mt={5}>{a.detail}</Text>
                        </Table.Td>
                        <Table.Td ta="right"><Text fz="sm" fw={650} className="tabular">{a.score}%</Text></Table.Td>
                        <Table.Td><StatusBadge value={a.status} /></Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Panel>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack gap="lg" h="100%">
            <Panel title="Risk exposure" action={<Anchor component={Link} to="/r/risks" fz="xs">View register</Anchor>}>
              <Group wrap="nowrap" gap="lg" align="center">
                <RingProgress
                  size={132}
                  thickness={14}
                  sections={data.risks.open ? [
                    { value: (r.HIGH / riskTotal) * 100, color: "red.7", tooltip: `High: ${r.HIGH}` },
                    { value: (r.MEDIUM / riskTotal) * 100, color: "amber.6", tooltip: `Medium: ${r.MEDIUM}` },
                    { value: (r.LOW / riskTotal) * 100, color: "brand.6", tooltip: `Low: ${r.LOW}` },
                  ] : [{ value: 100, color: "gray.3" }]}
                  label={<Stack gap={0} align="center"><Text fw={700} fz={24} lh={1} className="tabular">{data.risks.open}</Text><Text fz={11} c="dimmed">open</Text></Stack>}
                />
                <Stack gap={10} style={{ flex: 1 }}>
                  {([["High", r.HIGH, "red.7", "HIGH"], ["Medium", r.MEDIUM, "amber.6", "MEDIUM"], ["Low", r.LOW, "brand.6", "LOW"]] as const).map(([l, n, c, k]) => (
                    <UnstyledButton key={l} component={Link} to={`/r/risks?f.rating=${k}`}>
                      <Group justify="space-between">
                        <Group gap={8}><Box w={10} h={10} bg={c} style={{ borderRadius: 3 }} /><Text fz="sm">{l}</Text></Group>
                        <Text fz="sm" fw={650} className="tabular">{n}</Text>
                      </Group>
                    </UnstyledButton>
                  ))}
                </Stack>
              </Group>
            </Panel>
            <Panel title="Needs attention">
              {attention.length === 0 ? (
                <Group gap="xs"><IconCircleCheck size={18} color="var(--mantine-color-green-7)" /><Text fz="sm">All areas are compliant.</Text></Group>
              ) : (
                <Stack gap={0}>
                  {attention.map((a, i) => (
                    <UnstyledButton key={a.key} component={Link} to={`/r/${a.register}`} py={10} style={{ borderTop: i ? "1px solid var(--app-border)" : undefined }}>
                      <Group justify="space-between" wrap="nowrap">
                        <Box style={{ minWidth: 0 }}>
                          <Text fz="sm" fw={550}>{a.label}</Text>
                          <Text fz="xs" c="dimmed" truncate>{a.detail}</Text>
                        </Box>
                        <Group gap={6} wrap="nowrap">
                          <Text fz="sm" fw={700} c={`${scoreColor(a.score)}.7`} className="tabular">{a.score}%</Text>
                          <IconArrowRight size={14} color="var(--app-ink-soft)" />
                        </Group>
                      </Group>
                    </UnstyledButton>
                  ))}
                </Stack>
              )}
            </Panel>
          </Stack>
        </Grid.Col>
      </Grid>

      <Grid gap="lg" mb="lg">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Panel title="Upcoming deadlines" flush fill action={<Text fz="xs" c="dimmed">Overdue and next 60 days</Text>}>
            {data.expiries.length === 0 ? (
              <Text c="dimmed" fz="sm" px="lg" pb="lg">Nothing due in the next 60 days.</Text>
            ) : (
              <Table.ScrollContainer minWidth={560}>
                <Table className="data-table">
                  <Table.Thead>
                    <Table.Tr><Table.Th>Item</Table.Th><Table.Th>Due date</Table.Th><Table.Th>Status</Table.Th></Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {data.expiries.slice(0, 8).map((x, i) => {
                      const IconC = ENTITY_ICON[x.register];
                      return (
                        <Table.Tr key={i}>
                          <Table.Td>
                            <Group gap={10} wrap="nowrap">
                              <IconC size={16} stroke={1.6} color="var(--app-ink-soft)" />
                              <Anchor component={Link} to={`/r/${x.register}/${x.id}`} fz="sm">{x.what}</Anchor>
                            </Group>
                          </Table.Td>
                          <Table.Td><Text fz="sm" className="tabular">{fmtDate(x.date)}</Text></Table.Td>
                          <Table.Td><DueBadge date={x.date} overdue={x.overdue} /></Table.Td>
                        </Table.Tr>
                      );
                    })}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            )}
          </Panel>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Panel title="Recent activity" fill action={<Anchor component={Link} to="/admin/audit" fz="xs">Audit trail</Anchor>}>
            {data.recent.length === 0 ? (
              <Text c="dimmed" fz="sm">No changes recorded yet.</Text>
            ) : (
              <Timeline bulletSize={14} lineWidth={2} active={-1}>
                {data.recent.slice(0, 6).map((a) => (
                  <Timeline.Item key={a.id} bullet={<Box w={6} h={6} bg={`${ACTION_COLOR[a.action] ?? "gray"}.6`} style={{ borderRadius: 6 }} />}>
                    <Text fz="sm" lh={1.35}>
                      <Text span fw={600} inherit>{actionLabel(a.action)}</Text> {a.entityType?.toLowerCase()}
                      {a.detail && !a.detail.startsWith("fields:") ? <Text span c="dimmed" inherit> · {a.detail}</Text> : null}
                    </Text>
                    <Text fz="xs" c="dimmed" mt={2}>{a.userEmail} · {relativeTime(a.createdAt)}</Text>
                  </Timeline.Item>
                ))}
              </Timeline>
            )}
          </Panel>
        </Grid.Col>
      </Grid>

      <Grid gap="lg">
        <Grid.Col span={{ base: 12, lg: 7 }}>
          <Panel title="Payment channels" flush fill action={<Anchor component={Link} to="/r/payment-channels" fz="xs">Manage scope</Anchor>}>
            <Table.ScrollContainer minWidth={520}>
              <Table className="data-table">
                <Table.Thead>
                  <Table.Tr><Table.Th>Channel</Table.Th><Table.Th>Type</Table.Th><Table.Th>SAQ</Table.Th><Table.Th>AOC</Table.Th></Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.channels.map((c) => (
                    <Table.Tr key={c.id}>
                      <Table.Td><Anchor component={Link} to={`/r/payment-channels/${c.id}`} fz="sm" fw={550}>{c.name}</Anchor></Table.Td>
                      <Table.Td><Text fz="sm" c="dimmed">{c.channelType}</Text></Table.Td>
                      <Table.Td>{c.saqType ? <Badge variant="default" radius="sm">SAQ {c.saqType}</Badge> : <Text c="dimmed">—</Text>}</Table.Td>
                      <Table.Td>
                        <Tooltip label={c.aocExpiry ? `Valid until ${fmtDate(c.aocExpiry)}` : "No AOC recorded"}>
                          <Badge color={c.aocValid ? "green" : "red"} variant="light">{c.aocValid ? "Current" : c.aocExpiry ? "Expired" : "Missing"}</Badge>
                        </Tooltip>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Panel>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 5 }}>
          <Panel title="Assets by type" fill action={<Anchor component={Link} to="/r/assets" fz="xs">Asset register</Anchor>}>
            <Stack gap={10}>
              {types.map((a) => (
                <Box key={a.type}>
                  <Group justify="space-between" mb={4}>
                    <Text fz="sm">{a.type}</Text>
                    <Text fz="sm" fw={600} className="tabular">{a.count}</Text>
                  </Group>
                  <div className="bar"><div style={{ width: `${(a.count / maxType) * 100}%`, background: "var(--mantine-color-brand-6)" }} /></div>
                </Box>
              ))}
            </Stack>
          </Panel>
        </Grid.Col>
      </Grid>
    </>
  );
}
