import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert, Box, Button, Divider, Grid, Group, MultiSelect, NumberInput, Paper, Select, SimpleGrid, Skeleton, Stack, Switch, Text, Textarea, TextInput, Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { IconCalendar, IconDeviceFloppy, IconLock } from "@tabler/icons-react";
import { api, type Ref, type Row } from "../api";
import { useAuth } from "../auth";
import { ENTITY_ICON } from "../entityMeta";
import { EmptyBlock, ErrorAlert, notify, PageHeader, prettyOption, sectionsOf, useEntity, useOptions } from "../components/ui";
import { useRequirements } from "../requirements";
import type { FieldDef } from "../../../shared/entities";

type Values = Record<string, unknown>;

const isMulti = (f: FieldDef) => f.type === "multiref" || f.type === "sharedmultiref";
const toInput = (f: FieldDef, v: unknown): unknown => {
  if (v === null || v === undefined) return isMulti(f) ? [] : f.type === "bool" ? false : "";
  if (f.type === "date") return String(v).slice(0, 10);
  if (f.type === "ref") return String((v as Ref).id);
  if (isMulti(f)) return (v as Ref[]).map((r) => r.id);
  return v;
};

const isBlank = (v: unknown) => v === "" || v === null || v === undefined || (Array.isArray(v) && v.length === 0);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(fields: FieldDef[], values: Values) {
  const errors: Record<string, string> = {};
  for (const f of fields) {
    const v = values[f.name];
    if (f.required && f.type !== "bool" && isBlank(v)) errors[f.name] = `${f.label} is required`;
    else if (f.type === "email" && !isBlank(v) && !EMAIL.test(String(v))) errors[f.name] = "Enter a valid email address";
    else if (f.type === "number" && !isBlank(v) && Number(v) < 0) errors[f.name] = "Must be zero or more";
  }
  return errors;
}

function RefInput({ field, value, onChange, error, selfId }: { field: FieldDef; value: string; onChange: (v: string) => void; error?: string; selfId?: number }) {
  const { data, isLoading } = useOptions(field.ref);
  return (
    <Select
      label={field.label}
      description={field.help}
      withAsterisk={field.required}
      error={error}
      placeholder={isLoading ? "Loading…" : "Search and choose"}
      data={(data ?? []).filter((o) => o.id !== selfId).map((o) => ({ value: String(o.id), label: o.title ?? `#${o.id}` }))}
      value={value || null}
      onChange={(x) => onChange(x ?? "")}
      searchable
      clearable={!field.required}
      nothingFoundMessage="No matching records"
    />
  );
}

function MultiRefInput({ field, value, onChange }: { field: FieldDef; value: number[]; onChange: (v: number[]) => void }) {
  const { data, isLoading } = useOptions(field.ref);
  return (
    <MultiSelect
      label={field.label}
      description={field.help}
      placeholder={value.length ? undefined : isLoading ? "Loading…" : "Search and pick one or more"}
      data={(data ?? []).map((o) => ({ value: String(o.id), label: o.title ?? `#${o.id}` }))}
      value={value.map(String)}
      onChange={(x) => onChange(x.map(Number))}
      searchable
      clearable
      maxDropdownHeight={280}
      nothingFoundMessage="No matching records"
    />
  );
}

/** Pick PCI DSS requirements by number or by words in their summary. */
function RequirementsInput({ field, value, onChange }: { field: FieldDef; value: number[]; onChange: (v: number[]) => void }) {
  const { data, isLoading } = useRequirements();
  const summary = useMemo(() => new Map((data ?? []).map((r) => [String(r.id), r.summary])), [data]);
  return (
    <MultiSelect
      label={field.label}
      description={field.help}
      placeholder={value.length ? undefined : isLoading ? "Loading…" : "Search by number or words, such as 8.3 or password"}
      data={(data ?? []).map((r) => ({ value: String(r.id), label: r.number }))}
      value={value.map(String)}
      onChange={(x) => onChange(x.map(Number))}
      filter={({ options, search }) => {
        const q = search.trim().toLowerCase();
        return q ? options.filter((o) => "value" in o && (o.label.toLowerCase().startsWith(q) || summary.get(o.value)?.toLowerCase().includes(q))) : options;
      }}
      renderOption={({ option }) => (
        <Box>
          <Text fz="sm" fw={600} className="tabular">{option.label}</Text>
          <Text fz="xs" c="dimmed" lineClamp={2}>{summary.get(option.value)}</Text>
        </Box>
      )}
      searchable
      clearable
      limit={60}
      maxDropdownHeight={320}
      nothingFoundMessage="No matching requirements"
    />
  );
}

function FieldInput({ field: f, value: v, onChange, error, selfId }: { field: FieldDef; value: unknown; onChange: (v: unknown) => void; error?: string; selfId?: number }) {
  const common = { label: f.label, description: f.help, withAsterisk: f.required, error };
  switch (f.type) {
    case "textarea":
      return <Textarea {...common} value={String(v ?? "")} onChange={(e) => onChange(e.currentTarget.value)} />;
    case "number":
      return <NumberInput {...common} value={isBlank(v) ? "" : Number(v)} onChange={(x) => onChange(x)} min={0} allowNegative={false} allowDecimal={false} />;
    case "date":
      return (
        <DateInput
          {...common}
          value={v ? String(v) : null}
          onChange={(x) => onChange(x ?? "")}
          placeholder="Pick a date"
          leftSection={<IconCalendar size={16} stroke={1.6} />}
          popoverProps={{ withinPortal: true }}
        />
      );
    case "bool":
      return (
        <Box pt={{ base: 0, sm: 26 }}>
          <Switch label={f.label} description={f.help} checked={!!v} onChange={(e) => onChange(e.currentTarget.checked)} />
        </Box>
      );
    case "select":
      return (
        <Select
          {...common}
          placeholder="Choose"
          data={f.options!.map((o) => ({ value: o, label: prettyOption(o) }))}
          value={isBlank(v) ? null : String(v)}
          onChange={(x) => onChange(x ?? "")}
          clearable={!f.required && f.default === undefined}
          searchable={f.options!.length > 8}
        />
      );
    case "ref":
      return <RefInput field={f} value={String(v ?? "")} onChange={onChange} error={error} selfId={selfId} />;
    case "multiref":
      return <MultiRefInput field={f} value={(v as number[]) ?? []} onChange={onChange} />;
    case "sharedmultiref":
      return <RequirementsInput field={f} value={(v as number[]) ?? []} onChange={onChange} />;
    default:
      return <TextInput {...common} type={f.type === "email" ? "email" : "text"} value={String(v ?? "")} onChange={(e) => onChange(e.currentTarget.value)} />;
  }
}

export default function RecordForm() {
  const entity = useEntity();
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const editing = !!id;
  const [values, setValues] = useState<Values>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);

  const { data: existing, error: loadErr, isLoading } = useQuery({
    queryKey: ["record", entity?.key, id],
    queryFn: () => api.get<Row>(`/api/entities/${entity!.key}/${id}`),
    enabled: !!entity && editing,
  });

  const initial = useMemo(() => {
    if (!entity) return {};
    const v: Values = {};
    for (const f of entity.fields) v[f.name] = toInput(f, existing?.[f.name]);
    if (!editing) {
      for (const f of entity.fields) {
        if (f.default !== undefined) v[f.name] = f.default;
        else if (f.type === "select" && f.required && f.options) v[f.name] = f.options[0];
      }
      if (entity.key === "acquiring-banks") v.active = true;
    }
    return v;
  }, [entity, existing, editing]);

  useEffect(() => {
    setValues(initial);
    setErrors({});
  }, [initial]);

  if (!entity) return <EmptyBlock icon={IconLock} title="Register not found" />;
  const IconE = ENTITY_ICON[entity.key];
  const title = existing ? String(existing[entity.titleField] ?? "") : "";
  const back = editing ? `/r/${entity.key}/${id}` : `/r/${entity.key}`;
  const crumbs = [
    { label: entity.plural, to: `/r/${entity.key}` },
    ...(editing ? [{ label: title || "Record", to: back }, { label: "Edit" }] : [{ label: "New" }]),
  ];

  if (!canWrite)
    return (
      <>
        <PageHeader title={`Add ${entity.label.toLowerCase()}`} icon={IconE} crumbs={crumbs} />
        <Alert color="brand" variant="light" icon={<IconLock size={18} />} title="Read-only access">
          Your role can view records but not change them. <Link to={back}>Go back</Link>
        </Alert>
      </>
    );

  const sections = sectionsOf(entity, { multiref: true });
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const set = (name: string, v: unknown) => {
    setValues((s) => ({ ...s, [name]: v }));
    if (errors[name]) setErrors(({ [name]: _gone, ...rest }) => rest);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found = validate(entity.fields, values);
    setErrors(found);
    if (Object.keys(found).length) {
      setError(new Error(`Fix ${Object.keys(found).length === 1 ? "the highlighted field" : `the ${Object.keys(found).length} highlighted fields`} and save again.`));
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body: Values = {};
      for (const f of entity.fields) body[f.name] = values[f.name] === "" ? null : values[f.name];
      const saved = editing ? await api.put<Row>(`/api/entities/${entity.key}/${id}`, body) : await api.post<Row>(`/api/entities/${entity.key}`, body);
      qc.invalidateQueries();
      notify.ok(editing ? "Changes saved." : `${entity.label} added.`);
      nav(`/r/${entity.key}/${saved.id}`);
    } catch (err) {
      setError(err);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title={editing ? (title ? `Edit ${title}` : `Edit ${entity.label.toLowerCase()}`) : `Add ${entity.label.toLowerCase()}`}
        icon={IconE}
        crumbs={crumbs}
        description={editing ? "Changes are recorded in the audit trail with your name and the time." : entity.description}
      />
      <ErrorAlert error={error || loadErr} />
      {editing && isLoading ? (
        <Stack gap="lg">{[0, 1].map((i) => <Skeleton key={i} h={220} radius="md" />)}</Stack>
      ) : (
        <form onSubmit={submit} noValidate>
          <Stack gap="xl">
            {sections.map((s, i) => (
              <Box key={s.name}>
                {i > 0 && <Divider mb="xl" />}
                <Grid gap={{ base: "sm", md: 40 }}>
                  <Grid.Col span={{ base: 12, md: 4 }}>
                    <Title order={2} fz={15}>{s.name}</Title>
                    {s.help && <Text fz="sm" c="dimmed" mt={6} maw={340}>{s.help}</Text>}
                  </Grid.Col>
                  <Grid.Col span={{ base: 12, md: 8 }}>
                    <Paper p="lg">
                      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg" verticalSpacing="md">
                        {s.fields.map((f) => (
                          <Box key={f.name} style={f.type === "textarea" || isMulti(f) ? { gridColumn: "1 / -1" } : undefined}>
                            <FieldInput
                              field={f}
                              value={values[f.name]}
                              onChange={(v) => set(f.name, v)}
                              error={errors[f.name]}
                              selfId={f.ref === entity.key && id ? Number(id) : undefined}
                            />
                          </Box>
                        ))}
                      </SimpleGrid>
                    </Paper>
                  </Grid.Col>
                </Grid>
              </Box>
            ))}
          </Stack>
          <Group className="form-footer" justify="space-between" wrap="nowrap">
            <Text fz="sm" c={dirty ? "amber.8" : "dimmed"} fw={dirty ? 550 : 400}>
              {dirty ? "You have unsaved changes" : <>Fields marked <Text span c="red.7">*</Text> are required</>}
            </Text>
            <Group gap="xs" wrap="nowrap">
              <Button variant="default" component={Link} to={back}>Cancel</Button>
              <Button type="submit" loading={saving} leftSection={<IconDeviceFloppy size={16} />}>
                {editing ? "Save changes" : `Add ${entity.label.toLowerCase()}`}
              </Button>
            </Group>
          </Group>
        </form>
      )}
    </>
  );
}
