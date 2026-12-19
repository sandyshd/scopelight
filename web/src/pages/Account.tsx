import { useState, type FormEvent, type ReactNode } from "react";
import {
  Alert, Avatar, Badge, Box, Button, Center, Divider, Grid, Group, Paper, PasswordInput, SegmentedControl, Stack, Text, Title, useMantineColorScheme,
} from "@mantine/core";
import { IconCheck, IconDeviceDesktop, IconMoon, IconSun } from "@tabler/icons-react";
import { api, ROLE_LABEL } from "../api";
import { useAuth } from "../auth";
import { PAGE_ICON } from "../entityMeta";
import { ErrorAlert, initials, notify, PageHeader } from "../components/ui";

function Row({ title, help, children }: { title: string; help: string; children: ReactNode }) {
  return (
    <Grid gap={{ base: "sm", md: 40 }}>
      <Grid.Col span={{ base: 12, md: 4 }}>
        <Title order={2} fz={15}>{title}</Title>
        <Text fz="sm" c="dimmed" mt={6} maw={340}>{help}</Text>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 8 }}>{children}</Grid.Col>
    </Grid>
  );
}

const modeLabel = (icon: ReactNode, text: string) => (
  <Center style={{ gap: 8 }}>{icon}<span>{text}</span></Center>
);

export default function Account() {
  const { user, orgName } = useAuth();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [err, setErr] = useState<unknown>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setOk(false);
    setErr(null);
    if (f.next !== f.confirm) return setErr(new Error("The new passwords do not match."));
    setBusy(true);
    try {
      await api.post("/api/auth/change-password", { current: f.current, next: f.next });
      setOk(true);
      notify.ok("Password changed.");
      setF({ current: "", next: "", confirm: "" });
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="My account" icon={PAGE_ICON.account} description="Your profile, password and display preferences." />
      <Stack gap="xl">
        <Row title="Profile" help="Your name and role are set by your organisation's administrator.">
          <Paper p="lg">
            <Group gap="lg" wrap="nowrap">
              <Avatar size={56} radius="xl" color="brand">{initials(user!.name)}</Avatar>
              <Box style={{ minWidth: 0 }}>
                <Text fw={650} fz="lg">{user!.name}</Text>
                <Text fz="sm" c="dimmed" className="mono">{user!.email}</Text>
                <Group gap={8} mt={8}>
                  <Badge variant="light">{ROLE_LABEL[user!.role]}</Badge>
                  {orgName && <Badge variant="default" radius="sm">{orgName}</Badge>}
                </Group>
              </Box>
            </Group>
          </Paper>
        </Row>
        <Divider />
        <Row title="Password" help="Use at least 12 characters with letters and numbers. You stay signed in after changing it.">
          <Paper p="lg" component="form" onSubmit={submit} maw={520}>
            <Stack gap="md">
              <ErrorAlert error={err} />
              {ok && <Alert color="green" variant="light" icon={<IconCheck size={18} />}>Your password has been changed.</Alert>}
              <PasswordInput label="Current password" autoComplete="current-password" required value={f.current} onChange={(e) => setF({ ...f, current: e.currentTarget.value })} />
              <PasswordInput label="New password" autoComplete="new-password" required minLength={12} value={f.next} onChange={(e) => setF({ ...f, next: e.currentTarget.value })} />
              <PasswordInput
                label="Confirm new password"
                autoComplete="new-password"
                required
                value={f.confirm}
                onChange={(e) => setF({ ...f, confirm: e.currentTarget.value })}
                error={f.confirm && f.next !== f.confirm ? "Does not match the new password" : undefined}
              />
              <Group><Button type="submit" loading={busy}>Change password</Button></Group>
            </Stack>
          </Paper>
        </Row>
        <Divider />
        <Row title="Appearance" help="Choose how Scopelight looks on this device.">
          <Paper p="lg" maw={520}>
            <SegmentedControl
              fullWidth
              aria-label="Colour scheme"
              value={colorScheme}
              onChange={(v) => setColorScheme(v as "light" | "dark" | "auto")}
              data={[
                { value: "light", label: modeLabel(<IconSun size={15} />, "Light") },
                { value: "dark", label: modeLabel(<IconMoon size={15} />, "Dark") },
                { value: "auto", label: modeLabel(<IconDeviceDesktop size={15} />, "System") },
              ]}
            />
          </Paper>
        </Row>
        <Divider />
        <Row title="Session security" help="Controls that apply to every account, in line with PCI DSS requirement 8.">
          <Paper p="lg" maw={520}>
            <Stack gap={10}>
              {[
                "You are signed out after 15 minutes without activity.",
                "Accounts lock for 30 minutes after 10 failed sign-in attempts.",
                "Passwords are stored as salted bcrypt hashes, never in plain text.",
                "Every sign-in and change is written to the audit trail.",
              ].map((t) => (
                <Group key={t} gap="sm" wrap="nowrap" align="flex-start">
                  <IconCheck size={16} color="var(--mantine-color-green-7)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <Text fz="sm">{t}</Text>
                </Group>
              ))}
            </Stack>
          </Paper>
        </Row>
      </Stack>
    </>
  );
}
