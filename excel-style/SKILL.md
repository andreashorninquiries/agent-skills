---
name: excel-style
description: Andreas Horn's personal spreadsheet style for Excel trackers and dashboards. Use this skill EVERY time you create or restyle an .xlsx file for Andreas Horn — trackers, dashboards, reports, KPI sheets, monitors, or any spreadsheet deliverable — even if they don't mention style. Trigger on any phrase like "make me a spreadsheet", "build a tracker", "dashboard for X", "excel file", or when producing any xlsx output. Apply it on top of the standard xlsx skill workflow.
---

# Andreas Horn's Excel Style

Defines HOW spreadsheets for Andreas Horn must look and behave. Layers on top of the public `xlsx` skill (`~/.claude/skills/xlsx/SKILL.md`) — read that too for the openpyxl/recalc workflow. Where they conflict on style, THIS skill wins. Aim for **executive-grade Human in the Loop: IBM Plex restraint, one blue, dense with real numbers, never decorative and never sparse**.

## Priorities (in order)
1. **Working formulas, never hardcoded results.** Every KPI, total, delta, and table value is an Excel formula (SUMIFS/COUNTIFS) pulling from the Data tab. The workbook recalculates when data or filters change.
2. **Clear structure & navigation.** Multi-tab, predictable layout, frozen panes.
3. **Bold, refined visual design.** Monochromatic accent system, layered details (banner, cards, banded rows, data bars).
4. **Charts** that add insight — at least two on a dashboard, never filler.

> Reorder these priorities if your context demands it — a client-facing advisory or board deliverable ranks formula integrity and auditability above visual polish; a cohort, newsletter or launch tracker ranks charts higher.

## Workbook structure (always multi-tab)
- **Dashboard** — first tab, active on open. All summary views.
- **Data** — flat table, header row 1, one record per row. Include helper columns (Year, Month as text) that make SUMIFS clean.
- **Settings** — dropdown source lists, named parameters, chart helper tables (formula-driven, accent-headed), prior-period helper cells, accent hex reference. Hidden gridlines.
- NO instructions/legend tabs or explanatory text blocks. If a cell needs explanation, use a cell comment.
- **Raw** (only when the numbers come from an export: beehiiv, Stripe, Zoom, LinkedIn). Untouched CSV dump, hidden, Data references it. Never clean in place, so a re-export is a paste-over.

## Color system: one accent family per project
Pick ONE family matching the topic; use three shades plus support tones:

| Token | Role |
|---|---|
| **Dark** | banner fill, table header rows, primary chart series, big KPI numbers, section header text |
| **Mid** | KPI card top-strips, data bars, secondary chart series, section underlines |
| **Light** | filter cells, banner subtitle text |
| Card bg `F7F9FC` | KPI card body fill (adjust tint toward accent) |
| Band `EFF3F9` | alternating table rows (light accent tint) |
| Edge `C9D3E0` | card perimeter borders |
| Text `333333` | body text; label grey `7A8699` for card labels |

**Reference palettes** (replace with your own brand families if you have them — AH / HITL house family: **AI Blue `002D9C` / `0F62FE` / `D0E2FF`**, the IBM Carbon blue ramp. Use it unless the topic demands otherwise):
Teal `1D6F5E/4DA28E/CFE8E1` · Navy `1F3A5F/4A6FA5/D9E2EF` · Burgundy `6B1F2E/A04958/F0DCE0` · Forest `2D5A27/5E8C58/DDEAD9` · Plum `4A2E5C/7B5E8E/E5DCEC` · Amber `9A6A00/C99A2E/F4E8CC`.

**Default family when the topic gives no obvious cue:** AI Blue (`002D9C` dark / `0F62FE` mid / `D0E2FF` light). Card bg `F7F9FC`, band `EDF5FF`, edge `C6C6C6`, body text `161616`, label grey `6F6F6F`. AI Blue is the brand, so it carries the mid role and stays visible on every sheet.

Green `1F8A3B` / red `C0392B` (and Excel's Color10/Red in number formats) are reserved for positive/negative deltas regardless of accent. White background, **gridlines hidden on every sheet**, `zoomScale = 90` on the Dashboard.

## Dashboard layout (top to bottom)
1. **Banner** — rows 1-3 filled dark accent across the full grid width. Title in white bold 20pt, one-line subtitle beneath in light accent 10pt (e.g. "Human in the Loop · Cohort · Newsletter · Advisory"). Narrow spacer column A (width 2).
2. **Filter row** — tiny bold-caps labels (8pt) above data-validation dropdowns styled as light-accent cells with thin dark borders, centered bold text. Sources on Settings. Where it makes sense, include an **"All" option**: prepend "All" to the list and build criteria as `IF($D$6="All","*",$D$6)` inside SUMIFS (works for text columns).
3. **KPI cards** (4 by default, a 5th or 6th only when it earns its width) — light cards, NOT solid dark blocks. Anatomy per card (2 merged columns wide, spacer column between cards):
   - top strip: 4.5pt-high row filled mid accent
   - label row: bold 8pt grey-blue caps, centered
   - value row (height 30): bold 21pt dark accent, centered — always a formula
   - delta sub-line: bold 9pt, the vs-prior-period delta with the arrow number format below, or a context stat (e.g. `#,##0 "open"`)
   - thin `C9D3E0` perimeter border, `F7F9FC` body fill
   - card 1 is always the money (revenue, MRR, booked value), card 2 is always the one rate that decides the week (conversion, open rate, win rate, show rate). Vanity counts go right, never left.
4. **Section headers** — bold 11pt dark-accent caps text (e.g. "BREAKDOWN, TRENDS, PIPELINE") with a medium mid-accent bottom border spanning the content width. One before tables, one before charts.
5. **Comparison tables** side by side (see conventions).
6. **Charts** — two side by side: a combo column+line for the time trend (primary metric bars in dark, count/rate line in mid on a secondary axis with `crosses="max"`), and a horizontal bar for a categorical breakdown in mid accent. Chart source ranges are formula helper tables on Settings that respect the dashboard filters.

Freeze panes so banner + filters + KPI cards stay visible (e.g. `freeze_panes = "A13"`).

## Table conventions
- Header row: dark accent fill, white bold 10pt; first column left-aligned, numbers right-aligned.
- Columns: `<Dimension>` | `Sel Mo` | `Prior Mo` | `vs PM` (adapt period labels to context).
- **Delta number format** (no CF rules needed):
  `[Color10]0.0%"▲";[Red](0.0%)"▼"`
- **Banded rows**: alternate `EFF3F9` fill on data rows.
- **Data bars**: `DataBarRule(start_type="num", start_value=0, end_type="max", color=MID)` on the current-period column.
- **Totals row**: bold, thin dark top border + double dark bottom border, SUM formulas.
- First (label) column wider (~14.5) so nothing truncates; verify no `####` overflow anywhere.
- Numbers: `#,##0;(#,##0)`; percentages `0.0%`; negatives in parentheses, never minus signs; years as text.
- EUR is the default currency: `€#,##0;(€#,##0)`, no cents anywhere (cents only on an invoice, never on a dashboard). USD gets `$#,##0` and its own column, never a mixed one. Absolute units, not millions, until a figure passes 7 digits. Dates ISO `yyyy-mm-dd`. Subscriber and attendee counts are plain integers, no scaling.

## Data tab styling
- Dark accent header row, frozen; banded rows; amount columns in money format.
- Status-like columns get colored bold text per value (e.g. green `1F8A3B` for Paid / Won / Shipped / Sent, amber `9A6A00` for Open / Pipeline / Draft / Scheduled, red `C0392B` for Refunded / Lost / Churned / Bounced, grey `6F6F6F` for Cancelled).

## Formula rules
- Dashboard values aggregate from Data via SUMIFS/COUNTIFS keyed on the filter cells; prior period derived in a Settings helper cell (e.g. `=TEXT(VALUE(Dashboard!$B$6)-1,"0")`).
- Wrap any ratio in IFERROR(...,0) — prior periods can be zero.
- Parameters (seat price per tier, revenue target, day rate, VAT rate, EUR/USD rate, cohort start date) in named Settings cells, referenced, never inlined.
- After saving, ALWAYS run the xlsx skill's recalc script and fix every error. Zero #REF!/#DIV/0!/#VALUE!.
- Then render a visual check: convert to PDF with `soffice --headless --convert-to pdf` and `pdftoppm`, view the image, and fix truncated labels, overlapping axes, or layout collisions before delivering.

## Pet-peeve checklist (verify before delivering)
- [ ] No hardcoded calculated values — spot-check KPI cards and totals with data_only load
- [ ] Gridlines hidden on all sheets; zoom 90 on Dashboard
- [ ] Single accent family + green/red deltas only — no rainbow
- [ ] No instructions/legend/notes sheets
- [ ] Dashboard is first and active tab; filters actually change the numbers
- [ ] Recalc ran clean; visual render checked
- [ ] No truncated labels or #### overflow
- [ ] IBM Plex Sans on every cell (Plex Mono for figures in tables where alignment matters). No Calibri, no Aptos, ever
- [ ] No em dash or en dash in any label, header or comment. Comma, colon or period
- [ ] EUR without cents; no currency mixed inside one column
- [ ] Dates ISO `yyyy-mm-dd`, never US order
- [ ] No logo image pasted into the banner. The banner is type and blue, nothing else
- [ ] Sheet tab colors set to the dark accent, Dashboard tab first and selected on save
- [ ] File name `YYYY-MM-DD-<topic>.xlsx`, English throughout even when the client is German
