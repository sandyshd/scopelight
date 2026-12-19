import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ActionIcon, Alert, Avatar, Badge, Box, Button, Group, Menu, Modal, Paper, PasswordInput, Select, SimpleGrid, Skeleton, Stack, Table, Text, TextInput, ThemeIcon, Tooltip,
} from "@mantine/core";
import { IconDots, IconKey, IconLock, IconLockOpen, IconPlus, IconShieldCheck, IconUserCheck, IconUserOff } from "@tabler/icons-react";
import { api, fmtDateTime, ROLE_LABEL, type User } from "../api";
import { useAuth } from "../auth";
import { PAGE_ICON } from "../entityMeta";
import { confirmAction, ErrorAlert, initials, notify, PageHeader, relativeTime } from "../components/ui";

interface U { id: number; email: string; name: string; role: User["role"]; active: boolean; lastLoginAt: string | null; lockedUntil: string | null }
const ROLES = ["MERCHANT_ADMIN", "MERCHANT_USER", "AUDITOR"] as const;
const ROLE_HELP: Record<(typeof ROLES)[number], { title: string; text: string; color: string }> = {
  MERCHANT_ADMIN: { title: "Merchant admin", text: "Manages users and the organisation profile, and can change and delete any record.", color: "brand" },
  MERCHANT_USER: { title: "Merchant user", text: "Adds and updates records, uploads evidence and imports spreadsheets.", color: "teal" },
  AUDITOR: { title: "Auditor", text: "Read-only access to every register, document and the audit trail. Intended for your QSA.", color: "violet" },
};
const PASSWORD_HINT = "At least 12 characters, with letters and numbers";

function UserModal({ target, onClose }: { target: U | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", email: "", role: "MERCHANT_USER", password: "" });
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (target) await api.put(`/api/admin/users/${target.id}`, { password: form.password });
      else await api.post("/api/admin/users", form);
      qc.invalidateQueries({ queryKey: ["users"] });
      notify.ok(target ? `Password reset for ${target.name}.` : `${form.name} can now sign in.`);
      onClose();
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal opened onClose={onClose} title={<Text fw={650}>{target ? `Reset password for ${target.name}` : "Add user"}</Text>} size="md">
      <form onSubmit={submit}>
        <Stack gap="md">
          <ErrorAlert error={err} />
          {!target && (
            <>
              <TextInput label="Full name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} data-autofocus />
              <TextInput label="Work email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.currentTarget.value })} />
              <Select
                label="Role"
                data={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
                value={form.role}
                onChange={(v) => setForm({ ...form, role: v ?? "MERCHANT_USER" })}
                description={ROLE_HELP[form.role as (typeof ROLES)[number]]?.text}
              />
            </>
          )}
          <PasswordInput
            label={target ? "New password" : "Initial password"}
            description={`${PASSWORD_HINT}. Share it securely; the user should change it after signing in.`}
            autoComplete="new-password"
            required
            minLength={12}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.currentTarget.value })}
            data-autofocus={target ? true : undefined}
          />
          <Group justify="flex-end" mt="xs">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={busy}>{target ? "Reset password" : "Add user"}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

export default function Users() {
  const { canAdmin, user: me, orgName } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState<null | "new" | U>(null);
  const { data, error, isLoading } = useQuery({ queryKey: ["users"], queryFn: () => api.get<U[]>("/api/admin/users"), enabled: canAdmin });

  if (!canAdmin)
    return (
      <>
        <PageHeader title="Users and access" icon={PAGE_ICON.users} />
        <Alert color="brand" variant="light" icon={<IconLock size={18} />}>Only administrators can manage users.</Alert>
      </>
    );

  const update = async (u: U, body: Record<string, unknown>, done: string) => {
    try {
      await api.put(`/api/admin/users/${u.id}`, body);
      qc.invalidateQueries({ queryKey: ["users"] });
      notify.ok(done);
    } catch (e) {
      notify.error(e);
    }
  };
  const active = data?.filter((u) => u.active).length ?? 0;
  const locked = data?.filter((u) => u.lockedUntil && new Date(u.lockedUntil) > new Date()).length ?? 0;

  return (
    <>
      <PageHeader
        title="Users and access"
        icon={PAGE_ICON.users}
        description={`People who can sign in to ${orgName ?? "this organisation"} and what each of them can do. Accounts lock for 30 minutes after 10 failed sign-ins.`}
        actions={<Button leftSection={<IconPlus size={16} />} onClick={() => setOpen("new")}>Add user</Button>}
      />
      <ErrorAlert error={error} />

      <Paper p={0} style={{ overflow: "hidden" }}>
        <Group px="md" py={12} gap="lg" style={{ borderBottom: "1px solid var(--app-border)" }}>
          <Text fz="sm"><Text span fw={650} className="tabular">{data?.length ?? 0}</Text> <Text span c="dimmed">users</Text></Text>
          <Text fz="sm"><Text span fw={650} className="tabular">{active}</Text> <Text span c="dimmed">active</Text></Text>
          {locked > 0 && <Text fz="sm" c="red.7"><Text span fw={650} className="tabular">{locked}</Text> locked</Text>}
        </Group>
        <Table.ScrollContainer minWidth={760}>
          <Table className="data-table" verticalSpacing={10}>
            <Table.Thead>
              <Table.Tr><Table.Th>User</Table.Th><Table.Th w={230}>Role</Table.Th><Table.Th>Status</Table.Th><Table.Th>Last sign-in</Table.Th><Table.Th w={52} /></Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {isLoading && [0, 1, 2].map((i) => <Table.Tr key={i}><Table.Td colSpan={5}><Skeleton h={28} /></Table.Td></Table.Tr>)}
              {data?.map((u) => {
                const isLocked = !!u.lockedUntil && new Date(u.lockedUntil) > new Date();
                const self = u.id === me!.id;
                return (
                  <Table.Tr key={u.id}>
                    <Table.Td>
                      <Group gap="sm" wrap="nowrap">
                        <Avatar radius="xl" size={34} color={u.active ? "brand" : "gray"}>{initials(u.name)}</Avatar>
                        <Box style={{ minWidth: 0 }}>
                          <Group gap={6}>
                            <Text fz="sm" fw={600}>{u.name}</Text>
                            {self && <Badge size="xs" variant="default" radius="sm">You</Badge>}
                          </Group>
                          <Text fz="xs" c="dimmed" className="mono">{u.email}</Text>
                        </Box>
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Tooltip label="You cannot change your own role" disabled={!self}>
                        <Box>
                          <Select
                            size="xs"
                            aria-label={`Role for ${u.name}`}
                            data={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
                            value={u.role}
                            disabled={self || u.role === "PLATFORM_ADMIN"}
                            onChange={(v) => v && v !== u.role && update(u, { role: v }, `${u.name} is now ${ROLE_LABEL[v as U["role"]].toLowerCase()}.`)}
                            w={200}
                          />
                        </Box>
                      </Tooltip>
                    </Table.Td>
                    <Table.Td>
                      {isLocked ? (
                        <Tooltip label={`Locked until ${fmtDateTime(u.lockedUntil)}`}><Badge color="red" leftSection={<IconLock size={11} />}>Locked</Badge></Tooltip>
                      ) : u.active ? (
                        <Badge color="green">Active</Badge>
                      ) : (
                        <Badge color="gray">Deactivated</Badge>
                      )}
                    </Table.Td>
                    <Table.Td>
                      {u.lastLoginAt ? (
                        <Tooltip label={fmtDateTime(u.lastLoginAt)}><Text fz="sm" w="fit-content">{relativeTime(u.lastLoginAt)}</Text></Tooltip>
                      ) : (
                        <Text fz="sm" c="dimmed">Never</Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Menu position="bottom-end">
                        <Menu.Target><ActionIcon aria-label={`Actions for ${u.name}`}><IconDots size={16} /></ActionIcon></Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item leftSection={<IconKey size={15} />} onClick={() => setOpen(u)}>Reset password</Menu.Item>
                          {isLocked && <Menu.Item leftSection={<IconLockOpen size={15} />} onClick={() => update(u, { unlock: true }, `${u.name} is unlocked.`)}>Unlock account</Menu.Item>}
                          {!self && (
                            <>
                              <Menu.Divider />
                              {u.active ? (
                                <Menu.Item
                                  color="red"
                                  leftSection={<IconUserOff size={15} />}
                                  onClick={() =>
                                    confirmAction({
                                      title: `Deactivate ${u.name}?`,
                                      message: "They will be signed out and cannot sign in until an administrator reactivates the account. Their history stays in the audit trail.",
                                      confirm: "Deactivate",
                                      danger: true,
                                      onConfirm: () => update(u, { active: false }, `${u.name} is deactivated.`),
                                    })
                                  }
                                >
                                  Deactivate
                                </Menu.Item>
                              ) : (
                                <Menu.Item leftSection={<IconUserCheck size={15} />} onClick={() => update(u, { active: true }, `${u.name} is reactivated.`)}>Reactivate</Menu.Item>
                              )}
                            </>
                          )}
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>

      <Text fz="sm" fw={650} mt="xl" mb="sm">What each role can do</Text>
      <SimpleGrid cols={{ base: 1, md: 3 }} spacing="lg">
        {ROLES.map((r) => (
          <Paper key={r} p="md">
            <Group gap="sm" mb={6}>
              <ThemeIcon variant="light" color={ROLE_HELP[r].color} size={28}><IconShieldCheck size={16} /></ThemeIcon>
              <Text fz="sm" fw={600}>{ROLE_HELP[r].title}</Text>
            </Group>
            <Text fz="sm" c="dimmed">{ROLE_HELP[r].text}</Text>
          </Paper>
        ))}
      </SimpleGrid>

      {open && <UserModal target={open === "new" ? null : open} onClose={() => setOpen(null)} />}
    </>
  );
}
