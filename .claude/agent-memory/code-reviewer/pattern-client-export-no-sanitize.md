---
name: pattern-client-export-no-sanitize
description: Client Excel (exceljs) / PNG (html2canvas) export writes user-controlled strings (names, position, shift names) into cells without formula-injection guard
metadata:
  type: feedback
---

Client-side export handlers (MonthlyScheduleClient.handleExportExcel) write user-controlled
strings (lastName/firstName, positionName, shiftTypeName) straight into Excel cells via
`ws.addRow([...])`. No CSV/formula-injection guard: a cell value starting with `= + - @`
is interpreted as a formula by Excel/LibreOffice on open.

**Why:** TaskFlow is multi-tenant; employee/shift names are user-editable free text. A malicious
org member could set a name like `=HYPERLINK(...)` or `=cmd|...` that fires when an admin opens
the exported xlsx.

**How to apply:** When reviewing any client export (exceljs/xlsx/CSV), check that text cells
are prefixed with `'` (or otherwise neutralized) when they begin with `= + - @ tab CR`.
exceljs does NOT do this automatically. PNG via html2canvas renders DOM only — no injection
vector, but check `useCORS`/tainted-canvas (cross-origin avatars would throw, currently caught).
The download pattern (writeBuffer→Blob→createObjectURL→revokeObjectURL) is correct;
PNG uses toDataURL (no object URL to revoke) which is fine.
