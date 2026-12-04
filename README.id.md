# Sedulur

[English](./README.md) · [Bahasa Indonesia](./README.id.md)

Aplikasi silsilah keluarga (*family tree*) dengan penyimpanan *offline-first* di perangkat dan sinkronisasi cloud. Catat anggota keluarga, peristiwa hidup, foto, domisili, serta lokasi penting seperti tempat lahir, rumah, dan makam; cari nama seluruh keluarga secara instan; dan lihat sebutan kekerabatan antar dua orang dalam Bahasa Indonesia, Jawa, Sunda, Minangkabau, Batak Toba, atau Inggris.

Berdasarkan source code asli **Sedulur** oleh **Solusi Koding**: [github.com/Solusi-Koding/sedulur](https://github.com/Solusi-Koding/sedulur) ([sedulur.solusikoding.com](https://sedulur.solusikoding.com)).

[![SvelteKit](https://img.shields.io/badge/SvelteKit-Svelte_5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers_%2B_D1_%2B_R2-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![IndexedDB](https://img.shields.io/badge/IndexedDB-Dexie-1E88E5)](https://dexie.org)
[![MapLibre](https://img.shields.io/badge/MapLibre_GL-OpenFreeMap-396CB2?logo=maplibre&logoColor=white)](https://maplibre.org)
[![PWA](https://img.shields.io/badge/PWA-offline_first-5A0FC8?logo=pwa&logoColor=white)](#)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)

![Tampilan pohon Sedulur: tiga generasi keluarga contoh dengan tokoh fokus yang disorot](./docs/media/tree.webp)

---

## Fitur Utama

### Local-first & tersinkronisasi ke cloud

- **Local-first:** setiap perubahan langsung tersimpan di perangkat (IndexedDB) dan disinkronkan di latar belakang ke **Cloudflare D1** (data terstruktur & metadata silsilah) serta **Cloudflare R2** (foto/media). Tetap berjalan saat offline dan bisa dipasang sebagai aplikasi (PWA).
- **Login fleksibel:** masuk menggunakan **Google OAuth (PKCE)** atau **OTP WhatsApp** (dengan opsi persetujuan akun & panel admin).
- **Ekspor kapan saja** ke format GEDCOM 7 atau JSON. Mendukung impor dari GEDCOM atau template CSV bagi keluarga yang sudah punya data spreadsheet.

### Mudah diisi

- **Tambah kerabat langsung dari profil:** ayah, ibu, pasangan, anak, saudara kandung, lengkap dengan detail pernikahan/perceraian.
- **Tanggal fleksibel (*fuzzy dates*):** cukup ketik `1945`, `Mei 1945`, `sekitar 1950`, atau `17-08-1945`.
- **Domisili & alamat rumah:** catat kota domisili, alamat rumah lengkap, dan kontak dengan tombol cepat **Chat WhatsApp**.
- **Tempat & koordinat:** cari lewat OpenStreetMap, pilih pin di peta, ambil posisi GPS, atau tempel langsung `latitude, longitude` (otomatis terpisah ke kedua kolom).
- **Peristiwa hidup:** tambah dan edit peristiwa hidup per individu maupun keluarga.
- **Foto** diperkecil dan dikompresi otomatis di browser sebelum diunggah ke R2.

### Mudah dibaca

- **Pohon interaktif** dengan geser (*pan*) dan perbesar (*zoom*): fokus pada satu tokoh atau tampilkan satu cabang saja, ubah tata letak atas-bawah atau kiri-kanan, tampilkan domisili/tahun di kartu, dan cetak.
- **Pencarian instan & toleran typo** yang mengenali ejaan lama (`oe/u`, `dj/j`, `tj/c`), gelar (H., Hj., Raden, Mbah), serta variasi Muhammad/Moh./M.
- **Kalkulator hubungan:** pilih dua orang untuk melihat jalur hubungannya yang disorot dan sebutan kekerabatannya (pakde, bulik, sepupu, mindoan, uwa, etek, namboru…).
- **Filter anggota belum terhubung:** temukan orang-orang yang belum memiliki tautan orang tua, pasangan, maupun anak.
- **Rekap sebaran domisili:** ringkasan jumlah anggota per kota/daerah yang bisa diklik untuk langsung memfilter daftar anggota.
- **Peta & pencarian daftar tempat:** filter pin berdasarkan kategori (makam, rumah, tempat lahir, masjid, dll.), cari tempat langsung di panel daftar tempat, dan buka navigasi arah untuk ziarah.
- **Tanggal dalam tiga kalender:** Masehi, Hijriah (Umm al-Qura), dan Jawa (weton, pasaran, neptu). Pengingat ulang tahun, weton, dan haul dalam satu daftar.
- **Linimasa (*timeline*)** peristiwa keluarga per tahun.

### Dirancang untuk keluarga besar

- **Undang anggota** lewat email Google atau nomor WhatsApp (`08…` / `+62…`), atau buat **kode undangan keluarga** dengan pilihan peran (`pembaca` / `editor`) dan hitung mundur masa berlaku `hh:mm:ss`.
- **Tautan publik baca-saja** (`/s/<token>`) dengan kode akses opsional, pengaturan privasi (sembunyikan anggota privat / detail yang masih hidup), dan usulan perubahan dari tamu.
- **Kotak masuk usulan:** pembaca dan tamu dapat mengusulkan perbaikan data, lalu editor/pemilik menyetujui atau menolaknya.
- **Bahasa Indonesia & Inggris,** mode terang dan gelap, serta tata letak ramah layar HP Android kecil.

<p>
  <img src="./docs/media/map.webp" alt="Peta lokasi keluarga di Sumatra dan Jawa dengan filter rumah, tempat lahir, makam, dan lainnya" width="68%">
  <img src="./docs/media/home.webp" alt="Sedulur di ponsel: layar beranda silsilah contoh" width="28%">
</p>

## Cara Kerja

```
Browser (SvelteKit SPA, PWA)
 ├─ IndexedDB (Dexie)      sumber data utama di perangkat, bekerja offline
 ├─ MiniSearch             indeks pencarian di memori
 └─ Sync engine ────────── /api/trees/* (penggabungan per field dengan HLC)
        │
        ▼
Cloudflare Workers
 ├─ D1 Database            pengguna, hak akses, op silsilah, undangan, share, usulan
 ├─ R2 Bucket              foto keluarga & foto tempat terkompresi
 ├─ /auth/* & /api/auth/wa Google OAuth (PKCE) & OTP WhatsApp
 └─ /api/geo/*             geocoding Photon / Nominatim dengan cache
```

Setiap perangkat mencatat perubahan sebagai operasi per *field* yang digabungkan menggunakan *Hybrid Logical Clock* (HLC), sehingga anggota keluarga bisa mengedit silsilah yang sama secara bersamaan tanpa saling menimpa.

## Self-hosting

Kebutuhan: Node 24 dengan pnpm, dan akun Cloudflare (Workers, D1, R2) untuk deployment.

```sh
pnpm install
cp .dev.vars.example .dev.vars   # isi variabel di bawah
pnpm dev
```

Tanpa kredensial cloud, aplikasi tetap berjalan secara lokal dengan data di perangkat dan silsilah contoh.

### Variabel lingkungan & binding

| Variabel / Binding     | Keterangan                                                     |
| ---------------------- | -------------------------------------------------------------- |
| `DB` (D1)              | Binding database Cloudflare D1 (diatur di `wrangler.jsonc`)    |
| `MEDIA` (R2)           | Binding bucket Cloudflare R2 untuk foto (`sedulur-media`)      |
| `SESSION_SECRET`       | Minimal 32 karakter acak: `openssl rand -base64 32`            |
| `GOOGLE_CLIENT_ID`     | Client ID Google OAuth (opsional, untuk login Google)          |
| `GOOGLE_CLIENT_SECRET` | Client Secret Google OAuth (opsional, untuk login Google)      |
| `WA_GATEWAY_URL`       | Endpoint gateway WhatsApp (opsional, untuk OTP WA & notifikasi)|
| `WA_GATEWAY_TOKEN`     | Bearer token gateway WhatsApp                                  |
| `SUPERADMIN_EMAIL`     | Email superadmin awal untuk persetujuan user & panel admin     |

### Deploy ke Cloudflare Workers

Sesuaikan `account_id`, `database_id` D1, dan `bucket_name` R2 di `wrangler.jsonc`, lalu jalankan:

```sh
pnpm wrangler d1 migrations apply DB --remote
pnpm build
pnpm wrangler deploy
```

## Pengembangan

```sh
pnpm check          # cek tipe & Svelte
pnpm test:unit      # Vitest: tanggal, nama, kekerabatan, GEDCOM, operasi sync
pnpm test:e2e       # Playwright pada lebar layar 360 px dan 320 px
```

## Kontribusi

Pull request dan laporan bug sangat diterima. Baca [CONTRIBUTING.md](./CONTRIBUTING.md) terlebih dahulu. Laporkan isu keamanan secara privat sesuai [SECURITY.md](./SECURITY.md).

## Penafian

Tetap cadangkan silsilah Anda secara berkala dengan mengekspor file GEDCOM atau JSON. Istilah kekerabatan bisa berbeda di tiap daerah dan keluarga; gunakan sebagai panduan.

## Lisensi & Sumber Asli

Copyright (C) 2026 Solusi Koding

Source code asli: [github.com/Solusi-Koding/sedulur](https://github.com/Solusi-Koding/sedulur)

Program ini adalah perangkat lunak bebas: Anda dapat mendistribusikannya kembali dan/atau memodifikasinya di bawah ketentuan GNU Affero General Public License yang diterbitkan oleh Free Software Foundation, baik versi 3 dari Lisensi, atau (sesuai pilihan Anda) versi yang lebih baru. Lihat [LICENSE](./LICENSE).

Jika Anda menjalankan versi modifikasi sebagai layanan jaringan (*network service*), AGPL mewajibkan Anda menyediakan source code-nya kepada pengguna layanan tersebut.

## Pembuat Asli & Kontak

Dibuat oleh [@rizalahmaddd](https://github.com/rizalahmaddd) — Solusi Koding:

- WhatsApp: [+62 857-7777-5477](https://wa.me/6285777775477)
- Website: [solusikoding.com](https://solusikoding.com)
