import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert, Anchor, Badge, Button, Group, Modal, MultiSelect, Paper, SegmentedControl, Select, SimpleGrid, Skeleton, Stack, Table, Text, TextInput,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconCalendar, IconClipboardCheck, IconInfoCircle, IconPlus } from "@tabler/icons-react";
import { ASSESSMENT_TYPES } from "../../../shared/entities";
import { api, fmtDate, type Paged, type Row } from "../api";
import { useAuth } from "../auth";
import { pct, shortTypeLabel, typeLabel, type AssessmentSummary } from "../assessments";
import AssessmentBar from "../components/AssessmentBar";
import { EmptyBlock, ErrorAlert, notify, PageHeader, StatusBadge } from "../components/ui";

export const period = (a: { periodStart: string | null; periodEnd: string | null }) =>
  a.periodStart || a.periodEnd ? `${fmtDate(a.periodStart) || "?"} – ${fmtDate(a.periodEnd) || "?"}` : "";

function StartAssessment({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: channelPage } = useQuery({
    queryKey: ["list", "payment-channels", "all"],
    queryFn: () => api.get<Paged<Row>>("/api/entities/payment-channels?pageSize=200"),
    enabled: opened,
  });
  const channels = channelPage?.items ?? [];
  // Offer the SAQ types the organisation's channels use first, with how many channels use each
  const used = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of channels) if (c.saqType) n.set(c.saqType, (n.get(c.saqType) ?? 0) + 1);
    return n;
  }, [channels]);
  const typeOptions = [
    { group: "Used by your payment channels", items: ASSESSMENT_TYPES.filter((t) => used.has(t)).map((t) => ({ value: t, label: `${typeLabel(t)} · ${used.get(t)} ${used.get(t) === 1 ? "channel" : "channels"}` })) },
    { group: "Other", items: ASSESSMENT_TYPES.filter((t) => !used.has(t)).map((t) => ({ value: t, label: typeLabel(t) })) },
  ].filter((g) => g.items.length);

  const [type, setType] = useState<string | null>(null);
  const [channelIds, setChannelIds] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [nameEdited, setNameEdited] = useState(false);
  const [periodStart, setPeriodStart] = useState<string | null>(null);
  const [periodEnd, setPeriodEnd] = useState<string | null>(null);
  const [assessor, setAssessor] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  // Start with the SAQ type most channels use
  useEffect(() => {
    if (opened && !type && used.size) setType([...used.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  }, [opened, type, used]);
  const eligible = channels.filter((c) => type === "ROC" || c.saqType === type);
  useEffect(() => {
    if (!type) return;
    setChannelIds(type === "ROC" ? [] : channels.filter((c) => c.saqType === type).map((c) => String(c.id)));
    if (!nameEdited) setName(`${shortTypeLabel(type)} ${new Date().getFullYear()}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, channelPage]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { id } = await api.post<{ id: number }>("/api/assessments", {
        name, type, channelIds: channelIds.map(Number), periodStart: periodStart || null, periodEnd: periodEnd || null, assessor: assessor || null,
      });
      qc.invalidateQueries({ queryKey: ["assessments"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      notify.ok("Assessment started.");
      nav(`/assessments/${id}`);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={650}>Start an assessment</Text>} size="lg">
      <form onSubmit={submit} noValidate>
        <Stack gap="md">
          <Text fz="sm" c="dimmed">Choose the SAQ and the payment channels it covers. The assessment gets one requirement to answer for each requirement in that SAQ.</Text>
          <ErrorAlert error={error} />
          <Select label="SAQ type" withAsterisk data={typeOptions} value={type} onChange={setType} placeholder="Choose" allowDeselect={false} />
          {type && type !== "ROC" && eligible.length === 0 ? (
            <Alert color="amber" variant="light" icon={<IconInfoCircle size={18} />}>
              None of your payment channels validates with {typeLabel(type)}. <Anchor component={Link} to="/r/payment-channels" fz="sm">Set a channel's SAQ type</Anchor> first.
            </Alert>
          ) : (
            <MultiSelect
              label="Payment channels"
              description={type === "ROC" ? "The channels the report covers" : `Channels that validate with ${type ? typeLabel(type) : "this SAQ"}`}
              withAsterisk
              data={eligible.map((c) => ({ value: String(c.id), label: c.name }))}
              value={channelIds}
              onChange={setChannelIds}
              placeholder={channelIds.length ? undefined : "Choose one or more"}
              searchable
            />
          )}
          <TextInput label="Name" withAsterisk value={name} onChange={(e) => { setName(e.currentTarget.value); setNameEdited(true); }} />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <DateInput label="Period starts" value={periodStart} onChange={setPeriodStart} clearable leftSection={<IconCalendar size={16} stroke={1.6} />} />
            <DateInput label="Period ends" value={periodEnd} onChange={setPeriodEnd} clearable leftSection={<IconCalendar size={16} stroke={1.6} />} />
          </SimpleGrid>
          <TextInput label="Assessor" description="Who carries out the assessment, such as your PCI lead or a QSA" value={assessor} onChange={(e) => setAssessor(e.currentTarget.value)} />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={saving} disabled={!type || !channelIds.length || !name.trim()}>Start assessment</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

export default function Assessments() {
  const { canAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const archived = params.get("archived") === "true";
  const [starting, setStarting] = useState(params.get("start") === "true");
  const { data, error, isLoading } = useQuery({
    queryKey: ["assessments", archived],
    queryFn: () => api.get<AssessmentSummary[]>(`/api/assessments${archived ? "?archived=true" : ""}`),
  });
  const start = canAdmin ? <Button leftSection={<IconPlus size={16} />} onClick={() => setStarting(true)}>Start assessment</Button> : null;

  return (
    <>
      <PageHeader
        title="Assessments"
        icon={IconClipboardCheck}
        description="Self-assessment questionnaires (SAQs) and reports on compliance, with an answer and evidence for every PCI DSS requirement they cover."
        actions={start}
      />
      <Group justify="space-between" mb="md">
        <SegmentedControl
          size="xs"
          data={[{ value: "active", label: "Active" }, { value: "archived", label: "Archived" }]}
          value={archived ? "archived" : "active"}
          onChange={(v) => setParams(v === "archived" ? { archived: "true" } : {}, { replace: true })}
        />
      </Group>
      <ErrorAlert error={error} />
      <Paper p={0} style={{ overflow: "hidden" }}>
        {isLoading || !data ? (
          <Skeleton h={160} />
        ) : data.length === 0 ? (
          <EmptyBlock
            icon={IconClipboardCheck}
            title={archived ? "No archived assessments" : "No assessments yet"}
            description={archived ? undefined : "Start one for the payment channels that share an SAQ type, then answer each requirement and attach evidence."}
            action={archived ? undefined : start}
          />
        ) : (
          <Table.ScrollContainer minWidth={820}>
            <Table className="data-table" verticalSpacing={12}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Assessment</Table.Th>
                  <Table.Th>Payment channels</Table.Th>
                  <Table.Th>Period</Table.Th>
                  <Table.Th w={260}>Progress</Table.Th>
                  <Table.Th>Status</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.map((a) => (
                  <Table.Tr key={a.id}>
                    <Table.Td>
                      <Group gap="sm" wrap="nowrap">
                        <Anchor component={Link} to={`/assessments/${a.id}`} fz="sm" fw={600}>{a.name}</Anchor>
                        <Badge variant="default" radius="sm">{shortTypeLabel(a.type)}</Badge>
                      </Group>
                    </Table.Td>
                    <Table.Td><Text fz="sm">{a.channels.map((c) => c.name).join(", ") || "—"}</Text></Table.Td>
                    <Table.Td><Text fz="sm" style={{ whiteSpace: "nowrap" }}>{period(a) || "—"}</Text></Table.Td>
                    <Table.Td>
                      <AssessmentBar progress={a.progress} />
                      <Text fz="xs" c="dimmed" mt={5}>{a.progress.answered} of {a.progress.total} answered · {pct(a.progress)}%</Text>
                    </Table.Td>
                    <Table.Td><StatusBadge value={a.status} /></Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Paper>
      {canAdmin && <StartAssessment opened={starting} onClose={() => setStarting(false)} />}
    </>
  );
}
