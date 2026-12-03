<script lang="ts">
	import AppHeader from '#lib/components/app/AppHeader.svelte';
</script>

<svelte:head><title>Kebijakan Privasi · Sedulur</title></svelte:head>
<AppHeader />
<main class="mx-auto w-full max-w-5xl p-4 sm:p-6">
	<div class="prose max-w-prose dark:prose-invert">
		<h1>Kebijakan Privasi</h1>
		<p>Terakhir diperbarui: 3 Desember 2026.</p>
		<p>Sedulur adalah aplikasi silsilah keluarga berarsitektur <em>local-first</em>. Anda dapat menggunakan aplikasi secara lokal di perangkat Anda tanpa login, atau masuk dengan akun Google untuk menyinkronkan dan membagikan silsilah dengan kerabat.</p>
		<h2>Data yang disimpan</h2>
		<ul>
			<li><strong>Di perangkat Anda (IndexedDB):</strong> seluruh data silsilah disimpan secara lokal di browser Anda supaya aplikasi cepat dan tetap bisa dipakai secara offline.</li>
			<li><strong>Di server kami (Cloudflare D1 &amp; R2):</strong> jika Anda masuk dengan Google dan memilih sinkronisasi cloud, data silsilah (orang, hubungan, tempat, peristiwa, saran edit, daftar anggota yang diundang) disimpan di database Cloudflare D1 dan foto disimpan di penyimpanan objek Cloudflare R2 agar dapat disinkronkan antar-perangkat dan diakses oleh kerabat yang Anda undang.</li>
			<li><strong>Sesi login:</strong> token sesi disimpan dalam keadaan terenkripsi (AES-256-GCM) di cookie <code>httpOnly</code> pada browser Anda, bukan dalam bentuk teks biasa.</li>
		</ul>
		<h2>Akses Google</h2>
		<p>Sedulur hanya meminta izin login dasar Google (<code>openid</code>, <code>email</code>, <code>profile</code>) untuk memverifikasi identitas dan alamat email Anda. Sedulur <strong>tidak</strong> meminta akses ke file Google Drive Anda. Penggunaan data dari Google API mematuhi <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener">Google API Services User Data Policy</a>, termasuk ketentuan Limited Use.</p>
		<h2>Pencarian lokasi</h2>
		<p>Saat Anda mencari alamat atau memasang pin, teks pencarian/koordinat dikirim melalui server kami ke layanan OpenStreetMap (Photon dan Nominatim). Hasilnya disimpan sementara di cache tanpa identitas Anda.</p>
		<h2>Berbagi</h2>
		<p>Silsilah hanya dapat diakses oleh pemilik dan alamat email yang Anda undang secara eksplisit (dengan peran editor atau pembaca). Pemilik silsilah dapat mencabut akses anggota kapan saja dari menu pengaturan.</p>
		<h2>Menghapus &amp; mengekspor data</h2>
		<p>Anda dapat mengekspor seluruh data silsilah kapan saja dalam format terbuka (JSON dan GEDCOM 7). Data lokal dapat dihapus dari pengaturan silsilah atau dengan menghapus data situs di browser, dan akses login Google dapat dicabut melalui <a href="https://myaccount.google.com/connections" rel="noopener">pengaturan akun Google</a>.</p>
	</div>
</main>
