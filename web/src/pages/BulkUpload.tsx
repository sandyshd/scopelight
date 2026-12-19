import { useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert, Badge, Box, Button, Group, List, Paper, SimpleGrid, Stack, Stepper, Table, Text, ThemeIcon, Title,
} from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import {
  IconAlertTriangle, IconCircleCheck, IconDownload, IconFileSpreadsheet, IconLock, IconRefresh, IconTableImport, IconUpload, IconX,
} from "@tabler/icons-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { ENTITY_ICON } from "../entityMeta";
import { EmptyBlock, ErrorAlert, PageHeader, useEntity } from "../components/ui";

interface Result { committed: boolean; valid?: number; created?: number; errors: { row: number; message: string }[]; columns?: string[] }

function Stat({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <Paper p="md" shadow="none" bg="var(--app-subtle)">
      <Text fz="xs" c="dimmed" fw={500}>{label}</Text>
      <Text fz={26} fw={700} c={color} className="tabular" lh={1.2} mt={4}>{value}</Text>
    </Paper>
  );
}

export default function BulkUpload() {
  const entity = useEntity();
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState<"" | "check" | "import" | "template">("");

  if (!entity) return <EmptyBlock icon={IconTableImport} title="Register not found" />;
  const IconE = ENTITY_ICON[entity.key];
  const crumbs = [{ label: entity.plural, to: `/r/${entity.key}` }, { label: "Bulk upload" }];
  const plural = entity.plural.toLowerCase();
  if (!entity.importable || !canWrite)
    return (
      <>
        <PageHeader title={`Bulk upload ${plural}`} icon={IconE} crumbs={crumbs} />
        <Alert color="brand" variant="light" icon={<IconLock size={18} />}>
          {!canWrite ? "Your role can view records but not change them." : `${entity.plural} cannot be bulk uploaded. Add them one at a time instead.`}
        </Alert>
      </>
    );

  const send = async (commit: boolean) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    setBusy(commit ? "import" : "check");
    setErr(null);
    try {
      const r = await api.upload<Result>(`/api/import/${entity.key}?commit=${commit}`, fd);
      setResult(r);
      if (r.committed) {
        qc.invalidateQueries();
        setStep(3);
      } else setStep(2);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy("");
    }
  };

  const template = async () => {
    setBusy("template");
    await api.download(`/api/import/${entity.key}/template`, `${entity.key}-template.xlsx`).catch(setErr);
    setBusy("");
  };

  const restart = () => {
    setFile(null);
    setResult(null);
    setErr(null);
    setStep(1);
  };

  const badRows = result ? new Set(result.errors.map((e) => e.row)).size : 0;

  return (
    <>
      <PageHeader
        title={`Bulk upload ${plural}`}
        icon={IconE}
        crumbs={crumbs}
        description={`Add many ${plural} at once from an Excel or CSV file. The file is checked first, and nothing is saved until every row is valid.`}
      />
      <ErrorAlert error={err} />
      <Paper p={{ base: "md", md: "xl" }}>
        <Stepper active={step} onStepClick={(s) => s < step && step < 3 && setStep(s)} size="sm" allowNextStepsSelect={false}>
          <Stepper.Step label="Template" description="Get the spreadsheet">
            <Stack gap="md" mt="xl" maw={720}>
              <Title order={2} fz={16}>Start from the template</Title>
              <Text fz="sm" c="dimmed">The template has one column for each field and a second sheet, "How to fill", that lists the allowed values for each column.</Text>
              <List size="sm" spacing={6} icon={<ThemeIcon size={18} radius="xl" variant="light" color="brand"><IconCircleCheck size={12} /></ThemeIcon>}>
                <List.Item>Keep the header row as it is. Columns can be in any order.</List.Item>
                <List.Item>Linked records, for example a location or payment channel, are matched by their name.</List.Item>
                <List.Item>Dates use the format YYYY-MM-DD. Yes/No columns accept yes, no, true or false.</List.Item>
              </List>
              <Group mt="sm">
                <Button leftSection={<IconDownload size={16} />} onClick={template} loading={busy === "template"}>Download Excel template</Button>
                <Button variant="default" onClick={() => setStep(1)}>I already have a file</Button>
              </Group>
            </Stack>
          </Stepper.Step>

          <Stepper.Step label="Upload" description="Choose your file">
            <Stack gap="md" mt="xl" maw={720}>
              <Title order={2} fz={16}>Upload your completed file</Title>
              <Dropzone
                onDrop={(f) => { setFile(f[0] ?? null); setResult(null); setErr(null); }}
                onReject={(r) => setErr(new Error(r[0]?.errors[0]?.message ?? "File not accepted"))}
                maxFiles={1}
                multiple={false}
                maxSize={5 * 1024 * 1024}
                radius="md"
                inputProps={{ accept: ".xlsx,.csv", "aria-label": "Choose file" }}
              >
                <Group justify="center" gap="lg" mih={130} style={{ pointerEvents: "none" }}>
                  <Dropzone.Accept><IconUpload size={40} stroke={1.4} color="var(--mantine-color-brand-6)" /></Dropzone.Accept>
                  <Dropzone.Reject><IconX size={40} stroke={1.4} color="var(--mantine-color-red-6)" /></Dropzone.Reject>
                  <Dropzone.Idle><IconFileSpreadsheet size={40} stroke={1.4} color="var(--app-ink-soft)" /></Dropzone.Idle>
                  <Box>
                    <Text fz="md" fw={600}>Drop your spreadsheet here, or click to choose</Text>
                    <Text fz="sm" c="dimmed" mt={4}>Excel (.xlsx) or CSV, up to 5 MB</Text>
                  </Box>
                </Group>
              </Dropzone>
              {file && (
                <Paper p="sm" shadow="none">
                  <Group justify="space-between" wrap="nowrap">
                    <Group gap="sm" wrap="nowrap">
                      <ThemeIcon variant="light" color="green" size={34}><IconFileSpreadsheet size={19} /></ThemeIcon>
                      <Box>
                        <Text fz="sm" fw={600}>{file.name}</Text>
                        <Text fz="xs" c="dimmed">{Math.max(1, Math.round(file.size / 1024))} KB</Text>
                      </Box>
                    </Group>
                    <Button onClick={() => send(false)} loading={busy === "check"}>Check file</Button>
                  </Group>
                </Paper>
              )}
              <Group>
                <Button variant="subtle" onClick={() => setStep(0)}>Back to template</Button>
              </Group>
            </Stack>
          </Stepper.Step>

          <Stepper.Step label="Review" description="Fix any problems">
            {result && (
              <Stack gap="md" mt="xl">
                <SimpleGrid cols={{ base: 1, sm: 3 }} maw={720}>
                  <Stat label="Rows ready to import" value={result.valid ?? 0} color="green.7" />
                  <Stat label="Rows that need fixing" value={badRows} color={badRows ? "red.7" : undefined} />
                  <Stat label="Columns recognised" value={result.columns?.length ?? 0} />
                </SimpleGrid>
                {result.errors.length > 0 ? (
                  <>
                    <Alert color="red" variant="light" icon={<IconAlertTriangle size={18} />} title={`${badRows} ${badRows === 1 ? "row needs" : "rows need"} fixing`}>
                      Nothing has been imported. Correct these rows in your spreadsheet, save it, and upload it again.
                    </Alert>
                    <Paper p={0} style={{ overflow: "hidden" }}>
                      <Table.ScrollContainer minWidth={480} mah={420}>
                        <Table className="data-table" stickyHeader>
                          <Table.Thead><Table.Tr><Table.Th w={90}>Row</Table.Th><Table.Th>Problem</Table.Th></Table.Tr></Table.Thead>
                          <Table.Tbody>
                            {result.errors.map((e, i) => (
                              <Table.Tr key={i}><Table.Td><Text span className="mono" fz="sm">{e.row}</Text></Table.Td><Table.Td>{e.message}</Table.Td></Table.Tr>
                            ))}
                          </Table.Tbody>
                        </Table>
                      </Table.ScrollContainer>
                    </Paper>
                    <Group><Button leftSection={<IconRefresh size={16} />} onClick={restart}>Upload a corrected file</Button></Group>
                  </>
                ) : result.valid ? (
                  <>
                    <Alert color="green" variant="light" icon={<IconCircleCheck size={18} />} title={`All ${result.valid} rows are valid`}>
                      Select Import to add them to the {entity.label.toLowerCase()} register. Each new record is recorded in the audit trail.
                    </Alert>
                    {result.columns && (
                      <Group gap={6}>
                        <Text fz="xs" c="dimmed" mr={4}>Columns found:</Text>
                        {result.columns.map((c) => <Badge key={c} variant="default" radius="sm">{c}</Badge>)}
                      </Group>
                    )}
                    <Group>
                      <Button leftSection={<IconTableImport size={16} />} onClick={() => send(true)} loading={busy === "import"}>
                        Import {result.valid} {result.valid === 1 ? entity.label.toLowerCase() : plural}
                      </Button>
                      <Button variant="default" onClick={restart}>Choose a different file</Button>
                    </Group>
                  </>
                ) : (
                  <>
                    <Alert color="amber" variant="light" icon={<IconAlertTriangle size={18} />} title="The file has no data rows">
                      Add at least one row under the header row and upload it again.
                    </Alert>
                    <Group><Button onClick={restart}>Choose a different file</Button></Group>
                  </>
                )}
              </Stack>
            )}
          </Stepper.Step>

          <Stepper.Completed>
            <Stack align="center" gap="sm" py={40} ta="center">
              <ThemeIcon size={56} radius="xl" color="green" variant="light"><IconCircleCheck size={30} /></ThemeIcon>
              <Title order={2} fz={18} mt="xs">Imported {result?.created ?? 0} {result?.created === 1 ? entity.label.toLowerCase() : plural}</Title>
              <Text fz="sm" c="dimmed" maw={460}>The new records are in the register and on the compliance dashboard. Each one is recorded in the audit trail.</Text>
              <Group mt="md">
                <Button component={Link} to={`/r/${entity.key}`}>View {plural}</Button>
                <Button variant="default" onClick={restart}>Upload another file</Button>
              </Group>
            </Stack>
          </Stepper.Completed>
        </Stepper>
      </Paper>
    </>
  );
}
