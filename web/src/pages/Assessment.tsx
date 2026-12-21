import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActionIcon, Alert, Anchor, Badge, Box, Button, CloseButton, Drawer, Group, Menu, Modal, Paper, Radio, SegmentedControl, Select, SimpleGrid, Skeleton,
  Stack, Table, Text, Textarea, TextInput, Title, Tooltip, UnstyledButton,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import {
  IconArchive, IconArrowBackUp, IconCalendar, IconChecks, IconChevronDown, IconClipboardCheck, IconDownload, IconLock, IconLockOpen, IconPaperclip,
  IconPencil, IconPlus, IconSearch, IconTrash,
} from "@tabler/icons-react";
import { ENTITIES, EXPLANATION_FOR, PRINCIPAL_LABELS, type ResponseStatus } from "../../../shared/entities";
import { api, fmtDate, type Ref } from "../api";
import { useAuth } from "../auth";
import {
  explanationLabel, pct, RESPONSE_COLOR, RESPONSE_HELP, shortTypeLabel, typeLabel, type AssessmentDetail, type Evidence, type ResponseRow,
} from "../assessments";
import AssessmentBar from "../components/AssessmentBar";
import { confirmAction, EmptyBlock, ErrorAlert, notify, PageHeader, StatusBadge, useOptions } from "../components/ui";
import { ENTITY_ICON } from "../entityMeta";
import { period } from "./Assessments";

const NOT_ANSWERED = "Not answered";
const progressOf = (rows: ResponseRow[]) => {
  const byStatus = {} as Record<ResponseStatus, number>;
  for (const r of rows) if (r.status) byStatus[r.status] = (byStatus[r.status] ?? 0) + 1;
  return { total: rows.length, answered: rows.filter((r) => r.status).length, byStatus };
};

// ---------------- Evidence ----------------
interface OrgDocument { id: number; fileName: string; category: string | null; record: { kind: string; title: string } }

function EvidencePicker({ onAdd }: { onAdd: (entityType: string, entityId: number) => Promise<void> }) {
  const [kind, setKind] = useState<"record" | "document">("record");
  const [register, setRegister] = useState<string>("policies");
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const records = useOptions(register, kind === "record");
  const docs = useQuery({ queryKey: ["all-documents"], queryFn: () => api.get<OrgDocument[]>("/api/documents"), enabled: kind === "document" });
  const add = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      await onAdd(kind === "document" ? "documents" : register, Number(picked));
      setPicked(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Paper withBorder p="sm" radius="md">
      <Stack gap="xs">
        <SegmentedControl size="xs" data={[{ value: "record", label: "Record" }, { value: "document", label: "Document" }]} value={kind} onChange={(v) => { setKind(v as typeof kind); setPicked(null); }} />
        {kind === "record" ? (
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
            <Select aria-label="Register" data={ENTITIES.map((e) => ({ value: e.key, label: e.plural }))} value={register} onChange={(v) => { setRegister(v ?? "policies"); setPicked(null); }} allowDeselect={false} searchable />
            <Select
              aria-label="Choose a record"
              placeholder={records.isLoading ? "Loading…" : "Search and choose"}
              data={(records.data ?? []).map((o: Ref) => ({ value: String(o.id), label: o.title ?? `#${o.id}` }))}
              value={picked}
              onChange={setPicked}
              searchable
              nothingFoundMessage="No matching records"
            />
          </SimpleGrid>
        ) : (
          <Select
            aria-label="Choose a document"
            placeholder={docs.isLoading ? "Loading…" : "Search documents attached to your records"}
            data={(docs.data ?? []).map((d) => ({ value: String(d.id), label: `${d.fileName} · ${d.record.kind}: ${d.record.title}` }))}
            value={picked}
            onChange={setPicked}
            searchable
            nothingFoundMessage="No documents. Attach files to records first."
          />
        )}
        <Group justify="flex-end">
          <Button size="xs" leftSection={<IconPlus size={14} />} onClick={add} disabled={!picked} loading={busy}>Add evidence</Button>
        </Group>
      </Stack>
    </Paper>
  );
}

function evidenceLink(e: Evidence) {
  if (e.missing) return null;
  return e.entityType === "documents" ? null : `/r/${e.entityType}/${e.entityId}`;
}

function EvidenceList({ items, locked, onRemove }: { items: Evidence[]; locked: boolean; onRemove: (e: Evidence) => void }) {
  if (!items.length) return <Text fz="sm" c="dimmed">No evidence linked yet.</Text>;
  return (
    <Stack gap={0}>
      {items.map((e, i) => {
        const Icon = e.entityType === "documents" ? IconPaperclip : ENTITY_ICON[e.entityType] ?? IconPaperclip;
        const to = evidenceLink(e);
        const download = () => api.download(`/api/documents/file/${e.entityId}/download`, e.title).catch(notify.error);
        return (
          <Group key={e.id} justify="space-between" wrap="nowrap" py={7} style={{ borderTop: i ? "1px solid var(--app-border)" : undefined }}>
            <Group gap={10} wrap="nowrap" style={{ minWidth: 0 }}>
              <Icon size={16} stroke={1.6} color="var(--app-ink-soft)" />
              <Box style={{ minWidth: 0 }}>
                {to ? (
                  <Anchor component={Link} to={to} fz="sm" truncate="end">{e.title}</Anchor>
                ) : e.entityType === "documents" && !e.missing ? (
                  <Anchor component="button" type="button" fz="sm" onClick={download} truncate="end">{e.title}</Anchor>
                ) : (
                  <Text fz="sm" c="dimmed" truncate="end">{e.title}</Text>
                )}
                <Text fz="xs" c="dimmed">{e.kind}</Text>
              </Box>
            </Group>
            {!locked && (
              <Tooltip label="Remove from this requirement">
                <ActionIcon color="red" aria-label={`Remove ${e.title}`} onClick={() => onRemove(e)}><IconTrash size={15} /></ActionIcon>
              </Tooltip>
            )}
          </Group>
        );
      })}
    </Stack>
  );
}

// ---------------- Response editor ----------------
interface Draft { status: ResponseStatus | null; justification: string; owner: string; dueDate: string | null; lastTested: string | null }
const draftOf = (r: ResponseRow): Draft => ({ status: r.status, justification: r.justification ?? "", owner: r.owner ?? "", dueDate: r.dueDate, lastTested: r.lastTested });

function ResponseEditor({
  assessment, response, locked, lockReason, onSaved, onNext,
}: { assessment: AssessmentDetail; response: ResponseRow; locked: boolean; lockReason: string | null; onSaved: () => void; onNext: (() => void) | null }) {
  // Keyed by response, so each requirement starts from its own saved answer; after a save
  // the refreshed response replaces the draft.
  const [draft, setDraft] = useState<Draft>(() => draftOf(response));
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(draftOf(response)), [response]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const needs = draft.status ? EXPLANATION_FOR[draft.status] : undefined;
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftOf(response));
  const base = `/api/assessments/${assessment.id}/responses/${response.id}`;

  const save = async (next: boolean) => {
    if (needs && !draft.justification.trim()) {
      setError(new Error(`${draft.status} needs an explanation (${needs}).`));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (dirty) await api.put(base, { ...draft, justification: draft.justification || null, owner: draft.owner || null });
      onSaved();
      if (next && onNext) onNext();
      else if (dirty) notify.ok(`${response.number} saved.`);
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };
  const addEvidence = async (entityType: string, entityId: number) => {
    try {
      await api.post(`${base}/evidence`, { entityType, entityId });
      onSaved();
    } catch (e) {
      notify.error(e);
    }
  };
  const removeEvidence = (e: Evidence) =>
    confirmAction({
      title: "Remove this evidence?",
      message: `"${e.title}" will no longer be linked to ${response.number}. The record or document itself is not changed.`,
      confirm: "Remove",
      danger: true,
      onConfirm: async () => {
        try {
          await api.del(`${base}/evidence/${e.id}`);
          onSaved();
        } catch (err) {
          notify.error(err);
        }
      },
    });

  return (
    <Stack gap="lg">
      <Box>
        <Text fz="sm">{response.summary}</Text>
        <Group gap="xs" mt="xs">
          <Badge variant="default" radius="sm">Applies to {response.appliesTo === "both" ? "everyone" : `${response.appliesTo}s`}</Badge>
          {response.frequency && <Badge variant="default" radius="sm">{response.frequency}</Badge>}
          {response.effectiveDate && <Badge variant="default" radius="sm">Required from {fmtDate(response.effectiveDate)}</Badge>}
        </Group>
      </Box>
      {lockReason && <Alert color="gray" variant="light" icon={<IconLock size={18} />}>{lockReason}</Alert>}
      <ErrorAlert error={error} />
      <Radio.Group label="Response" value={draft.status ?? ""} onChange={(v) => set("status", (v || null) as ResponseStatus | null)}>
        <Stack gap={6} mt={6}>
          {assessment.statuses.map((s) => (
            <Radio.Card key={s} value={s} disabled={locked} radius="md" p="sm" className="response-card" data-color={RESPONSE_COLOR[s]}>
              <Group wrap="nowrap" align="flex-start" gap="sm">
                <Radio.Indicator disabled={locked} color={RESPONSE_COLOR[s]} />
                <Box>
                  <Text fz="sm" fw={600}>{s}</Text>
                  <Text fz="xs" c="dimmed">{RESPONSE_HELP[s]}</Text>
                </Box>
              </Group>
            </Radio.Card>
          ))}
        </Stack>
      </Radio.Group>
      <Textarea
        label={explanationLabel(draft.status)}
        description={needs ? `Required: this goes in ${needs.split(":")[0]} of the SAQ.` : "Optional: anything your assessor should know."}
        withAsterisk={!!needs}
        autosize
        minRows={3}
        maxLength={4000}
        value={draft.justification}
        onChange={(e) => set("justification", e.currentTarget.value)}
        disabled={locked}
      />
      <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
        <TextInput label="Owner" value={draft.owner} onChange={(e) => set("owner", e.currentTarget.value)} disabled={locked} />
        <DateInput label="Due date" value={draft.dueDate} onChange={(v) => set("dueDate", v)} clearable disabled={locked} leftSection={<IconCalendar size={16} stroke={1.6} />} popoverProps={{ withinPortal: true }} />
        <DateInput label="Last tested" value={draft.lastTested} onChange={(v) => set("lastTested", v)} clearable disabled={locked} leftSection={<IconCalendar size={16} stroke={1.6} />} popoverProps={{ withinPortal: true }} />
      </SimpleGrid>
      {!locked && (
        <Group justify="flex-end" gap="xs">
          {onNext ? (
            <>
              <Button variant="default" onClick={() => save(false)} loading={saving} disabled={!dirty}>Save</Button>
              <Button onClick={() => save(true)} loading={saving}>Save and next</Button>
            </>
          ) : (
            <Button onClick={() => save(false)} loading={saving} disabled={!dirty}>Save</Button>
          )}
        </Group>
      )}
      <Box>
        <Title order={3} fz={14} mb={6}>Evidence</Title>
        <Text fz="xs" c="dimmed" mb="sm">Records or documents that show this requirement is met.</Text>
        <EvidenceList items={response.evidence} locked={locked} onRemove={removeEvidence} />
        {!locked && <Box mt="sm"><EvidencePicker onAdd={addEvidence} /></Box>}
      </Box>
      {response.updatedBy && <Text fz="xs" c="dimmed">Last changed by {response.updatedBy} on {fmtDate(response.updatedAt)}</Text>}
    </Stack>
  );
}

// ---------------- Details ----------------
function EditDetails({ assessment, opened, onClose, onSaved }: { assessment: AssessmentDetail; opened: boolean; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(assessment.name);
  const [periodStart, setPeriodStart] = useState(assessment.periodStart);
  const [periodEnd, setPeriodEnd] = useState(assessment.periodEnd);
  const [assessor, setAssessor] = useState(assessment.assessor ?? "");
  const [error, setError] = useState<unknown>(null);
  const save = async () => {
    try {
      await api.put(`/api/assessments/${assessment.id}`, { name, periodStart, periodEnd, assessor });
      onSaved();
      onClose();
      notify.ok("Details saved.");
    } catch (e) {
      setError(e);
    }
  };
  return (
    <Modal opened={opened} onClose={onClose} title={<Text fw={650}>Assessment details</Text>}>
      <Stack gap="md">
        <ErrorAlert error={error} />
        <TextInput label="Name" withAsterisk value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <SimpleGrid cols={2}>
          <DateInput label="Period starts" value={periodStart} onChange={setPeriodStart} clearable />
          <DateInput label="Period ends" value={periodEnd} onChange={setPeriodEnd} clearable />
        </SimpleGrid>
        <TextInput label="Assessor" value={assessor} onChange={(e) => setAssessor(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={!name.trim()}>Save</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

// ---------------- Page ----------------
export default function AssessmentPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { canWrite, canAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(false);
  const statusFilter = params.get("status");
  const openId = Number(params.get("r")) || null;

  const { data: a, error, isLoading } = useQuery({ queryKey: ["assessment", id], queryFn: () => api.get<AssessmentDetail>(`/api/assessments/${id}`) });

  const shown = useMemo(() => {
    if (!a) return [];
    const s = q.trim().toLowerCase();
    return a.responses.filter(
      (r) =>
        (!statusFilter || (statusFilter === NOT_ANSWERED ? !r.status : r.status === statusFilter)) &&
        (!s || r.number.startsWith(s) || r.summary.toLowerCase().includes(s) || (r.owner ?? "").toLowerCase().includes(s)),
    );
  }, [a, q, statusFilter]);
  const groups = useMemo(() => {
    const m = new Map<string, ResponseRow[]>();
    for (const r of shown) m.set(r.principal, [...(m.get(r.principal) ?? []), r]);
    return [...m.entries()];
  }, [shown]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["assessment", id] });
    qc.invalidateQueries({ queryKey: ["assessments"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };

  const header = (title: string, extra = {}) => <PageHeader title={title} icon={IconClipboardCheck} crumbs={[{ label: "Assessments", to: "/assessments" }, { label: title }]} {...extra} />;
  if (error) return <>{header("Assessment")}<ErrorAlert error={error} /></>;
  if (isLoading || !a)
    return (
      <Stack gap="lg">
        <Skeleton h={70} radius="md" />
        <Skeleton h={120} radius="md" />
        <Skeleton h={360} radius="md" />
      </Stack>
    );

  const completed = a.status === "Completed";
  const lockReason = a.archived
    ? "This assessment is archived. Restore it to change answers."
    : completed
      ? "This assessment is completed. An admin can reopen it to change answers."
      : !canWrite
        ? "Your role can view this assessment but not change it."
        : null;
  const locked = !!lockReason;
  const open = openId ? a.responses.find((r) => r.id === openId) ?? null : null;
  const openIndex = open ? shown.findIndex((r) => r.id === open.id) : -1;
  const next = openIndex >= 0 && openIndex < shown.length - 1 ? shown[openIndex + 1] : null;
  const left = a.progress.total - a.progress.answered;

  const exportXlsx = () => api.download(`/api/assessments/${a.id}/export`, `${a.name}.xlsx`).catch(notify.error);
  const act = (action: string, message: string) => async () => {
    try {
      await api.post(`/api/assessments/${a.id}/${action}`);
      notify.ok(message);
      refresh();
    } catch (e) {
      notify.error(e);
    }
  };
  const complete = () =>
    confirmAction({
      title: `Mark ${a.name} as completed?`,
      message: "Every requirement has an answer. Once completed, answers can't change until an admin reopens the assessment.",
      confirm: "Mark as completed",
      onConfirm: act("complete", "Assessment completed."),
    });
  const archive = () =>
    confirmAction({
      title: `Archive ${a.name}?`,
      message: "Archived assessments are hidden from the list and the dashboard, and can't be changed. You can restore them at any time.",
      confirm: "Archive",
      onConfirm: async () => {
        await act("archive", "Assessment archived.")();
        nav("/assessments");
      },
    });

  return (
    <>
      <PageHeader
        title={a.name}
        icon={IconClipboardCheck}
        crumbs={[{ label: "Assessments", to: "/assessments" }, { label: a.name }]}
        badges={
          <>
            <Badge variant="default" radius="sm">{shortTypeLabel(a.type)}</Badge>
            <StatusBadge value={a.status} />
            {a.archived && <Badge color="gray" variant="filled" leftSection={<IconArchive size={12} />}>Archived</Badge>}
          </>
        }
        description={[
          `${typeLabel(a.type)} · ${a.standard.name} v${a.standard.version}`,
          a.channels.map((c) => c.name).join(", "),
          period(a),
          a.assessor ? `Assessor: ${a.assessor}` : "",
          completed && a.completedAt ? `Completed ${fmtDate(a.completedAt)}${a.completedBy ? ` by ${a.completedBy}` : ""}` : "",
        ].filter(Boolean).join(" · ")}
        actions={
          <>
            <Button variant="default" leftSection={<IconDownload size={16} />} onClick={exportXlsx}>Export to Excel</Button>
            {canAdmin && !a.archived && (
              <>
                <Menu position="bottom-end">
                  <Menu.Target>
                    <Button variant="default" rightSection={<IconChevronDown size={14} />}>More</Button>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item leftSection={<IconPencil size={15} />} onClick={() => setEditing(true)}>Edit details</Menu.Item>
                    {completed && <Menu.Item leftSection={<IconLockOpen size={15} />} onClick={act("reopen", "Assessment reopened.")}>Reopen</Menu.Item>}
                    <Menu.Item leftSection={<IconArchive size={15} />} onClick={archive}>Archive</Menu.Item>
                  </Menu.Dropdown>
                </Menu>
                {!completed && (
                  <Tooltip label={`${left} ${left === 1 ? "requirement" : "requirements"} still to answer`} disabled={!left}>
                    <Button leftSection={<IconChecks size={16} />} onClick={complete} disabled={!!left}>Mark as completed</Button>
                  </Tooltip>
                )}
              </>
            )}
            {canAdmin && a.archived && <Button leftSection={<IconArrowBackUp size={16} />} onClick={act("restore", "Assessment restored.")}>Restore</Button>}
          </>
        }
      />

      <Paper p="lg" mb="lg">
        <Group justify="space-between" align="flex-end" mb="sm" wrap="wrap">
          <Box>
            <Text fz="sm" c="dimmed" fw={500}>Progress</Text>
            <Text fz={26} fw={700} lh={1.1} className="tabular">{pct(a.progress)}%</Text>
            <Text fz="xs" c="dimmed">{a.progress.answered} of {a.progress.total} requirements answered</Text>
          </Box>
          <Group gap="xs" wrap="wrap">
            {[...a.statuses, NOT_ANSWERED].map((s) => {
              const n = s === NOT_ANSWERED ? left : a.progress.byStatus[s as ResponseStatus];
              const active = statusFilter === s;
              return (
                <UnstyledButton key={s} onClick={() => setParam("status", active ? null : s)} aria-pressed={active} className="legend-chip" data-active={active || undefined}>
                  <Group gap={6} wrap="nowrap">
                    <Box w={9} h={9} bg={s === NOT_ANSWERED ? "gray.3" : `${RESPONSE_COLOR[s as ResponseStatus]}.${RESPONSE_COLOR[s as ResponseStatus] === "gray" ? 5 : 7}`} style={{ borderRadius: 3 }} />
                    <Text fz="xs">{s}</Text>
                    <Text fz="xs" fw={700} className="tabular">{n}</Text>
                  </Group>
                </UnstyledButton>
              );
            })}
          </Group>
        </Group>
        <AssessmentBar progress={a.progress} size={10} />
      </Paper>

      <Group mb="md" gap="sm" wrap="wrap">
        <TextInput
          aria-label="Search requirements"
          placeholder="Search by number, words or owner"
          leftSection={<IconSearch size={15} />}
          value={q}
          onChange={(e) => setQ(e.currentTarget.value)}
          rightSection={q ? <CloseButton size="sm" aria-label="Clear search" onClick={() => setQ("")} /> : null}
          w={300}
        />
        <Select
          aria-label="Filter by response"
          placeholder="All responses"
          data={[NOT_ANSWERED, ...a.statuses]}
          value={statusFilter}
          onChange={(v) => setParam("status", v)}
          clearable
          w={200}
        />
        <Text fz="sm" c="dimmed">{shown.length} of {a.responses.length} requirements</Text>
      </Group>

      {groups.length === 0 ? (
        <Paper><EmptyBlock icon={IconSearch} title="No requirements match" description="Clear the search or the response filter to see them all." /></Paper>
      ) : (
        <Stack gap="lg">
          {groups.map(([principal, rows]) => {
            const all = a.responses.filter((r) => r.principal === principal);
            const gp = progressOf(all);
            return (
              <Paper key={principal} p={0} style={{ overflow: "hidden" }}>
                <Group justify="space-between" px="lg" py="sm" wrap="wrap" style={{ borderBottom: "1px solid var(--app-border)" }}>
                  <Title order={2} fz={15}>
                    {principal.startsWith("A") ? `Appendix ${principal}` : `Requirement ${principal}`}
                    <Text span c="dimmed" fw={500} inherit> · {PRINCIPAL_LABELS[principal]}</Text>
                  </Title>
                  <Group gap="sm" wrap="nowrap" w={240}>
                    <Box style={{ flex: 1 }}><AssessmentBar progress={gp} size={6} /></Box>
                    <Text fz="xs" c="dimmed" className="tabular" style={{ whiteSpace: "nowrap" }}>{gp.answered}/{gp.total}</Text>
                  </Group>
                </Group>
                <Table.ScrollContainer minWidth={720}>
                  <Table className="data-table" highlightOnHover verticalSpacing={9}>
                    <Table.Tbody>
                      {rows.map((r) => (
                        <Table.Tr key={r.id} onClick={() => setParam("r", String(r.id))} style={{ cursor: "pointer" }} aria-selected={r.id === openId}>
                          <Table.Td w={100}><Text fz="sm" fw={600} className="tabular">{r.number}</Text></Table.Td>
                          <Table.Td>
                            <Anchor component="button" type="button" fz="sm" c="var(--mantine-color-text)" style={{ textAlign: "left" }} onClick={(e) => { e.stopPropagation(); setParam("r", String(r.id)); }}>
                              {r.summary}
                            </Anchor>
                            {r.justification && <Text fz="xs" c="dimmed" lineClamp={1} mt={2}>{r.justification}</Text>}
                          </Table.Td>
                          <Table.Td w={140}><Text fz="sm" c={r.owner ? undefined : "dimmed"} truncate="end">{r.owner ?? "—"}</Text></Table.Td>
                          <Table.Td w={70}>
                            {r.evidence.length > 0 && (
                              <Tooltip label={r.evidence.map((e) => e.title).join(", ")}>
                                <Group gap={4} wrap="nowrap"><IconPaperclip size={14} color="var(--app-ink-soft)" /><Text fz="xs" className="tabular">{r.evidence.length}</Text></Group>
                              </Tooltip>
                            )}
                          </Table.Td>
                          <Table.Td w={170}><StatusBadge value={r.status ?? NOT_ANSWERED} size="sm" /></Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Table.ScrollContainer>
              </Paper>
            );
          })}
        </Stack>
      )}

      <Drawer
        opened={!!open}
        onClose={() => setParam("r", null)}
        position="right"
        size="lg"
        title={open ? <Text fw={650}>Requirement {open.number}</Text> : null}
      >
        {open && (
          <ResponseEditor
            key={open.id}
            assessment={a}
            response={open}
            locked={locked}
            lockReason={lockReason}
            onSaved={refresh}
            onNext={next ? () => setParam("r", String(next.id)) : null}
          />
        )}
      </Drawer>
      {canAdmin && editing && <EditDetails assessment={a} opened={editing} onClose={() => setEditing(false)} onSaved={refresh} />}
    </>
  );
}
