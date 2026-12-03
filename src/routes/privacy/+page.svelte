<script lang="ts">
	import AppHeader from '#lib/components/app/AppHeader.svelte';
</script>

<svelte:head><title>Kebijakan Privasi · Sedulur</title></svelte:head>
<AppHeader />
<main class="mx-auto w-full max-w-5xl p-4 sm:p-6">
	<div class="prose max-w-prose dark:prose-invert">
		<h1>Kebijakan Privasi</h1>
		<p>Terakhir diperbarui: 3 Desember 2026.</p>
		<p>Sedulur adalah aplikasi silsilah keluarga berarsitektur <em>local-first</em>. Anda dapat menggunakan aplikasi secara lokal di perangkat Anda tanpa login, atau masuk menggunakan akun Google maupun nomor WhatsApp (OTP) setelah disetujui pengelola (superadmin) untuk menyinkronkan dan membagikan silsilah dengan kerabat.</p>
		<h2>Data yang disimpan</h2>
		<ul>
			<li><strong>Di perangkat Anda (IndexedDB):</strong> seluruh data silsilah disimpan secara lokal di browser Anda supaya aplikasi cepat dan tetap bisa dipakai secara offline.</li>
			<li><strong>Di server kami (Cloudflare D1 &amp; R2):</strong> jika Anda masuk dan menyinkronkan ke cloud, data akun (email, nomor WhatsApp tertaut, status persetujuan), data silsilah (orang, hubungan, tempat, peristiwa, usulan perubahan, anggota, kode undangan, tautan berbagi), dan riwayat pengiriman OTP disimpan di database Cloudflare D1, sedangkan foto disimpan di penyimpanan objek Cloudflare R2.</li>
			<li><strong>Sesi login:</strong> token sesi disimpan dalam keadaan terenkripsi (AES-256-GCM) di cookie <code>httpOnly</code> pada browser Anda, bukan dalam bentuk teks biasa.</li>
		</ul>
		<h2>Akses Google &amp; WhatsApp</h2>
		<p>Untuk login Google, Sedulur hanya meminta izin login dasar (<code>openid</code>, <code>email</code>, <code>profile</code>) dan <strong>tidak</strong> meminta akses ke file Google Drive Anda. Penggunaan data dari Google API mematuhi <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener">Google API Services User Data Policy</a>, termasuk ketentuan Limited Use. Untuk login WhatsApp, nomor Anda digunakan untuk mengirimkan kode OTP verifikasi.</p>
		<h2>Pencarian lokasi</h2>
		<p>Saat Anda mencari alamat atau memasang pin, teks pencarian/koordinat dikirim melalui server kami ke layanan OpenStreetMap (Photon dan Nominatim). Hasilnya disimpan sementara di cache tanpa identitas Anda.</p>
		<h2>Berbagi &amp; privasi</h2>
		<p>Silsilah hanya dapat diakses oleh pemilik dan anggota yang diundang (baik lewat email maupun kode undangan keluarga). Pemilik juga dapat membuat tautan berbagi publik hanya-baca (dengan opsi kode akses dan masa berlaku) yang secara otomatis menyembunyikan kontak pribadi, serta dapat menyembunyikan orang bertanda privat maupun tanggal lahir/biografi orang yang masih hidup.</p>
		<h2>Menghapus &amp; mengekspor data</h2>
		<p>Anda dapat mengekspor seluruh data silsilah kapan saja dalam format terbuka (JSON dan GEDCOM 7). Data lokal dapat dihapus dari pengaturan silsilah atau dengan menghapus data situs di browser, dan akses login Google dapat dicabut melalui <a href="https://myaccount.google.com/connections" rel="noopener">pengaturan akun Google</a>.</p>
	</div>
</main>
