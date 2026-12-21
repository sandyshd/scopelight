import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Alert, Anchor, Badge, Box, Breadcrumbs, Group, Pill, Stack, Text, ThemeIcon, Title, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { modals } from "@mantine/modals";
import { IconAlertCircle, IconCheck, IconChevronRight, IconX, type Icon } from "@tabler/icons-react";
import { ENTITY_BY_KEY, type EntityDef, type FieldDef } from "../../../shared/entities";
import { api, fmtDate, type Ref } from "../api";

export function useEntity(): EntityDef | undefined {
  const { key } = useParams();
  return key ? ENTITY_BY_KEY[key] : undefined;
}

export function useOptions(entityKey: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["options", entityKey],
    queryFn: () => api.get<Ref[]>(`/api/entities/${entityKey}/options`),
    enabled: !!entityKey && enabled,
  });
}

// ---------- status vocabulary ----------
const TONE: Record<string, string> = {
  HIGH: "red", MEDIUM: "amber", LOW: "brand",
  OPEN: "amber", IN_PROGRESS: "brand", RESOLVED: "green",
  Compliant: "green", "At risk": "amber", "Non-compliant": "red",
  Approved: "green", Draft: "amber", Retired: "gray",
  Pass: "green", Fail: "red", Pending: "amber",
  Completed: "green", "In progress": "brand", "Not started": "amber", Overdue: "red", Assigned: "brand", Planned: "gray", "On hold": "amber",
  Submitted: "brand", Rejected: "red",
  // assessment responses
  "In Place": "green", "In Place with CCW": "teal", "Not Applicable": "gray", "Not Tested": "violet", "Not in Place": "red", "Not answered": "gray",
};
const PRETTY: Record<string, string> = { HIGH: "High", MEDIUM: "Medium", LOW: "Low", OPEN: "Open", IN_PROGRESS: "In progress", RESOLVED: "Resolved" };
export const prettyOption = (o: string) => PRETTY[o] ?? o;
export const hasTone = (v: unknown) => typeof v === "string" && v in TONE;

export function StatusBadge({ value, size = "md" }: { value: string; size?: "sm" | "md" | "lg" }) {
  const color = TONE[value] ?? "gray";
  return (
    <Badge color={color} size={size} leftSection={<Box w={6} h={6} style={{ borderRadius: 6, background: "currentColor" }} />}>
      {prettyOption(value)}
    </Badge>
  );
}

const isPast = (v: unknown) => !!v && new Date(String(v)) < new Date();
const isDeadline = (f: FieldDef) => /expiry|nextReview|resolveBy|dueDate|nextDue/i.test(f.name);

/** Render a field value in tables and detail pages. */
export function FieldValue({ field, value, link = true }: { field: FieldDef; value: unknown; link?: boolean }): ReactNode {
  if (value === null || value === undefined || value === "") return <Text span c="dimmed">—</Text>;
  switch (field.type) {
    case "bool":
      return value ? <Badge color="green" variant="light">Yes</Badge> : <Badge color="gray" variant="light">No</Badge>;
    case "date": {
      const past = isDeadline(field) && isPast(value);
      return past ? (
        <Tooltip label="This date has passed">
          <Text span fz="sm" c="red.7" fw={600}>{fmtDate(value)}</Text>
        </Tooltip>
      ) : (
        <Text span fz="sm">{fmtDate(value)}</Text>
      );
    }
    case "select":
      return hasTone(value) ? <StatusBadge value={String(value)} /> : <Text span fz="sm">{String(value)}</Text>;
    case "ref": {
      const r = value as Ref;
      return link ? <Anchor component={Link} to={`/r/${field.ref}/${r.id}`} fz="sm">{r.title}</Anchor> : <Text span fz="sm">{r.title}</Text>;
    }
    case "sharedref":
      return <Text span fz="sm" className="tabular">{(value as Ref).title}</Text>;
    case "sharedmultiref": {
      const arr = value as Ref[];
      if (!arr.length) return <Text span c="dimmed">—</Text>;
      return (
        <Group gap={4}>
          {arr.map((r) => <Pill key={r.id} className="tabular">{r.title ?? `#${r.id}`}</Pill>)}
        </Group>
      );
    }
    case "multiref": {
      const arr = value as Ref[];
      if (!arr.length) return <Text span c="dimmed">—</Text>;
      if (arr[0].title === undefined) return <Badge variant="default" radius="sm" className="tabular">{arr.length}</Badge>;
      return (
        <Group gap={6}>
          {arr.map((r) => (
            <Link key={r.id} to={`/r/${field.ref}/${r.id}`} style={{ textDecoration: "none", color: "inherit" }}>
              <Pill style={{ cursor: "pointer" }}>{r.title}</Pill>
            </Link>
          ))}
        </Group>
      );
    }
    case "number":
      return <Text span fz="sm" className="tabular">{String(value)}</Text>;
    default:
      return <Text span fz="sm" style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{String(value)}</Text>;
  }
}

// ---------- page furniture ----------
export function PageHeader({
  title, description, icon: IconC, actions, crumbs, badges,
}: { title: ReactNode; description?: ReactNode; icon?: Icon; actions?: ReactNode; crumbs?: { label: string; to?: string }[]; badges?: ReactNode }) {
  return (
    <Stack gap={10} mb="lg">
      {crumbs && (
        <Breadcrumbs separator={<IconChevronRight size={12} />} separatorMargin={6}>
          {crumbs.map((c, i) => (c.to ? <Anchor key={i} component={Link} to={c.to} fz="xs" c="dimmed">{c.label}</Anchor> : <Text key={i} fz="xs" c="dimmed">{c.label}</Text>))}
        </Breadcrumbs>
      )}
      <Group justify="space-between" align="flex-start" gap="md" wrap="wrap">
        <Group gap="md" align="flex-start" wrap="nowrap" style={{ minWidth: 0, flex: "1 1 340px" }}>
          {IconC && (
            <ThemeIcon size={42} radius="md" variant="light" color="brand">
              <IconC size={22} stroke={1.7} />
            </ThemeIcon>
          )}
          <Stack gap={4} style={{ minWidth: 0 }}>
            <Group gap="sm" wrap="wrap">
              <Title order={1}>{title}</Title>
              {badges}
            </Group>
            {description && <Text c="dimmed" fz="sm" maw={760}>{description}</Text>}
          </Stack>
        </Group>
        {actions && <Group gap="xs">{actions}</Group>}
      </Group>
    </Stack>
  );
}

export function EmptyBlock({ icon: IconC, title, description, action }: { icon: Icon; title: string; description?: string; action?: ReactNode }) {
  return (
    <Stack align="center" gap={8} py={48} px="md" ta="center">
      <ThemeIcon size={52} radius="xl" variant="light" color="gray">
        <IconC size={26} stroke={1.6} />
      </ThemeIcon>
      <Text fw={600} mt={4}>{title}</Text>
      {description && <Text c="dimmed" fz="sm" maw={420}>{description}</Text>}
      {action && <Box mt={8}>{action}</Box>}
    </Stack>
  );
}

export function ErrorAlert({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />} mb="md" title="Something needs attention">
      {error instanceof Error ? error.message : String(error)}
    </Alert>
  );
}

export const notify = {
  ok: (message: string, title?: string) => notifications.show({ message, title, color: "green", icon: <IconCheck size={16} /> }),
  error: (e: unknown) => notifications.show({ title: "Action failed", message: e instanceof Error ? e.message : String(e), color: "red", icon: <IconX size={16} /> }),
};

export function confirmAction(opts: { title: string; message: ReactNode; confirm: string; danger?: boolean; onConfirm: () => void | Promise<void> }) {
  modals.openConfirmModal({
    title: <Text fw={650}>{opts.title}</Text>,
    children: <Text fz="sm" c="dimmed">{opts.message}</Text>,
    labels: { confirm: opts.confirm, cancel: "Cancel" },
    confirmProps: { color: opts.danger ? "red" : "brand" },
    onConfirm: () => void opts.onConfirm(),
  });
}

export const relativeTime = (v: string | Date) => {
  const d = new Date(v).getTime();
  const s = Math.round((Date.now() - d) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days} d ago`;
  return fmtDate(v);
};

export const daysUntil = (v: string | Date) => Math.ceil((new Date(v).getTime() - Date.now()) / 86400000);

export const actionLabel = (a: string) => a.charAt(0) + a.slice(1).toLowerCase().replace(/_/g, " ");
export const ACTION_COLOR: Record<string, string> = {
  CREATE: "green", UPDATE: "brand", ARCHIVE: "amber", RESTORE: "teal", DELETE: "red", DELETE_DOCUMENT: "red",
  UPLOAD: "violet", IMPORT: "violet", EXPORT: "gray", COMMENT: "cyan", LOGIN: "gray", LOGIN_FAILED: "red", PASSWORD_CHANGED: "amber",
};

// ---------- form and detail sections ----------
const SECTION_HELP: Record<string, string> = {
  Channel: "What the channel is and how card payments flow through it.",
  Validation: "How this channel's PCI DSS compliance is validated.",
  Identification: "How the asset is named and recognised.",
  "Scope and ownership": "Where the asset sits in your PCI scope and who is responsible for it.",
  "Device details": "Hardware and contract details for devices and terminals.",
  "Risk assessment": "Progress of the risk assessment for this asset.",
  Risk: "Describe the risk, its rating and who owns it.",
  Resolution: "How the risk will be, or was, resolved.",
  Policy: "The policy and the PCI DSS requirement it covers.",
  "Review cycle": "Approval status and review dates.",
  Company: "The third party and the services it provides.",
  Contact: "Who to contact at the third party.",
  "PCI compliance": "Evidence that this party is PCI DSS compliant.",
  Processor: "The payment processor and its contact.",
  Review: "The assessment or scan and who performed it.",
  Outcome: "The result, and when the next one is due.",
  Project: "What the project delivers and who owns it.",
  Progress: "Status, dates and completion.",
  "Linked records": "Other records this one relates to. Each link shows on both records.",
};

export interface Section { name: string; help?: string; fields: FieldDef[] }

/** Group an entity's fields into the sections used by forms and detail pages. */
export function sectionsOf(entity: EntityDef, opts: { multiref?: boolean } = {}): Section[] {
  const sectioned = entity.fields.some((f) => f.section);
  const order: string[] = [];
  const map = new Map<string, FieldDef[]>();
  for (const f of entity.fields) {
    if (f.type === "multiref" && !opts.multiref) continue;
    const name = f.type === "multiref" ? "Linked records" : f.section ?? (sectioned ? entity.fields.find((x) => x.section)!.section! : "Details");
    if (!map.has(name)) {
      map.set(name, []);
      order.push(name);
    }
    map.get(name)!.push(f);
  }
  // Linked records always last
  order.sort((a, b) => (a === "Linked records" ? 1 : 0) - (b === "Linked records" ? 1 : 0));
  return order.map((name) => ({ name, help: name === "Details" ? entity.description : SECTION_HELP[name], fields: map.get(name)! }));
}

export const initials = (name: string) =>
  name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
