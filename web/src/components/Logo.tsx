import { useId } from "react";
import { Group, Text } from "@mantine/core";

/** Scopelight mark: a lens (scope) with a check, on a blue tile lit from the top left. */
export function LogoMark({ size = 28 }: { size?: number }) {
  // Unique per instance: a gradient referenced from a hidden copy of the logo would not render.
  const id = `sl-tile-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b82f6" />
          <stop offset="1" stopColor="#1e40af" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8" fill={`url(#${id})`} />
      <circle cx="14.2" cy="14.2" r="7.4" fill="none" stroke="#fff" strokeWidth="2.6" />
      <path d="m19.7 19.7 5.2 5.2" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="m10.9 14.4 2.3 2.3 4.3-4.5" stroke="#fff" strokeWidth="2.3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <Group gap={9} wrap="nowrap">
      <LogoMark />
      <Text fw={700} fz={16} style={{ letterSpacing: "-0.01em", whiteSpace: "nowrap" }} c={inverted ? "white" : undefined}>
        Scope<Text span fw={700} inherit c={inverted ? "blue.3" : "brand.7"}>light</Text>
      </Text>
    </Group>
  );
}
