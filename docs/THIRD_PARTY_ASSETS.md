# Third-party assets and scripts

The app serves its own fonts, icons and libraries from its own origin. Nothing is hot-linked from a CDN, and CI fails the build if a Google Fonts, cdnjs, jsDelivr or unpkg URL appears in the web build.

## Scripts loaded from another origin
None. The browser contacts only the app's own origin and the Supabase project (`*.supabase.co`, for sign-in and data).

## Fonts and icons (bundled from npm)

| Asset | Package | License | Commercial use |
| --- | --- | --- | --- |
| Inter (variable) | `@fontsource-variable/inter` | SIL Open Font License 1.1 | Yes |
| Material Symbols Outlined | `material-symbols` | Apache License 2.0 | Yes |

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
