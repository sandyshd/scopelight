import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Grid, Group, Paper, SimpleGrid, Skeleton, Text, Textarea, TextInput, Title } from "@mantine/core";
import { IconDeviceFloppy, IconLock } from "@tabler/icons-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { PAGE_ICON } from "../entityMeta";
import { ErrorAlert, notify, PageHeader } from "../components/ui";

interface Org { name: string; industry: string | null; contactName: string | null; contactEmail: string | null; phone: string | null; address: string | null }
const KEYS: (keyof Org)[] = ["name", "industry", "contactName", "contactEmail", "phone", "address"];

export default function OrgProfile() {
  const { canAdmin, user, setOrg, orgId } = useAuth();
  const qc = useQueryClient();
  const { data, error, isLoading } = useQuery({ queryKey: ["org", orgId], queryFn: () => api.get<Org>("/api/admin/org") });
  const [f, setF] = useState<Partial<Org>>({});
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (data) setF(data); }, [data]);

  const set = (k: keyof Org) => (e: { currentTarget: { value: string } }) => setF({ ...f, [k]: e.currentTarget.value });
  const dirty = !!data && KEYS.some((k) => (f[k] ?? "") !== (data[k] ?? ""));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.put("/api/admin/org", Object.fromEntries(KEYS.map((k) => [k, f[k] || null])));
      qc.invalidateQueries({ queryKey: ["org"] });
      qc.invalidateQueries({ queryKey: ["orgs"] });
      if (user?.role === "PLATFORM_ADMIN" && orgId && f.name) setOrg(orgId, f.name);
      notify.ok("Organisation profile saved.");
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Organisation profile" icon={PAGE_ICON.orgProfile} description="Company details used across the workspace and on exported reports." />
      {!canAdmin && <Alert color="brand" variant="light" icon={<IconLock size={18} />} mb="lg">Only administrators can change these details.</Alert>}
      <ErrorAlert error={error || err} />
      {isLoading ? (
        <Skeleton h={320} radius="md" />
      ) : (
        <form onSubmit={submit}>
          <Grid gap={{ base: "sm", md: 40 }}>
            <Grid.Col span={{ base: 12, md: 4 }}>
              <Title order={2} fz={15}>Company details</Title>
              <Text fz="sm" c="dimmed" mt={6} maw={340}>The organisation name appears in the header for everyone in your workspace. The PCI contact is the person your acquirer and QSA deal with.</Text>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 8 }}>
              <Paper p="lg">
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg" verticalSpacing="md">
                  <TextInput label="Organisation name" required value={f.name ?? ""} onChange={set("name")} disabled={!canAdmin} style={{ gridColumn: "1 / -1" }} />
                  <TextInput label="Industry" value={f.industry ?? ""} onChange={set("industry")} disabled={!canAdmin} />
                  <TextInput label="PCI contact" value={f.contactName ?? ""} onChange={set("contactName")} disabled={!canAdmin} />
                  <TextInput label="Contact email" type="email" value={f.contactEmail ?? ""} onChange={set("contactEmail")} disabled={!canAdmin} />
                  <TextInput label="Phone" value={f.phone ?? ""} onChange={set("phone")} disabled={!canAdmin} />
                  <Textarea label="Address" value={f.address ?? ""} onChange={set("address")} disabled={!canAdmin} style={{ gridColumn: "1 / -1" }} />
                </SimpleGrid>
              </Paper>
            </Grid.Col>
          </Grid>
          {canAdmin && (
            <Group className="form-footer" justify="space-between" wrap="nowrap">
              <Text fz="sm" c={dirty ? "amber.8" : "dimmed"} fw={dirty ? 550 : 400}>{dirty ? "You have unsaved changes" : "All changes saved"}</Text>
              <Button type="submit" loading={busy} disabled={!dirty} leftSection={<IconDeviceFloppy size={16} />}>Save changes</Button>
            </Group>
          )}
        </form>
      )}
    </>
  );
}
