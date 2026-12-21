import { useEffect, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ActionIcon, AppShell, Avatar, Badge, Box, Burger, Divider, Group, Indicator, Kbd, Menu, NavLink, Popover,
  Progress, ScrollArea, Stack, Text, Tooltip, UnstyledButton, useComputedColorScheme, useMantineColorScheme,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { spotlight } from "@mantine/spotlight";
import {
  IconBell, IconBuilding, IconCheck, IconChevronDown, IconLogout, IconMoon, IconSearch, IconSelector, IconSun, IconUserCircle, type Icon,
} from "@tabler/icons-react";
import { ENTITIES } from "../../../shared/entities";
import { api, ROLE_LABEL } from "../api";
import { useAuth } from "../auth";
import { ENTITY_ICON, PAGE_ICON } from "../entityMeta";
import { scoreColor } from "../theme";
import { daysUntil } from "./ui";
import CommandPalette from "./CommandPalette";
import Logo from "./Logo";

const GROUPS = ["Scope", "Registers", "Assurance", "Organisation"] as const;

interface DashLite {
  overall: number;
  overallStatus: string;
  expiries: { what: string; register: string; id: number; date: string; overdue: boolean }[];
}

function NavItem({ to, label, icon: IconC, count, exact }: { to: string; label: string; icon: Icon; count?: number; exact?: boolean }) {
  const { pathname } = useLocation();
  const active = exact ? pathname === to : pathname === to || pathname.startsWith(to + "/");
  return (
    <NavLink
      component={Link}
      to={to}
      label={label}
      active={active}
      className="nav-link"
      variant="subtle"
      leftSection={<IconC size={17} stroke={1.7} className="nav-icon" />}
      rightSection={count !== undefined ? <span className="nav-count">{count}</span> : undefined}
      styles={{ root: { padding: "5px 10px" }, section: { marginInlineEnd: 10 } }}
    />
  );
}

function WorkspaceSwitcher() {
  const { user, orgId, orgName, setOrg } = useAuth();
  const nav = useNavigate();
  const isPlatform = user!.role === "PLATFORM_ADMIN";
  const { data: orgs } = useQuery({
    queryKey: ["orgs"],
    queryFn: () => api.get<{ id: number; name: string; active: boolean }[]>("/api/admin/orgs"),
    enabled: isPlatform,
  });
  const label = orgName || (isPlatform ? "Choose organisation" : "");
  const trigger = (
    <UnstyledButton
      px={10}
      h={34}
      style={{ borderRadius: 7, border: "1px solid var(--app-border)", display: "flex", alignItems: "center", gap: 8, maxWidth: 260 }}
      aria-label="Current organisation"
    >
      <IconBuilding size={16} stroke={1.7} color="var(--app-ink-soft)" />
      <Text fz="sm" fw={600} truncate>{label}</Text>
      {isPlatform && <IconSelector size={14} color="var(--app-ink-soft)" />}
    </UnstyledButton>
  );
  if (!isPlatform) return trigger;
  return (
    <Menu position="bottom-start" width={280}>
      <Menu.Target>{trigger}</Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>Merchant organisations</Menu.Label>
        {orgs?.filter((o) => o.active).map((o) => (
          <Menu.Item
            key={o.id}
            leftSection={<Avatar name={o.name} color="initials" size={22} radius="sm" />}
            rightSection={o.id === orgId ? <IconCheck size={14} /> : undefined}
            onClick={() => { setOrg(o.id, o.name); nav("/"); }}
          >
            {o.name}
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Item onClick={() => nav("/admin/organisations")}>Manage organisations</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

function Notices({ dash }: { dash?: DashLite }) {
  const nav = useNavigate();
  const items = dash?.expiries ?? [];
  const overdue = items.filter((i) => i.overdue).length;
  return (
    <Popover width={360} position="bottom-end" shadow="lg" radius="md">
      <Popover.Target>
        <Indicator disabled={!overdue} label={overdue} size={16} color="red" offset={5} styles={{ indicator: { fontSize: 10, fontWeight: 700 } }}>
          <ActionIcon size={36} aria-label={`Deadlines: ${overdue} past due`}>
            <IconBell size={19} stroke={1.7} />
          </ActionIcon>
        </Indicator>
      </Popover.Target>
      <Popover.Dropdown p={0}>
        <Group justify="space-between" px="md" py="sm">
          <Text fw={650} fz="sm">Deadlines</Text>
          <Badge color={overdue ? "red" : "gray"} variant="light">{overdue} past due</Badge>
        </Group>
        <Divider />
        <ScrollArea.Autosize mah={360}>
          {items.length === 0 && <Text c="dimmed" fz="sm" p="md">Nothing due in the next 60 days.</Text>}
          {items.map((x, i) => {
            const d = daysUntil(x.date);
            return (
              <UnstyledButton key={i} w="100%" px="md" py={10} onClick={() => nav(`/r/${x.register}/${x.id}`)} style={{ borderBottom: "1px solid var(--app-border)" }}>
                <Text fz="sm" lineClamp={2}>{x.what}</Text>
                <Text fz="xs" c={x.overdue ? "red.7" : "dimmed"} fw={x.overdue ? 600 : 400}>
                  {x.overdue ? `${Math.abs(d)} days past due` : d === 0 ? "Due today" : `Due in ${d} days`}
                </Text>
              </UnstyledButton>
            );
          })}
        </ScrollArea.Autosize>
      </Popover.Dropdown>
    </Popover>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme("light");
  return (
    <Menu position="bottom-end" width={240}>
      <Menu.Target>
        <UnstyledButton aria-label="Account menu" style={{ display: "flex", alignItems: "center", gap: 10, padding: "4px 6px", borderRadius: 8 }}>
          <Avatar name={user!.name} color="initials" size={32} radius="xl" />
          <Box visibleFrom="md" style={{ lineHeight: 1.2, textAlign: "left" }}>
            <Text fz="sm" fw={600}>{user!.name}</Text>
            <Text fz="xs" c="dimmed">{ROLE_LABEL[user!.role]}</Text>
          </Box>
          <IconChevronDown size={14} color="var(--app-ink-soft)" />
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Box px="sm" py={8}>
          <Text fz="sm" fw={600}>{user!.name}</Text>
          <Text fz="xs" c="dimmed" truncate>{user!.email}</Text>
        </Box>
        <Menu.Divider />
        <Menu.Item leftSection={<IconUserCircle size={16} />} onClick={() => nav("/account")}>My account</Menu.Item>
        <Menu.Item
          leftSection={scheme === "dark" ? <IconSun size={16} /> : <IconMoon size={16} />}
          onClick={() => setColorScheme(scheme === "dark" ? "light" : "dark")}
        >
          {scheme === "dark" ? "Light theme" : "Dark theme"}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item color="red" leftSection={<IconLogout size={16} />} onClick={() => logout().then(() => nav("/login"))}>Sign out</Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

export default function Layout({ children }: { children: ReactNode }) {
  const { user, orgId, canAdmin } = useAuth();
  const [opened, { toggle, close }] = useDisclosure(false);
  const { pathname } = useLocation();
  useEffect(close, [pathname, close]);
  const isPlatform = user!.role === "PLATFORM_ADMIN";

  const { data: counts } = useQuery({
    queryKey: ["counts", orgId],
    queryFn: () => api.get<Record<string, number>>("/api/entities/_counts"),
    enabled: !!orgId,
  });
  const { data: dash } = useQuery({ queryKey: ["dashboard"], queryFn: () => api.get<DashLite>("/api/dashboard"), enabled: !!orgId });

  return (
    <AppShell header={{ height: 60 }} navbar={{ width: 256, breakpoint: "sm", collapsed: { mobile: !opened } }} padding={0}>
      <AppShell.Header px="md" style={{ borderBottom: "1px solid var(--app-border)" }}>
        <Group h="100%" justify="space-between" wrap="nowrap" gap="md">
          <Group gap="md" wrap="nowrap" style={{ minWidth: 0 }}>
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Toggle navigation" />
            <Link to="/" style={{ textDecoration: "none", color: "inherit" }} aria-label="Scopelight home">
              <Logo />
            </Link>
            <Divider orientation="vertical" my={14} visibleFrom="sm" />
            <Box visibleFrom="sm"><WorkspaceSwitcher /></Box>
          </Group>
          {orgId && (
            <Box visibleFrom="md" style={{ flex: 1, display: "flex", justifyContent: "center" }}>
              <UnstyledButton className="search-trigger" onClick={() => spotlight.open()} aria-label="Search (Ctrl+K)">
                <IconSearch size={16} />
                <Text fz="sm" c="dimmed" style={{ flex: 1 }}>Search assets, risks, policies…</Text>
                <Group gap={4}><Kbd size="xs">Ctrl</Kbd><Kbd size="xs">K</Kbd></Group>
              </UnstyledButton>
            </Box>
          )}
          <Group gap={6} wrap="nowrap">
            {orgId && (
              <ActionIcon size={36} hiddenFrom="md" aria-label="Search" onClick={() => spotlight.open()}>
                <IconSearch size={19} stroke={1.7} />
              </ActionIcon>
            )}
            {orgId && <Notices dash={dash} />}
            <UserMenu />
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar style={{ background: "var(--app-nav-bg)", borderRight: "1px solid var(--app-border)" }}>
        <AppShell.Section hiddenFrom="sm" p="sm" pb={0}><WorkspaceSwitcher /></AppShell.Section>
        <AppShell.Section grow component={ScrollArea} px="sm" py="md">
          {orgId && (
            <Stack gap={2}>
              <NavItem to="/" exact label="Compliance overview" icon={PAGE_ICON.dashboard} />
              <NavItem to="/assessments" label="Assessments" icon={PAGE_ICON.assessments} />
              {GROUPS.map((g) => (
                <Box key={g} mt={14}>
                  <Text fz={11.5} fw={600} c="dimmed" px={10} mb={4}>{g}</Text>
                  <Stack gap={1}>
                    {ENTITIES.filter((e) => e.group === g).map((e) => (
                      <NavItem key={e.key} to={`/r/${e.key}`} label={e.plural} icon={ENTITY_ICON[e.key]} count={counts?.[e.key]} />
                    ))}
                  </Stack>
                </Box>
              ))}
            </Stack>
          )}
          <Box mt={orgId ? 14 : 0}>
            <Text fz={11.5} fw={600} c="dimmed" px={10} mb={4}>Administration</Text>
            <Stack gap={1}>
              {isPlatform && <NavItem to="/admin/organisations" label="Merchant organisations" icon={PAGE_ICON.organisations} />}
              {orgId && canAdmin && <NavItem to="/admin/profile" label="Organisation profile" icon={PAGE_ICON.orgProfile} />}
              {orgId && canAdmin && <NavItem to="/admin/users" label="Users and access" icon={PAGE_ICON.users} />}
              {orgId && user!.role !== "MERCHANT_USER" && <NavItem to="/admin/audit" label="Audit trail" icon={PAGE_ICON.audit} />}
            </Stack>
          </Box>
          <Text fz={11} c="dimmed" px={10} mt="lg">PCI DSS v4.0.1 · Scopelight 1.1</Text>
        </AppShell.Section>
        {dash && (
          <AppShell.Section px="md" py="sm" style={{ borderTop: "1px solid var(--app-border)" }}>
            <Tooltip label="Average across 12 compliance areas" position="top">
              <Box component={Link} to="/" style={{ textDecoration: "none", color: "inherit", display: "block" }}>
                <Group justify="space-between" mb={6}>
                  <Text fz="xs" c="dimmed" fw={500}>Overall compliance</Text>
                  <Text fz="xs" fw={700} className="tabular" c={`${scoreColor(dash.overall)}.7`}>{dash.overall}%</Text>
                </Group>
                <Progress value={dash.overall} color={scoreColor(dash.overall)} size={5} radius="xl" />
              </Box>
            </Tooltip>
          </AppShell.Section>
        )}
      </AppShell.Navbar>

      <AppShell.Main style={{ background: "var(--app-bg)" }}>
        <Box px={{ base: "md", md: 32 }} py={{ base: "md", md: 28 }} maw={1480} mx="auto">
          {children}
        </Box>
      </AppShell.Main>
      {orgId && <CommandPalette />}
    </AppShell>
  );
}
