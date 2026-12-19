import {
  ActionIcon, Badge, Button, Card, createTheme, Menu, Modal, MultiSelect, NumberInput, Paper, PasswordInput,
  rem, Select, Table, Tabs, Textarea, TextInput, Tooltip, type MantineColorsTuple,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";

// Scopelight design tokens. Brand blue #1D4ED8 with slate neutrals; status colours
// pass #15803D, at risk #B45309, fail #B91C1C (shade 7 of each scale).
const brand: MantineColorsTuple = ["#eff6ff", "#dbeafe", "#bfdbfe", "#93c5fd", "#60a5fa", "#3b82f6", "#2563eb", "#1d4ed8", "#1e40af", "#1e3a8a"];
const gray: MantineColorsTuple = ["#f8fafc", "#f1f5f9", "#e2e8f0", "#cbd5e1", "#94a3b8", "#64748b", "#475569", "#334155", "#1e293b", "#0f172a"];
const dark: MantineColorsTuple = ["#dde3ec", "#b9c2d0", "#8d98ab", "#667287", "#3f4859", "#2d3545", "#232a38", "#1a202c", "#141924", "#0d1119"];
const green: MantineColorsTuple = ["#f0fdf4", "#dcfce7", "#bbf7d0", "#86efac", "#4ade80", "#22c55e", "#16a34a", "#15803d", "#166534", "#14532d"];
const amber: MantineColorsTuple = ["#fffbeb", "#fef3c7", "#fde68a", "#fcd34d", "#fbbf24", "#f59e0b", "#d97706", "#b45309", "#92400e", "#78350f"];
const red: MantineColorsTuple = ["#fef2f2", "#fee2e2", "#fecaca", "#fca5a5", "#f87171", "#ef4444", "#dc2626", "#b91c1c", "#991b1b", "#7f1d1d"];

const sans = "'Inter Variable', Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";

export const theme = createTheme({
  primaryColor: "brand",
  primaryShade: { light: 7, dark: 5 },
  colors: { brand, gray, dark, green, amber, red },
  fontFamily: sans,
  fontFamilyMonospace: "'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, monospace",
  headings: {
    fontFamily: sans,
    fontWeight: "650",
    sizes: {
      h1: { fontSize: rem(24), lineHeight: "1.25" },
      h2: { fontSize: rem(17), lineHeight: "1.3" },
      h3: { fontSize: rem(15), lineHeight: "1.35" },
      h4: { fontSize: rem(14), lineHeight: "1.4" },
    },
  },
  fontSizes: { xs: rem(12), sm: rem(13), md: rem(14), lg: rem(16), xl: rem(18) },
  lineHeights: { xs: "1.4", sm: "1.45", md: "1.5", lg: "1.55", xl: "1.6" },
  radius: { xs: rem(3), sm: rem(5), md: rem(7), lg: rem(10), xl: rem(14) },
  defaultRadius: "md",
  shadows: {
    xs: "0 1px 2px rgba(15, 23, 42, 0.05)",
    sm: "0 1px 2px rgba(15, 23, 42, 0.06), 0 1px 3px rgba(15, 23, 42, 0.08)",
    md: "0 4px 6px -1px rgba(15, 23, 42, 0.08), 0 2px 4px -2px rgba(15, 23, 42, 0.06)",
    lg: "0 10px 20px -6px rgba(15, 23, 42, 0.16), 0 4px 8px -4px rgba(15, 23, 42, 0.08)",
    xl: "0 24px 48px -12px rgba(15, 23, 42, 0.25)",
  },
  cursorType: "pointer",
  focusRing: "auto",
  respectReducedMotion: true,
  components: {
    Button: Button.extend({ defaultProps: { size: "sm" }, styles: { root: { fontWeight: 550 } } }),
    ActionIcon: ActionIcon.extend({ defaultProps: { variant: "subtle", color: "gray" } }),
    Badge: Badge.extend({
      defaultProps: { variant: "light", radius: "sm", size: "md" },
      styles: { root: { textTransform: "none", fontWeight: 600, letterSpacing: 0 } },
    }),
    Paper: Paper.extend({ defaultProps: { withBorder: true, radius: "md", shadow: "xs" } }),
    Card: Card.extend({ defaultProps: { withBorder: true, radius: "md", shadow: "xs" } }),
    TextInput: TextInput.extend({ defaultProps: { size: "sm" } }),
    PasswordInput: PasswordInput.extend({ defaultProps: { size: "sm" } }),
    Textarea: Textarea.extend({ defaultProps: { size: "sm", autosize: true, minRows: 3, maxRows: 10 } }),
    Select: Select.extend({ defaultProps: { size: "sm", allowDeselect: false, comboboxProps: { shadow: "md" } } }),
    MultiSelect: MultiSelect.extend({ defaultProps: { size: "sm", comboboxProps: { shadow: "md" } } }),
    NumberInput: NumberInput.extend({ defaultProps: { size: "sm" } }),
    DateInput: DateInput.extend({ defaultProps: { size: "sm", valueFormat: "MMM D, YYYY", clearable: true } }),
    Table: Table.extend({ defaultProps: { verticalSpacing: "sm", horizontalSpacing: "md", highlightOnHover: true } }),
    Tabs: Tabs.extend({ styles: { tab: { fontWeight: 550 } } }),
    Tooltip: Tooltip.extend({ defaultProps: { withArrow: true, openDelay: 250, fz: "xs" } }),
    Menu: Menu.extend({ defaultProps: { shadow: "lg", radius: "md", withinPortal: true } }),
    Modal: Modal.extend({ defaultProps: { radius: "lg", centered: true, overlayProps: { backgroundOpacity: 0.45, blur: 2 } } }),
  },
});

/** Score → status colour (90+ compliant, 60+ at risk, otherwise non-compliant). */
export const scoreColor = (s: number) => (s >= 90 ? "green" : s >= 60 ? "amber" : "red");
export const HEX = { brand: "#1d4ed8", green: "#15803d", amber: "#b45309", red: "#b91c1c", slate: "#64748b" };
