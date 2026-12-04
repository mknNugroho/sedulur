# Sedulur

[English](./README.md) · [Bahasa Indonesia](./README.id.md)

A family tree app (silsilah keluarga) with offline-first local storage and cloud sync. Record people, life events, photos, domiciles, and places such as birthplaces, homes, and graves; search the whole family instantly; and see what any two relatives call each other in Indonesian, Javanese, Sundanese, Minangkabau, Batak Toba, or English.

Based on the original **Sedulur** source code by **Solusi Koding**: [github.com/Solusi-Koding/sedulur](https://github.com/Solusi-Koding/sedulur) ([sedulur.solusikoding.com](https://sedulur.solusikoding.com)).

[![SvelteKit](https://img.shields.io/badge/SvelteKit-Svelte_5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers_%2B_D1_%2B_R2-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![IndexedDB](https://img.shields.io/badge/IndexedDB-Dexie-1E88E5)](https://dexie.org)
[![MapLibre](https://img.shields.io/badge/MapLibre_GL-OpenFreeMap-396CB2?logo=maplibre&logoColor=white)](https://maplibre.org)
[![PWA](https://img.shields.io/badge/PWA-offline_first-5A0FC8?logo=pwa&logoColor=white)](#)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)

![Sedulur tree view: three generations of the example family with the focus person highlighted](./docs/media/tree.webp)

---

## Features

### Local-first & cloud-synced

- **Local-first:** every edit is saved to the device at once (IndexedDB) and synced in the background to **Cloudflare D1** (structured ops & tree metadata) and **Cloudflare R2** (photos/media). Works offline and installs as an app (PWA).
- **Flexible sign-in:** sign in with **Google OAuth (PKCE)** or **WhatsApp OTP** (with optional user approval & admin panel).
- **Export any time** as GEDCOM 7 or JSON. Import from GEDCOM or a CSV template for families who kept a spreadsheet.

### Easy to fill in

- **Add relatives from any person:** father, mother, spouse, child, sibling, plus marriage/divorce details.
- **Fuzzy dates** in plain text: `1945`, `Mei 1945`, `sekitar 1950`, `17-08-1945`.
- **Domicile & home address:** record each member's domicile city, full home address, and contacts with a one-tap **Chat WhatsApp** button.
- **Places & coordinates:** search via OpenStreetMap, pick a pin on the map, use GPS, or paste `latitude, longitude` directly (auto-splits into both fields).
- **Life events:** add and edit life events per person or family.
- **Photos** are resized and compressed in the browser before upload to R2.

### Easy to read

- **Interactive tree** with pan and zoom: focus on any person or isolate a branch, switch between top-down and left-right layouts, show domicile/dates on cards, and print.
- **Instant, typo-tolerant search** that understands old Indonesian spelling (`oe/u`, `dj/j`, `tj/c`), honorifics (H., Hj., Raden, Mbah), and Muhammad/Moh./M.
- **Relationship calculator:** pick two people to see the highlighted path between them and the kinship terms (pakde, bulik, sepupu, mindoan, uwa, etek, namboru…).
- **Unlinked members filter:** quickly find people who do not yet have parent/spouse/child links.
- **Domicile distribution:** summary of member counts per city/area, clickable to filter the people list.
- **Map & searchable place list:** filter pins by kind (graves, homes, birthplaces, mosques, etc.), search inside the places drawer, and open directions for ziarah.
- **Dates in three calendars:** Gregorian, Hijri (Umm al-Qura), and Javanese (weton, pasaran, neptu). Upcoming birthdays, weton, and haul in one list.
- **Timeline** of family events by year.

### Built for families

- **Invite members** by Google email or WhatsApp number (`08…` / `+62…`), or generate **family invite codes** with configurable role (`reader` / `writer`) and live `hh:mm:ss` expiry countdown.
- **Public read-only shares** (`/s/<token>`) with optional access code, privacy toggles (hide private people / living details), and guest edit suggestions.
- **Suggestions inbox:** readers and guests propose edits, and editors/owners approve or reject them.
- **Bahasa Indonesia and English,** light and dark mode, and a layout made for small Android phones.

<p>
  <img src="./docs/media/map.webp" alt="Map of family places across Sumatra and Java with filters for home, birthplace, grave, and more" width="68%">
  <img src="./docs/media/home.webp" alt="Sedulur on a phone: the home screen of the example tree" width="28%">
</p>

## How it works

```
Browser (SvelteKit SPA, PWA)
 ├─ IndexedDB (Dexie)      source of truth on the device, works offline
 ├─ MiniSearch             in-memory search index
 └─ Sync engine ────────── /api/trees/* (HLC field-level merge)
        │
        ▼
Cloudflare Workers
 ├─ D1 Database            users, permissions, tree ops, invites, shares, suggestions
 ├─ R2 Bucket              compressed family & place photos
 ├─ /auth/* & /api/auth/wa Google OAuth (PKCE) & WhatsApp OTP
 └─ /api/geo/*             Photon / Nominatim geocoding, cached
```

Each device records edits as field-level operations merged with a hybrid logical clock (HLC), so relatives can edit the same tree concurrently without overwriting each other.

## Self-hosting

Requirements: Node 24 with pnpm, and a Cloudflare account (Workers, D1, R2) for deployment.

```sh
pnpm install
cp .dev.vars.example .dev.vars   # fill in the values below
pnpm dev
```

Without cloud credentials the app still runs locally with on-device data and the example tree.

### Environment variables & bindings

| Variable / Binding     | Value / Purpose                                                |
| ---------------------- | -------------------------------------------------------------- |
| `DB` (D1)              | Cloudflare D1 database binding (configured in `wrangler.jsonc`) |
| `MEDIA` (R2)           | Cloudflare R2 bucket binding for photos (`sedulur-media`)      |
| `SESSION_SECRET`       | 32+ random characters: `openssl rand -base64 32`               |
| `GOOGLE_CLIENT_ID`     | Google OAuth client ID (optional, for Google sign-in)          |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret (optional, for Google sign-in)      |
| `WA_GATEWAY_URL`       | WhatsApp gateway endpoint (optional, for WA OTP & alerts)      |
| `WA_GATEWAY_TOKEN`     | WhatsApp gateway bearer token                                  |
| `SUPERADMIN_EMAIL`     | Initial superadmin email for user approval & admin panel       |

### Deploy to Cloudflare Workers

Update `account_id`, D1 `database_id`, and R2 `bucket_name` in `wrangler.jsonc`, then:

```sh
pnpm wrangler d1 migrations apply DB --remote
pnpm build
pnpm wrangler deploy
```

## Development

```sh
pnpm check          # types and Svelte
pnpm test:unit      # Vitest: dates, names, kinship, GEDCOM, sync ops
pnpm test:e2e       # Playwright at 360 px and 320 px wide
```

## Contributing

Pull requests and bug reports are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) first. Report security issues privately as described in [SECURITY.md](./SECURITY.md).

## Disclaimer

Keep your tree backed up by exporting a GEDCOM or JSON file regularly. Kinship terms vary between regions and families; treat them as a guide.

## License & Source

Copyright (C) 2026 Solusi Koding

Original source code: [github.com/Solusi-Koding/sedulur](https://github.com/Solusi-Koding/sedulur)

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See [LICENSE](./LICENSE).

If you run a modified version as a network service, the AGPL requires you to offer its source code to the users of that service.

## Original Author & Contact

Built originally by [@rizalahmaddd](https://github.com/rizalahmaddd) — Solusi Koding:

- WhatsApp: [+62 857-7777-5477](https://wa.me/6285777775477)
- Website: [solusikoding.com](https://solusikoding.com)
