import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActionIcon, Anchor, Avatar, Badge, Box, Button, Grid, Group, Menu, Paper, Select, Skeleton, Stack, Table, Tabs, Text, Textarea, ThemeIcon, Timeline, Title, Tooltip, UnstyledButton,
} from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import {
  IconArchive, IconArrowBackUp, IconChevronDown, IconDownload, IconFile, IconFileSpreadsheet, IconFileText, IconFileTypePdf, IconHistory, IconLink,
  IconMessageCircle, IconPaperclip, IconPencil, IconPhoto, IconTrash, IconUpload, IconX,
} from "@tabler/icons-react";
import { api, fmtDateTime, type Paged, type Ref, type Row } from "../api";
import { useAuth } from "../auth";
import { ENTITY_ICON } from "../entityMeta";
import {
  ACTION_COLOR, actionLabel, confirmAction, EmptyBlock, ErrorAlert, FieldValue, hasTone, initials, notify, PageHeader, prettyOption, relativeTime, sectionsOf, StatusBadge, useEntity,
} from "../components/ui";
import { ENTITIES, type EntityDef, type FieldDef } from "../../../shared/entities";

interface Doc { id: number; fileName: string; size: number; category: string | null; uploadedBy: string | null; createdAt: string }
interface Comment { id: number; author: string; body: string; createdAt: string }
interface Activity { id: number; action: string; detail: string | null; userEmail: string | null; createdAt: string }

const CATEGORIES = ["Evidence", "SAQ", "AOC", "Report", "Picture", "Diagram", "Policy document", "Other"];
const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.png,.jpg,.jpeg,.gif,.txt,.vsd,.vsdx";

function fileIcon(name: string) {
  if (/\.pdf$/i.test(name)) return { I: IconFileTypePdf, c: "red" };
  if (/\.(xlsx?|csv)$/i.test(name)) return { I: IconFileSpreadsheet, c: "green" };
  if (/\.(png|jpe?g|gif)$/i.test(name)) return { I: IconPhoto, c: "violet" };
  if (/\.(docx?|txt)$/i.test(name)) return { I: IconFileText, c: "brand" };
  return { I: IconFile, c: "gray" };
}
const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function displayTitle(entity: EntityDef, row: Row) {
  const f = entity.fields.find((x) => x.name === entity.titleField);
  const v = row[entity.titleField];
  if (v === null || v === undefined || v === "") return "Untitled";
  return f?.type === "select" ? prettyOption(String(v)) : String(v);
}

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Paper p="lg">
      <Group justify="space-between" mb="md">
        <Title order={2} fz={15}>{title}</Title>
        {action}
      </Group>
      {children}
    </Paper>
  );
}

// ---------------- Documents ----------------
function Documents({ entityKey, id, docs }: { entityKey: string; id: string; docs: Doc[] | undefined }) {
  const { canWrite } = useAuth();
  const qc = useQueryClient();
  const [category, setCategory] = useState<string>("Evidence");
  const [busy, setBusy] = useState(false);
  const key = ["docs", entityKey, id];

  const upload = async (files: File[]) => {
    if (!files.length) return;
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    fd.append("category", category);
    setBusy(true);
    try {
      await api.upload(`/api/documents/${entityKey}/${id}`, fd);
      notify.ok(`${files.length} ${files.length === 1 ? "file" : "files"} uploaded.`);
      qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["activity", entityKey, id] });
    } catch (e) {
      notify.error(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = (d: Doc) =>
    confirmAction({
      title: "Delete document?",
      message: `"${d.fileName}" will be removed from this record. The deletion is recorded in the audit trail.`,
      confirm: "Delete document",
      danger: true,
      onConfirm: async () => {
        try {
          await api.del(`/api/documents/file/${d.id}`);
          notify.ok("Document deleted.");
          qc.invalidateQueries({ queryKey: key });
          qc.invalidateQueries({ queryKey: ["activity", entityKey, id] });
        } catch (e) {
          notify.error(e);
        }
      },
    });

  return (
    <Stack gap="lg">
      {canWrite && (
        <Paper p="lg">
          <Group align="flex-start" gap="lg" wrap="wrap">
            <Select label="Category" description="Applied to the files you add" data={CATEGORIES} value={category} onChange={(v) => setCategory(v ?? "Evidence")} w={220} />
            <Dropzone
              onDrop={upload}
              onReject={(r) => notify.error(new Error(r[0]?.errors[0]?.message ?? "File not accepted"))}
              maxSize={20 * 1024 * 1024}
              maxFiles={10}
              loading={busy}
              accept={undefined}
              style={{ flex: 1, minWidth: 260 }}
              radius="md"
              inputProps={{ accept: ACCEPT, "aria-label": "Upload documents" }}
            >
              <Group justify="center" gap="md" mih={84} style={{ pointerEvents: "none" }}>
                <Dropzone.Accept><IconUpload size={30} stroke={1.5} color="var(--mantine-color-brand-6)" /></Dropzone.Accept>
                <Dropzone.Reject><IconX size={30} stroke={1.5} color="var(--mantine-color-red-6)" /></Dropzone.Reject>
                <Dropzone.Idle><IconPaperclip size={30} stroke={1.5} color="var(--app-ink-soft)" /></Dropzone.Idle>
                <Box>
                  <Text fz="sm" fw={600}>Drop files here or click to choose</Text>
                  <Text fz="xs" c="dimmed" mt={2}>Up to 10 files, 20 MB each: PDF, Office, images, CSV, text or Visio</Text>
                </Box>
              </Group>
            </Dropzone>
          </Group>
        </Paper>
      )}
      <Paper p={0} style={{ overflow: "hidden" }}>
        {!docs ? (
          <Skeleton h={120} />
        ) : docs.length === 0 ? (
          <EmptyBlock icon={IconPaperclip} title="No documents yet" description="Attach evidence such as AOCs, scan reports, pictures or network diagrams." />
        ) : (
          <Table.ScrollContainer minWidth={640}>
            <Table className="data-table" verticalSpacing={10}>
              <Table.Thead>
                <Table.Tr><Table.Th>File</Table.Th><Table.Th>Category</Table.Th><Table.Th>Size</Table.Th><Table.Th>Uploaded by</Table.Th><Table.Th>Uploaded</Table.Th><Table.Th w={84} /></Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {docs.map((d) => {
                  const { I, c } = fileIcon(d.fileName);
                  const dl = () => api.download(`/api/documents/file/${d.id}/download`, d.fileName).catch(notify.error);
                  return (
                    <Table.Tr key={d.id}>
                      <Table.Td>
                        <Group gap="sm" wrap="nowrap">
                          <ThemeIcon variant="light" color={c} size={30}><I size={17} stroke={1.6} /></ThemeIcon>
                          <Anchor component="button" type="button" fz="sm" fw={550} onClick={dl} style={{ textAlign: "left", wordBreak: "break-all" }}>{d.fileName}</Anchor>
                        </Group>
                      </Table.Td>
                      <Table.Td><Badge variant="default" radius="sm">{d.category ?? "Document"}</Badge></Table.Td>
                      <Table.Td><Text fz="sm" className="tabular">{kb(d.size)}</Text></Table.Td>
                      <Table.Td><Text fz="sm">{d.uploadedBy ?? "—"}</Text></Table.Td>
                      <Table.Td><Tooltip label={fmtDateTime(d.createdAt)}><Text fz="sm" w="fit-content">{relativeTime(d.createdAt)}</Text></Tooltip></Table.Td>
                      <Table.Td>
                        <Group gap={2} justify="flex-end" wrap="nowrap">
                          <Tooltip label="Download"><ActionIcon aria-label={`Download ${d.fileName}`} onClick={dl}><IconDownload size={16} /></ActionIcon></Tooltip>
                          {canWrite && (
                            <Tooltip label="Delete"><ActionIcon color="red" aria-label={`Delete ${d.fileName}`} onClick={() => remove(d)}><IconTrash size={16} /></ActionIcon></Tooltip>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Paper>
    </Stack>
  );
}

// ---------------- Comments ----------------
function Comments({ entityKey, id, comments }: { entityKey: string; id: string; comments: Comment[] | undefined }) {
  const { canWrite, user } = useAuth();
  const qc = useQueryClient();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const add = async () => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.post(`/api/comments/${entityKey}/${id}`, { body });
      setBody("");
      qc.invalidateQueries({ queryKey: ["comments", entityKey, id] });
      qc.invalidateQueries({ queryKey: ["activity", entityKey, id] });
    } catch (e) {
      notify.error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack gap="lg" maw={860}>
      {canWrite && (
        <Paper p="md">
          <Group align="flex-start" gap="md" wrap="nowrap">
            <Avatar color="brand" radius="xl" size={34}>{initials(user?.name ?? "")}</Avatar>
            <Box style={{ flex: 1 }}>
              <Textarea placeholder="Add a comment for your team or assessor" aria-label="Comment" value={body} onChange={(e) => setBody(e.currentTarget.value)} minRows={2} maxLength={4000} />
              <Group justify="flex-end" mt="sm">
                <Button size="xs" onClick={add} disabled={!body.trim()} loading={busy}>Post comment</Button>
              </Group>
            </Box>
          </Group>
        </Paper>
      )}
      {!comments ? (
        <Skeleton h={80} />
      ) : comments.length === 0 ? (
        <Paper><EmptyBlock icon={IconMessageCircle} title="No comments yet" description="Use comments to discuss this record with your team or your QSA." /></Paper>
      ) : (
        <Paper p={0}>
          {comments.map((c, i) => (
            <Group key={c.id} align="flex-start" gap="md" wrap="nowrap" p="md" style={{ borderTop: i ? "1px solid var(--app-border)" : undefined }}>
              <Avatar color="gray" radius="xl" size={34}>{initials(c.author)}</Avatar>
              <Box style={{ flex: 1, minWidth: 0 }}>
                <Group gap={8}>
                  <Text fz="sm" fw={600}>{c.author}</Text>
                  <Tooltip label={fmtDateTime(c.createdAt)}><Text fz="xs" c="dimmed">{relativeTime(c.createdAt)}</Text></Tooltip>
                </Group>
                <Text fz="sm" mt={4} style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{c.body}</Text>
              </Box>
            </Group>
          ))}
        </Paper>
      )}
    </Stack>
  );
}

// ---------------- Activity ----------------
function ActivityLog({ entityKey, id }: { entityKey: string; id: string }) {
  const { data, error } = useQuery({ queryKey: ["activity", entityKey, id], queryFn: () => api.get<Activity[]>(`/api/entities/${entityKey}/${id}/activity`) });
  if (error) return <ErrorAlert error={error} />;
  if (!data) return <Skeleton h={160} />;
  if (!data.length) return <Paper><EmptyBlock icon={IconHistory} title="No activity recorded" /></Paper>;
  return (
    <Paper p="lg" maw={860}>
      <Timeline bulletSize={22} lineWidth={2} active={-1}>
        {data.map((a) => (
          <Timeline.Item key={a.id} bullet={<Box w={8} h={8} bg={`${ACTION_COLOR[a.action] ?? "gray"}.6`} style={{ borderRadius: 8 }} />}>
            <Group gap={8} wrap="wrap">
              <Badge color={ACTION_COLOR[a.action] ?? "gray"} variant="light" size="sm">{actionLabel(a.action)}</Badge>
              <Text fz="sm">{a.userEmail ?? "System"}</Text>
            </Group>
            {a.detail && <Text fz="sm" c="dimmed" mt={4} style={{ wordBreak: "break-word" }}>{a.detail}</Text>}
            <Text fz="xs" c="dimmed" mt={4}>{fmtDateTime(a.createdAt)} · {relativeTime(a.createdAt)}</Text>
          </Timeline.Item>
        ))}
      </Timeline>
    </Paper>
  );
}

// ---------------- Linked records ----------------
function LinkPanel({ icon: I, title, count, children, footer }: { icon: React.ComponentType<{ size?: number; stroke?: number }>; title: string; count: number; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <Paper p={0}>
      <Group justify="space-between" px="md" py={12} style={{ borderBottom: "1px solid var(--app-border)" }}>
        <Group gap={10}>
          <ThemeIcon variant="light" color="gray" size={28}><I size={16} stroke={1.6} /></ThemeIcon>
          <Text fz="sm" fw={600}>{title}</Text>
        </Group>
        <Badge variant="default" radius="sm" className="tabular">{count}</Badge>
      </Group>
      <Box px="md" py={6}>{children}</Box>
      {footer && <Box px="md" pb="sm">{footer}</Box>}
    </Paper>
  );
}

function LinkRows({ items }: { items: { to: string; label: string }[] }) {
  if (!items.length) return <Text fz="sm" c="dimmed" py={8}>None linked</Text>;
  return (
    <Stack gap={0}>
      {items.map((x, i) => (
        <Anchor key={x.to} component={Link} to={x.to} fz="sm" py={7} style={{ borderTop: i ? "1px solid var(--app-border)" : undefined }}>{x.label}</Anchor>
      ))}
    </Stack>
  );
}

function Linked({ entity, data, id, reverse }: { entity: EntityDef; data: Row; id: string; reverse: { src: EntityDef; f: FieldDef; res: Paged<Row> | undefined }[] }) {
  const links = entity.fields.filter((f) => f.type === "multiref");
  const shownReverse = reverse.filter((r) => r.res && r.res.total > 0);
  return (
    <Stack gap="xl">
      {links.length > 0 && (
        <Box>
          <Title order={2} fz={15} mb={4}>This {entity.label.toLowerCase()} is linked to</Title>
          <Text fz="sm" c="dimmed" mb="md">Edit the record to add or remove links.</Text>
          <Grid gap="lg">
            {links.map((f) => {
              const arr = (data[f.name] as Ref[]) ?? [];
              return (
                <Grid.Col key={f.name} span={{ base: 12, md: 6, xl: 4 }}>
                  <LinkPanel icon={ENTITY_ICON[f.ref!] ?? IconLink} title={f.label} count={arr.length}>
                    <LinkRows items={arr.map((r) => ({ to: `/r/${f.ref}/${r.id}`, label: r.title ?? `#${r.id}` }))} />
                  </LinkPanel>
                </Grid.Col>
              );
            })}
          </Grid>
        </Box>
      )}
      <Box>
        <Title order={2} fz={15} mb={4}>Referenced by</Title>
        <Text fz="sm" c="dimmed" mb="md">Records in other registers that point to this {entity.label.toLowerCase()}.</Text>
        {reverse.some((r) => !r.res) ? (
          <Skeleton h={120} />
        ) : shownReverse.length === 0 ? (
          <Paper><EmptyBlock icon={IconLink} title="Nothing references this record yet" /></Paper>
        ) : (
          <Grid gap="lg">
            {shownReverse.map(({ src, f, res }) => (
              <Grid.Col key={src.key + f.name} span={{ base: 12, md: 6, xl: 4 }}>
                <LinkPanel
                  icon={ENTITY_ICON[src.key] ?? IconLink}
                  title={src.key === entity.key ? `Child ${src.plural.toLowerCase()}` : src.plural}
                  count={res!.total}
                  footer={res!.total > res!.items.length ? <Anchor component={Link} to={`/r/${src.key}?f.${f.name}=${id}`} fz="xs">View all {res!.total}</Anchor> : null}
                >
                  <LinkRows items={res!.items.map((r) => ({ to: `/r/${src.key}/${r.id}`, label: displayTitle(src, r) }))} />
                </LinkPanel>
              </Grid.Col>
            ))}
          </Grid>
        )}
      </Box>
    </Stack>
  );
}

// ---------------- Page ----------------
export default function RecordDetail() {
  const entity = useEntity();
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { canWrite, canAdmin } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "overview";
  const key = entity?.key;

  const { data, error, isLoading } = useQuery({
    queryKey: ["record", key, id],
    queryFn: () => api.get<Row>(`/api/entities/${key}/${id}`),
    enabled: !!entity,
  });
  const docs = useQuery({ queryKey: ["docs", key, id], queryFn: () => api.get<Doc[]>(`/api/documents/${key}/${id}`), enabled: !!entity });
  const comments = useQuery({ queryKey: ["comments", key, id], queryFn: () => api.get<Comment[]>(`/api/comments/${key}/${id}`), enabled: !!entity });

  const reverseDefs = entity
    ? ENTITIES.flatMap((src) => src.fields.filter((f) => (f.type === "ref" || f.type === "multiref") && f.ref === entity.key).map((f) => ({ src, f }))).filter(
        ({ src, f }) => !(src.key === entity.key && f.type === "ref" && f.name !== "parentId"),
      )
    : [];
  const reverseQ = useQueries({
    queries: reverseDefs.map(({ src, f }) => ({
      queryKey: ["related", src.key, f.name, id],
      queryFn: () => api.get<Paged<Row>>(`/api/entities/${src.key}?f.${f.name}=${id}&pageSize=8`),
    })),
  });

  if (!entity) return <EmptyBlock icon={IconLink} title="Register not found" />;
  const IconE = ENTITY_ICON[entity.key];
  if (error)
    return (
      <>
        <PageHeader title={entity.label} icon={IconE} crumbs={[{ label: entity.plural, to: `/r/${entity.key}` }]} />
        <ErrorAlert error={error} />
      </>
    );
  if (isLoading || !data)
    return (
      <Stack gap="lg">
        <Skeleton h={70} radius="md" />
        <Skeleton h={36} w={420} radius="md" />
        <Skeleton h={320} radius="md" />
      </Stack>
    );

  const title = displayTitle(entity, data);
  const sections = sectionsOf(entity);
  const links = entity.fields.filter((f) => f.type === "multiref");
  const reverse = reverseDefs.map((r, i) => ({ ...r, res: reverseQ[i]?.data }));
  const linkedCount = links.reduce((n, f) => n + ((data[f.name] as Ref[] | undefined)?.length ?? 0), 0) + reverse.reduce((n, r) => n + (r.res?.total ?? 0), 0);
  const tones = entity.fields.filter((f) => f.type === "select" && f.name !== entity.titleField && hasTone(data[f.name])).slice(0, 2);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["record", entity.key] });
    qc.invalidateQueries({ queryKey: ["list", entity.key] });
    qc.invalidateQueries({ queryKey: ["counts"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    qc.invalidateQueries({ queryKey: ["activity", entity.key, id] });
  };
  const archive = () =>
    confirmAction({
      title: `Archive ${title}?`,
      message: "Archived records are hidden from registers and the dashboard. You can restore them at any time from the Archived view.",
      confirm: "Archive",
      onConfirm: async () => {
        try {
          await api.post(`/api/entities/${entity.key}/${id}/archive`);
          notify.ok(`${entity.label} archived.`);
          refresh();
        } catch (e) {
          notify.error(e);
        }
      },
    });
  const restore = async () => {
    try {
      await api.post(`/api/entities/${entity.key}/${id}/restore`);
      notify.ok(`${entity.label} restored.`);
      refresh();
    } catch (e) {
      notify.error(e);
    }
  };
  const remove = () =>
    confirmAction({
      title: `Delete ${title} permanently?`,
      message: "This removes the record for good. The audit trail keeps a note that it was deleted, by whom and when.",
      confirm: "Delete permanently",
      danger: true,
      onConfirm: async () => {
        try {
          await api.del(`/api/entities/${entity.key}/${id}`);
          notify.ok(`${entity.label} deleted.`);
          qc.invalidateQueries();
          nav(`/r/${entity.key}?archived=true`);
        } catch (e) {
          notify.error(e);
        }
      },
    });

  const setTab = (v: string | null) => setParams(v && v !== "overview" ? { tab: v } : {}, { replace: true });
  const count = (n: number | undefined) => (n ? <Badge size="xs" variant="light" color="gray" radius="sm" className="tabular">{n}</Badge> : null);

  return (
    <>
      <PageHeader
        title={title}
        icon={IconE}
        crumbs={[{ label: entity.plural, to: `/r/${entity.key}` }, { label: title }]}
        badges={
          <>
            {data.archived && <Badge color="gray" variant="filled" leftSection={<IconArchive size={12} />}>Archived</Badge>}
            {tones.map((f) => <StatusBadge key={f.name} value={String(data[f.name])} />)}
          </>
        }
        description={<>{entity.label} · Updated {relativeTime(data.updatedAt ?? data.createdAt)}</>}
        actions={
          canWrite ? (
            <>
              <Menu position="bottom-end">
                <Menu.Target>
                  <Button variant="default" rightSection={<IconChevronDown size={14} />}>More</Button>
                </Menu.Target>
                <Menu.Dropdown>
                  {data.archived ? (
                    <Menu.Item leftSection={<IconArrowBackUp size={15} />} onClick={restore}>Restore</Menu.Item>
                  ) : (
                    <Menu.Item leftSection={<IconArchive size={15} />} onClick={archive}>Archive</Menu.Item>
                  )}
                  {data.archived && canAdmin && (
                    <>
                      <Menu.Divider />
                      <Menu.Item color="red" leftSection={<IconTrash size={15} />} onClick={remove}>Delete permanently</Menu.Item>
                    </>
                  )}
                </Menu.Dropdown>
              </Menu>
              {!data.archived && (
                <Button leftSection={<IconPencil size={16} />} component={Link} to={`/r/${entity.key}/${id}/edit`}>Edit</Button>
              )}
            </>
          ) : null
        }
      />

      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Tabs.List mb="lg">
          <Tabs.Tab value="overview">Overview</Tabs.Tab>
          {(links.length > 0 || reverseDefs.length > 0) && <Tabs.Tab value="linked" rightSection={count(linkedCount)}>Linked records</Tabs.Tab>}
          <Tabs.Tab value="documents" rightSection={count(docs.data?.length)}>Documents</Tabs.Tab>
          <Tabs.Tab value="comments" rightSection={count(comments.data?.length)}>Comments</Tabs.Tab>
          <Tabs.Tab value="activity">Activity</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="overview">
          <Grid gap="lg">
            <Grid.Col span={{ base: 12, lg: 8 }}>
              <Stack gap="lg">
                {sections.map((s) => (
                  <Section key={s.name} title={s.name}>
                    <dl className="kv">
                      {s.fields.map((f) => (
                        <Box key={f.name} style={{ display: "contents" }}>
                          <dt>{f.label}</dt>
                          <dd><FieldValue field={f} value={data[f.name]} /></dd>
                        </Box>
                      ))}
                    </dl>
                  </Section>
                ))}
              </Stack>
            </Grid.Col>
            <Grid.Col span={{ base: 12, lg: 4 }}>
              <Stack gap="lg">
                <Section title="Record information">
                  <dl className="kv" style={{ gridTemplateColumns: "minmax(110px, 130px) minmax(0, 1fr)" }}>
                    <dt>Register</dt><dd><Anchor component={Link} to={`/r/${entity.key}`} fz="sm">{entity.plural}</Anchor></dd>
                    <dt>Record ID</dt><dd><Text span fz="sm" className="mono">#{data.id}</Text></dd>
                    <dt>Status</dt><dd>{data.archived ? <Badge color="gray">Archived</Badge> : <Badge color="green">Active</Badge>}</dd>
                    {data.resolvedAt && (<><dt>Resolved</dt><dd>{fmtDateTime(data.resolvedAt)}</dd></>)}
                    <dt>Created</dt><dd>{fmtDateTime(data.createdAt)}</dd>
                    <dt>Last updated</dt><dd>{fmtDateTime(data.updatedAt)}</dd>
                  </dl>
                </Section>
                {links.length > 0 && (
                  <Section title="Linked records" action={<Anchor component="button" type="button" fz="xs" onClick={() => setTab("linked")}>View all</Anchor>}>
                    <Stack gap={0}>
                      {links.map((f, i) => {
                        const n = (data[f.name] as Ref[] | undefined)?.length ?? 0;
                        const I = ENTITY_ICON[f.ref!] ?? IconLink;
                        return (
                          <UnstyledButton key={f.name} onClick={() => setTab("linked")} py={8} style={{ borderTop: i ? "1px solid var(--app-border)" : undefined }}>
                            <Group justify="space-between">
                              <Group gap={10}><I size={16} stroke={1.6} color="var(--app-ink-soft)" /><Text fz="sm">{f.label}</Text></Group>
                              <Text fz="sm" fw={600} c={n ? undefined : "dimmed"} className="tabular">{n}</Text>
                            </Group>
                          </UnstyledButton>
                        );
                      })}
                    </Stack>
                  </Section>
                )}
                <Section title="Evidence">
                  <Group justify="space-between">
                    <Group gap={10}><IconPaperclip size={16} stroke={1.6} color="var(--app-ink-soft)" /><Text fz="sm">Documents attached</Text></Group>
                    <Anchor component="button" type="button" fz="sm" fw={600} onClick={() => setTab("documents")} className="tabular">{docs.data?.length ?? 0}</Anchor>
                  </Group>
                  <Group justify="space-between" mt={10}>
                    <Group gap={10}><IconMessageCircle size={16} stroke={1.6} color="var(--app-ink-soft)" /><Text fz="sm">Comments</Text></Group>
                    <Anchor component="button" type="button" fz="sm" fw={600} onClick={() => setTab("comments")} className="tabular">{comments.data?.length ?? 0}</Anchor>
                  </Group>
                </Section>
                <Text fz="xs" c="dimmed">Replaces legacy screen: {entity.legacy}</Text>
              </Stack>
            </Grid.Col>
          </Grid>
        </Tabs.Panel>

        <Tabs.Panel value="linked">
          <Linked entity={entity} data={data} id={id!} reverse={reverse} />
        </Tabs.Panel>
        <Tabs.Panel value="documents">
          <Documents entityKey={entity.key} id={id!} docs={docs.data} />
        </Tabs.Panel>
        <Tabs.Panel value="comments">
          <Comments entityKey={entity.key} id={id!} comments={comments.data} />
        </Tabs.Panel>
        <Tabs.Panel value="activity">
          <ActivityLog entityKey={entity.key} id={id!} />
        </Tabs.Panel>
      </Tabs>
    </>
  );
}
