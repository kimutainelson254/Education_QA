---
version: 1.0
name: ELM-QA-Dashboard
description: Quality Assurance & Standards Department workspace for ELM International Schools — combining a crisp executive dashboard shell (deep navy `#1B1361`, warm gold `#C9A227`, leaf green `#8BBD42`, Literata serif headings, Public Sans body) with the preserved classic App B Teacher Observation Rubric (`#14284b` navy, `#c9a44a` gold, EB Garamond, DM Sans).

colors:
  brand-navy: "#1B1361"
  brand-navy-deep: "#130D4A"
  brand-gold: "#C9A227"
  brand-gold-tint: "#FDF8E7"
  brand-green: "#8BBD42"
  brand-green-tint: "#EEF6E2"
  canvas: "#F6F7FB"
  surface: "#FFFFFF"
  surface-subtle: "#FAFBFD"
  surface-muted: "#EEEDF7"
  border: "#E4E6F0"
  border-strong: "#D4D6E4"
  ink: "#18153A"
  ink-muted: "#55536B"
  status-green-bg: "#E8F6EE"
  status-green-fg: "#145A32"
  status-amber-bg: "#FFFBEB"
  status-amber-fg: "#92400E"
  status-red-bg: "#FDECEA"
  status-red-fg: "#B42318"
  appb-navy: "#14284b"
  appb-gold: "#c9a44a"
  appb-selection-bar: "#1a1a1a"

typography:
  display-font: "Literata, Georgia, serif"
  body-font: "Public Sans, system-ui, -apple-system, sans-serif"
  appb-display-font: "EB Garamond, Georgia, serif"
  appb-body-font: "DM Sans, sans-serif"
---

# ELM International Schools — QA Design Tokens

- **Operate mode** surfaces (records tables, filters, drawers, settings, analytics): white rounded-2xl cards on `#F6F7FB` canvas, `#1B1361` headings, `#C9A227` keyboard focus rings, `tabular-nums` for dates/scores/counts.
- **Classic App B Rubric** (`/observations` -> **New observation**): preserves the classic ELM letterhead (`#14284b` navy, `#c9a44a` gold bar, `#1a1a1a` campus/section/teacher bar, underlined metadata strip, boxed domain tables, aggregate bar) while adding accessible focus states, `dd/mm/yyyy` + time picker click-anywhere popups, inline validation, and responsive card stacking below `720px`.
