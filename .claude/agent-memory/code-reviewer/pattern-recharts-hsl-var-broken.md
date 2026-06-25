---
name: pattern-recharts-hsl-var-broken
description: Recharts stroke/fill set to "hsl(var(--border))" renders as invalid/black — CSS var in raw SVG attr is not resolved the way Tailwind tokens are
metadata:
  type: project
---

In ScheduleReportClient.tsx the Recharts CartesianGrid/XAxis/YAxis use `stroke: "hsl(var(--border))"` and `fill: "hsl(var(--muted-foreground))"`. These are passed as raw SVG presentation values. CSS custom properties DO resolve inside inline SVG style/attr in modern browsers IF the var is defined as a bare HSL triplet (e.g. `--border: 240 5% 84%`). TaskFlow's globals.css tokens must be checked: if a token is stored as a full color (`hsl(...)`) rather than a triplet, `hsl(var(--border))` becomes `hsl(hsl(...))` = invalid.

**Why:** project convention forbids `bg-[hsl(...)]` arbitrary classes but Recharts can't take Tailwind classes, so inline hsl(var()) is the escape hatch — only valid when the token is a raw triplet.

**How to apply:** When reviewing Recharts/SVG chart code, verify the referenced CSS vars in globals.css are bare triplets, not wrapped colors. If wrapped, the chart axes/grid render with no/black color. Not flagged as a bug this round (token format not in scope) but worth confirming.
