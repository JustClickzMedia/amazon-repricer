# Third-party assets and scripts

The app serves its own fonts, icons and libraries from its own origin. Nothing is hot-linked from a CDN, and CI fails the build if a Google Fonts, cdnjs, jsDelivr or unpkg URL appears in the web build.

## Scripts loaded from another origin
None. The browser contacts only the app's own origin and the Supabase project (`*.supabase.co`, for sign-in and data).

## Fonts and icons (bundled from npm)

| Asset | Package | License | Commercial use |
| --- | --- | --- | --- |
| Inter (variable) | `@fontsource-variable/inter` | SIL Open Font License 1.1 | Yes |
| Material Symbols Outlined | `material-symbols` | Apache License 2.0 | Yes |

## Brand artwork (owner-supplied)
| Asset | Files | Source | Commercial use |
| --- | --- | --- | --- |
| RepriceRight logo (light and dark-lettering versions, tagline removed for small sizes) | `apps/web/public/brand/logo-*.png` | Supplied by the owner (Elliottz LLC), 2026-12-05 | Owner's own brand artwork. If it was made with an AI image tool or a designer, keep that tool's or contract's commercial-use terms on file. |
| RepriceRight icon (favicon, app icons) | `apps/web/public/favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `brand/mark-64.png` | Same | Same |

All brand files are self-hosted (no CDN). The dark-mode version only changes the navy lettering to light; the icon is unchanged.

## Main libraries

| Package | License | Use |
| --- | --- | --- |
| Angular, Angular Material, CDK | MIT | Web UI |
| `@supabase/supabase-js` | MIT | Auth and data access (browser) |
| `hono`, `@hono/node-server` | MIT | API server |
| `zod` | MIT | Env and input validation |
| Caddy (container base image) | Apache 2.0 | Static web server in the web container |

## Images
None yet. Product images will come from Amazon's catalog data for the owner's own listings (displayed in-app only, not redistributed).
