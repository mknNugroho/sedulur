# Sedulur

A family tree app (silsilah keluarga) that keeps your data in your own Google Drive. Record people, life events, photos, and places such as birthplaces, homes, and graves; search the whole family instantly; and see what any two relatives call each other in Indonesian, Javanese, Sundanese, Minangkabau, Batak Toba, or English.

Try it at **[sedulur.solusikoding.com](https://sedulur.solusikoding.com)**, no sign-in needed for the example tree.

[![SvelteKit](https://img.shields.io/badge/SvelteKit-Svelte_5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![Google Drive API](https://img.shields.io/badge/Google_Drive-drive.file-4285F4?logo=googledrive&logoColor=white)](https://developers.google.com/drive)
[![IndexedDB](https://img.shields.io/badge/IndexedDB-Dexie-1E88E5)](https://dexie.org)
[![MapLibre](https://img.shields.io/badge/MapLibre_GL-OpenFreeMap-396CB2?logo=maplibre&logoColor=white)](https://maplibre.org)
[![PWA](https://img.shields.io/badge/PWA-offline_first-5A0FC8?logo=pwa&logoColor=white)](#)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)

![Sedulur tree view: three generations of the example family with the focus person highlighted](./docs/media/tree.webp)

---

## Features

### Your data stays yours

- **Stored in your Google Drive,** in a `Sedulur` folder you can open, back up, and share like any other folder. The server never stores tree content.
- **Narrow scope:** only `drive.file` is requested, so the app sees the files it created and nothing else in your Drive.
- **Local-first:** every edit is saved to the device at once (IndexedDB) and synced to Drive in the background. Works offline and installs as an app (PWA).
- **Export any time** as GEDCOM or JSON. Import from GEDCOM or a CSV template for families who kept a spreadsheet.

### Easy to fill in

- **Add relatives from any person:** father, mother, spouse, child, sibling. Only a name is required.
- **Fuzzy dates** in plain text: `1945`, `Mei 1945`, `sekitar 1950`, `17-08-1945`.
- **Places** from OpenStreetMap search, a pin on the map, or your current GPS position, handy when recording a grave on site.
- **Photos** are resized and compressed in the browser before upload.

### Easy to read

- **Interactive tree** with pan and zoom: pick a focus person and how many generations to show, switch between top-down and left-right layouts, and print it.
- **Instant, typo-tolerant search** that understands old Indonesian spelling (`oe/u`, `dj/j`, `tj/c`), honorifics (H., Hj., Raden, Mbah), and Muhammad/Moh./M.
- **Relationship calculator:** pick two people to see the path between them and the kinship terms (pakde, bulik, sepupu, mindoan, uwa, etek, namboru…).
- **Map** of every pin, filterable by kind (graves, homes, birthplaces), with directions for ziarah.
- **Dates in three calendars:** Gregorian, Hijri (Umm al-Qura), and Javanese (weton, pasaran, neptu). Upcoming birthdays, weton, and haul in one list.
- **Timeline** of family events by year.

### Built for families

- **Share a tree** with relatives through normal Drive sharing, as editors or readers.
- **Suggestions:** readers propose edits, and editors approve or reject them from an inbox.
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
 └─ Sync engine ────────── Google Drive REST API ──► your Drive: /Sedulur/<tree>/
        │
        │ sign-in and small proxies only
        ▼
Cloudflare Worker
 ├─ /auth/*    Google OAuth (PKCE), refresh token sealed in an HttpOnly cookie
 ├─ /api/token short-lived access token for the browser
 └─ /api/geo/* Photon / Nominatim geocoding, cached
```

Each device appends its edits to its own change file in Drive and merges others' changes per field with a hybrid logical clock, so relatives can edit the same tree without overwriting each other.

## Self-hosting

Requirements: Node 24 with pnpm, and a Cloudflare account for deployment.

```sh
pnpm install
cp .dev.vars.example .dev.vars   # fill in the values below
pnpm dev
```

Without Google credentials the app still runs with on-device data and the example tree.

### Google Cloud setup

1. Create a project in Google Cloud and enable the **Google Drive API** and the **Google Picker API**.
2. Configure the OAuth consent screen with the scopes `drive.file`, `openid`, `email`, and `profile`.
3. Create an **OAuth client ID** of type _Web application_ with the redirect URI `https://<your-domain>/auth/callback` (and `http://localhost:5173/auth/callback` for development).
4. Create an **API key** restricted to the Picker API and your domains.

| Variable               | Value                                            |
| ---------------------- | ------------------------------------------------ |
| `GOOGLE_CLIENT_ID`     | OAuth client ID                                  |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret                              |
| `GOOGLE_APP_ID`        | Google Cloud project number, used by the Picker  |
| `GOOGLE_API_KEY`       | Browser API key for the Picker                   |
| `SESSION_SECRET`       | 32+ random characters: `openssl rand -base64 32` |

### Deploy to Cloudflare Workers

Change `account_id` and `routes` in `wrangler.jsonc` to your own, then:

```sh
for k in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_APP_ID GOOGLE_API_KEY SESSION_SECRET; do
  pnpm wrangler secret put $k
done
pnpm build
pnpm wrangler deploy
```

Everything fits the Cloudflare free tier: static assets are free, and the Worker only handles sign-in, token refresh, and geocoding.

## Development

```sh
pnpm check          # types and Svelte
pnpm test:unit      # Vitest: dates, names, kinship, GEDCOM, sync ops
pnpm test:e2e       # Playwright at 360 px and 320 px wide
```

## Contributing

Pull requests and bug reports are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) first. Report security issues privately as described in [SECURITY.md](./SECURITY.md).

## Disclaimer

This project is not affiliated with or endorsed by Google. Your Google Drive is the only copy of your synced tree, so keep it backed up and export a GEDCOM or JSON file now and then. Kinship terms vary between regions and families; treat them as a guide.

## License

Copyright (C) 2026 Solusi Koding

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. See [LICENSE](./LICENSE).

If you run a modified version as a network service, the AGPL requires you to offer its source code to the users of that service.

## Contact

Built by [@rizalahmaddd](https://github.com/rizalahmaddd). Need help or a custom setup?

- WhatsApp: [+62 857-7777-5477](https://wa.me/6285777775477)
- Website: [solusikoding.com](https://solusikoding.com)
