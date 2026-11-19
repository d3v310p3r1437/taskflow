/**
 * Recharts theme (THEME_TOKENS §4): CSS-variable color strings resolve in BOTH modes at paint time,
 * so charts need no useTheme()/mounted switch and never flash light colors in dark mode.
 */
import type { CSSProperties } from "react";

export const CHART_TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  color: "hsl(var(--popover-foreground))",
};
