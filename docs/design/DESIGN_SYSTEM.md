---
name: "Repricer"
description: "Calm, airy, Apple-meets-Linear design system for an age-based Amazon FBA inventory and repricing workspace."
---

## Overview

Repricer is a calm, trustworthy financial workspace for a single Amazon FBA seller managing used books and retail/online-arbitrage inventory by age. The interface pairs Apple Settings clarity with Linear's crisp structural discipline: generous whitespace, quiet hairline borders, tabular numerals, and restrained semantic color used strictly to signal financial risk or action.

## Colors

The palette is built for sustained daytime reading on a cool-neutral `#F5F6F8` canvas with crisp `#FFFFFF` cards and `#E3E5EA` 1px borders. **Azure Blue** (`#0B57D0`) anchors primary actions and active navigation; **Danger Red** (`#C62828`) and **Soft Amber** (`#FFF4E5`) are reserved strictly for financial alerts and missing-cost warnings, always paired with icons and explicit text labels.

```yaml
colors:
  background: "#F5F6F8"
  on-background: "#191B23"
  surface: "#FFFFFF"
  on-surface: "#191B23"
  surface-container-low: "#F8F9FB"
  surface-container: "#EEF0F4"
  surface-container-high: "#E5E8EE"
  on-surface-variant: "#4F5461"
  outline: "#646A78"
  outline-variant: "#E3E5EA"
  primary: "#0B57D0"
  on-primary: "#FFFFFF"
  primary-container: "#E8F0FE"
  on-primary-container: "#0842A0"
  primary-border: "#A8C7FA"
  error: "#C62828"
  on-error: "#FFFFFF"
  error-container: "#FDECEC"
  on-error-container: "#8E1B1B"
  warning: "#8C4A00"
  on-warning: "#FFFFFF"
  warning-container: "#FFF4E5"
  on-warning-container: "#6E3200"
  warning-border: "#F3D3A8"
```

## Typography

All interface copy uses **Inter** for clean legibility at dense financial scales, with `tabular-nums` applied to all currency, unit counts, and day ranges so columns align vertically.

```yaml
typography:
  headline-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.25px
  metric-lg:
    fontFamily: "Inter"
    fontSize: 26px
    fontWeight: 600
    lineHeight: 32px
    letterSpacing: -0.5px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: -0.1px
  body-lg:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
```

## Layout & Spacing

Desktop-first responsive shell with a fixed `264px` left navigation sidebar (`#FFFFFF` with `1px` right border `#E3E5EA`), a slim translucent sticky top utility bar, and a centered main content area capped at `1400px` (`max-w-[1400px]`). On `390px` mobile viewports, the sidebar collapses behind a drawer toggle in the top bar, and the 4-column KPI grid collapses to a single column (2 columns on tablet).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-base: 16px
  gutter-lg: 20px
  gutter-xl: 24px
  section: 32px
  page-margin: 32px
```

## Elevation & Depth

Hierarchy relies on tonal contrast (`#F5F6F8` canvas beneath `#FFFFFF` cards) and crisp `1px` `#E3E5EA` hairline borders rather than drop shadows. Only interactive overlays (such as the mobile navigation drawer) use a subtle ambient scrim. The top status bar uses a translucent surface (`bg-surface/85 backdrop-blur-md`) with a `1px` bottom hairline border.

## Shapes

Cards and primary containers use a `14px` corner radius (`rounded-lg`) for a calm, Apple-inspired softness. Material 3 buttons, status chips, and active sidebar pills use full pill rounding (`9999px`).

```yaml
rounded:
  sm: 6px
  DEFAULT: 10px
  md: 12px
  lg: 14px
  full: 9999px
```

## Motion & Micro-interaction

Interactions are immediate and understated. Hover and focus transitions resolve in `120ms` using `ease-out`; drawer open/close transitions use `220ms` deceleration. Focus rings are always visible (`2px` `#0B57D0` ring with `2px` offset) to meet WCAG 2.2 AA keyboard navigation standards.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

Copy is direct, plain-spoken, and calm—built for an operator checking capital and inventory health, not a sales dashboard. Use sentence case for headings, labels, and chips. Pair every status color with an icon and clear text label. Format all currency with `$` and two decimal places (`$1,680.49`) and keep unit counts in integer tabular numerals.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
