import { useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Avatar, Box, Button, Divider, Group, Paper, PasswordInput, Stack, Text, TextInput, ThemeIcon, Title, UnstyledButton } from "@mantine/core";
import { IconAlertCircle, IconChartDonut, IconClockHour4, IconCreditCard, IconHistory, IconListDetails } from "@tabler/icons-react";
import { useAuth } from "../auth";
import Logo from "../components/Logo";
import { initials } from "../components/ui";

const FEATURES = [
  { icon: IconCreditCard, title: "Scope every payment channel", text: "SAQ types, AOC expiry dates and the locations, processors and systems behind each channel." },
  { icon: IconListDetails, title: "Keep registers current", text: "Assets, risks, policies, projects and third parties, with Excel bulk upload and evidence on every record." },
  { icon: IconChartDonut, title: "See status at a glance", text: "Compliance scored across 12 areas, with gaps and deadlines flagged before your assessment." },
  { icon: IconHistory, title: "Prove who did what", text: "Every sign-in and change is recorded with the user, time and IP address." },
];

const DEMO = [
  { email: "merchant@barclays.demo", role: "Merchant admin", name: "Barclays admin" },
  { email: "analyst@barclays.demo", role: "Merchant user", name: "Barclays analyst" },
  { email: "qsa@auditco.demo", role: "Auditor (read only)", name: "Audit Co QSA" },
  { email: "admin@scopelight.demo", role: "Platform admin", name: "Scopelight admin" },
];

export default function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const pw = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const idle = sessionStorage.getItem("scopelight.idle");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      sessionStorage.removeItem("scopelight.idle");
      nav("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="signin">
      <aside className="signin-brand">
        <Logo inverted />
        <Box maw={540}>
          <Text fz="xs" fw={700} tt="uppercase" c="#93c5fd" style={{ letterSpacing: "0.08em" }}>PCI DSS v4.0.1 compliance management</Text>
          <Title order={1} c="white" fz={32} lh={1.2} mt="md" fw={700} style={{ letterSpacing: "-0.015em" }}>
            Run PCI DSS compliance for every payment channel, asset and supplier in one place.
          </Title>
          <Stack gap={22} mt={40}>
            {FEATURES.map(({ icon: I, title, text }) => (
              <Group key={title} align="flex-start" wrap="nowrap" gap="md">
                <ThemeIcon size={36} radius="md" style={{ background: "rgba(96, 165, 250, 0.14)", color: "#93c5fd", flexShrink: 0 }}>
                  <I size={19} stroke={1.7} />
                </ThemeIcon>
                <Box>
                  <Text c="white" fw={600} fz="sm">{title}</Text>
                  <Text c="#a5b4cf" fz="sm" mt={2}>{text}</Text>
                </Box>
              </Group>
            ))}
          </Stack>
        </Box>
        <Text fz="xs" c="#8193b2">Modernized from the PCI Compliance web application (2014–2016). All demo data is fictional.</Text>
      </aside>

      <Box component="main" style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: "48px 24px", background: "var(--mantine-color-body)" }}>
        <Stack w="100%" maw={400} gap="lg">
          <Box hiddenFrom="md" mb="sm"><Logo /></Box>
          <Box>
            <Title order={1} fz={24}>Sign in</Title>
            <Text c="dimmed" fz="sm" mt={6}>Use your work email and password to open your compliance workspace.</Text>
          </Box>
          {idle && (
            <Alert color="brand" variant="light" icon={<IconClockHour4 size={18} />}>You were signed out after 15 minutes of inactivity.</Alert>
          )}
          {error && (
            <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />} role="alert">{error}</Alert>
          )}
          <form onSubmit={submit} aria-label="Sign in">
            <Stack gap="md">
              <TextInput label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.currentTarget.value)} autoFocus size="md" />
              <PasswordInput ref={pw} label="Password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.currentTarget.value)} size="md" />
              <Button type="submit" fullWidth size="md" loading={busy} mt={4}>Sign in</Button>
            </Stack>
          </form>

          {import.meta.env.VITE_DEMO_HINT !== "off" && (
            <>
              <Divider label="Demo accounts" labelPosition="center" />
              <Paper p={0} shadow="none">
                {DEMO.map((d, i) => (
                  <UnstyledButton
                    key={d.email}
                    w="100%"
                    px="md"
                    py={10}
                    onClick={() => { setEmail(d.email); setError(null); pw.current?.focus(); }}
                    style={{ borderTop: i ? "1px solid var(--app-border)" : undefined }}
                    aria-label={`Use the ${d.role} demo account`}
                  >
                    <Group justify="space-between" wrap="nowrap">
                      <Group gap="sm" wrap="nowrap">
                        <Avatar size={30} radius="xl" color="brand" variant="light">{initials(d.name)}</Avatar>
                        <Box style={{ minWidth: 0 }}>
                          <Text fz="sm" fw={600}>{d.role}</Text>
                          <Text fz="xs" c="dimmed" className="mono" truncate>{d.email}</Text>
                        </Box>
                      </Group>
                      <Text fz="xs" fw={600} c="brand.7">Use</Text>
                    </Group>
                  </UnstyledButton>
                ))}
              </Paper>
              <Text fz="xs" c="dimmed" ta="center">Choose an account to fill in its email, then enter the demo password.</Text>
            </>
          )}
        </Stack>
      </Box>
    </div>
  );
}
