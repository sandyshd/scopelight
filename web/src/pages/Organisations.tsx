import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActionIcon, Alert, Avatar, Badge, Box, Button, Divider, Group, Menu, Modal, Paper, PasswordInput, SimpleGrid, Skeleton, Stack, Table, Text, TextInput,
} from "@mantine/core";
import { IconArrowRight, IconBuildingCommunity, IconDots, IconInfoCircle, IconLock, IconPlus, IconPower } from "@tabler/icons-react";
import { api } from "../api";
import { useAuth } from "../auth";
import { PAGE_ICON } from "../entityMeta";
import { confirmAction, EmptyBlock, ErrorAlert, initials, notify, PageHeader } from "../components/ui";

interface Org {
  id: number; name: string; industry: string | null; contactName: string | null; contactEmail: string | null; active: boolean;
  _count: { users: number; assets: number; risks: number; paymentChannels: number };
}

function NewOrg({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ name: "", industry: "", contactName: "", contactEmail: "", adminName: "", adminEmail: "", adminPassword: "" });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { currentTarget: { value: string } }) => setF({ ...f, [k]: e.currentTarget.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.post("/api/admin/orgs", f);
      qc.invalidateQueries({ queryKey: ["orgs"] });
      notify.ok(`${f.name} is registered. ${f.adminName} can now sign in.`);
      onClose();
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal opened onClose={onClose} size="lg" title={<Text fw={650}>Register merchant organisation</Text>}>
      <form onSubmit={submit}>
        <Stack gap="md">
          <ErrorAlert error={err} />
          <TextInput label="Organisation name" required value={f.name} onChange={set("name")} data-autofocus />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Industry" placeholder="For example Retail" value={f.industry} onChange={set("industry")} />
            <TextInput label="PCI contact" value={f.contactName} onChange={set("contactName")} />
          </SimpleGrid>
          <TextInput label="Contact email" type="email" value={f.contactEmail} onChange={set("contactEmail")} />
          <Divider label="First merchant administrator" labelPosition="left" mt="xs" />
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput label="Name" required value={f.adminName} onChange={set("adminName")} />
            <TextInput label="Email" type="email" required value={f.adminEmail} onChange={set("adminEmail")} />
          </SimpleGrid>
          <PasswordInput
            label="Initial password"
            description="At least 12 characters, with letters and numbers"
            required
            minLength={12}
            autoComplete="new-password"
            value={f.adminPassword}
            onChange={set("adminPassword")}
          />
          <Group justify="flex-end" mt="xs">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={busy}>Register merchant</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

export default function Organisations() {
  const { user, setOrg, orgId } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const isPlatform = user!.role === "PLATFORM_ADMIN";
  const { data, error, isLoading } = useQuery({ queryKey: ["orgs"], queryFn: () => api.get<Org[]>("/api/admin/orgs"), enabled: isPlatform });

  if (!isPlatform)
    return (
      <>
        <PageHeader title="Merchant organisations" icon={PAGE_ICON.organisations} />
        <Alert color="brand" variant="light" icon={<IconLock size={18} />}>Only platform administrators can manage merchant organisations.</Alert>
      </>
    );

  const open = (o: Org) => {
    setOrg(o.id, o.name);
    nav("/");
  };
  const toggle = async (o: Org) => {
    try {
      await api.put(`/api/admin/orgs/${o.id}`, { active: !o.active });
      qc.invalidateQueries({ queryKey: ["orgs"] });
      notify.ok(`${o.name} is ${o.active ? "deactivated" : "reactivated"}.`);
    } catch (e) {
      notify.error(e);
    }
  };
  const totals = (data ?? []).reduce(
    (t, o) => ({ users: t.users + o._count.users, assets: t.assets + o._count.assets, risks: t.risks + o._count.risks }),
    { users: 0, assets: 0, risks: 0 },
  );

  return (
    <>
      <PageHeader
        title="Merchant organisations"
        icon={PAGE_ICON.organisations}
        description="Each merchant's data is isolated from every other merchant. Open an organisation to work in its registers and dashboard."
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>Register merchant</Button>}
      />
      {!orgId && (
        <Alert color="brand" variant="light" icon={<IconInfoCircle size={18} />} mb="lg">
          Choose a merchant organisation to open its compliance overview and registers.
        </Alert>
      )}
      <ErrorAlert error={error} />

      <SimpleGrid cols={{ base: 2, md: 4 }} mb="lg" spacing="lg">
        {[["Organisations", data?.length ?? 0], ["Users", totals.users], ["Assets tracked", totals.assets], ["Risks logged", totals.risks]].map(([l, v]) => (
          <Paper key={l} p="md">
            <Text fz="xs" c="dimmed" fw={500}>{l}</Text>
            <Text fz={24} fw={700} className="tabular" mt={2}>{v}</Text>
          </Paper>
        ))}
      </SimpleGrid>

      <Paper p={0} style={{ overflow: "hidden" }}>
        <Table.ScrollContainer minWidth={860}>
          <Table className="data-table" verticalSpacing={10}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Organisation</Table.Th><Table.Th>PCI contact</Table.Th>
                <Table.Th ta="right">Users</Table.Th><Table.Th ta="right">Channels</Table.Th><Table.Th ta="right">Assets</Table.Th><Table.Th ta="right">Risks</Table.Th>
                <Table.Th>Status</Table.Th><Table.Th w={150} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && [0, 1, 2].map((i) => <Table.Tr key={i}><Table.Td colSpan={8}><Skeleton h={30} /></Table.Td></Table.Tr>)}
              {data?.map((o) => (
                <Table.Tr key={o.id} data-selected={o.id === orgId || undefined}>
                  <Table.Td>
                    <Group gap="sm" wrap="nowrap">
                      <Avatar radius="md" size={34} color="brand" variant="light">{initials(o.name)}</Avatar>
                      <Box>
                        <Group gap={6}>
                          <Text fz="sm" fw={600}>{o.name}</Text>
                          {o.id === orgId && <Badge size="xs" variant="light" radius="sm">Open</Badge>}
                        </Group>
                        <Text fz="xs" c="dimmed">{o.industry ?? "Industry not set"}</Text>
                      </Box>
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Text fz="sm">{o.contactName ?? "—"}</Text>
                    {o.contactEmail && <Text fz="xs" c="dimmed" className="mono">{o.contactEmail}</Text>}
                  </Table.Td>
                  <Table.Td ta="right" className="tabular">{o._count.users}</Table.Td>
                  <Table.Td ta="right" className="tabular">{o._count.paymentChannels}</Table.Td>
                  <Table.Td ta="right" className="tabular">{o._count.assets}</Table.Td>
                  <Table.Td ta="right" className="tabular">{o._count.risks}</Table.Td>
                  <Table.Td>{o.active ? <Badge color="green">Active</Badge> : <Badge color="gray">Deactivated</Badge>}</Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Button size="xs" variant="light" rightSection={<IconArrowRight size={14} />} onClick={() => open(o)} disabled={!o.active}>Open</Button>
                      <Menu position="bottom-end">
                        <Menu.Target><ActionIcon aria-label={`Actions for ${o.name}`}><IconDots size={16} /></ActionIcon></Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            color={o.active ? "red" : undefined}
                            leftSection={<IconPower size={15} />}
                            onClick={() =>
                              o.active
                                ? confirmAction({
                                    title: `Deactivate ${o.name}?`,
                                    message: "Its users will no longer be able to sign in. Its data is kept and the organisation can be reactivated later.",
                                    confirm: "Deactivate",
                                    danger: true,
                                    onConfirm: () => toggle(o),
                                  })
                                : toggle(o)
                            }
                          >
                            {o.active ? "Deactivate" : "Reactivate"}
                          </Menu.Item>
                        </Menu.Dropdown>
                      </Menu>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        {data?.length === 0 && (
          <EmptyBlock
            icon={IconBuildingCommunity}
            title="No merchant organisations yet"
            description="Register the first merchant to start tracking its PCI DSS compliance."
            action={<Button leftSection={<IconPlus size={16} />} onClick={() => setAdding(true)}>Register merchant</Button>}
          />
        )}
      </Paper>
      {adding && <NewOrg onClose={() => setAdding(false)} />}
    </>
  );
}
