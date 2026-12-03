<script lang="ts">
	import AppHeader from '#lib/components/app/AppHeader.svelte';
</script>

<svelte:head><title>Kebijakan Privasi · Sedulur</title></svelte:head>
<AppHeader />
<main class="mx-auto w-full max-w-5xl p-4 sm:p-6">
	<div class="prose max-w-prose dark:prose-invert">
		<h1>Kebijakan Privasi</h1>
		<p>Terakhir diperbarui: 3 Desember 2026.</p>
		<p>Sedulur adalah aplikasi silsilah keluarga. Prinsip utamanya: <strong>data silsilah Anda tidak disimpan di server kami</strong>.</p>
		<h2>Data yang disimpan</h2>
		<ul>
			<li><strong>Di Google Drive Anda:</strong> data silsilah (orang, hubungan, tempat, peristiwa, foto) disimpan sebagai file JSON dan gambar di folder <code>Sedulur</code> pada Google Drive milik Anda.</li>
			<li><strong>Di perangkat Anda:</strong> salinan data disimpan di penyimpanan browser (IndexedDB) supaya aplikasi cepat dan bisa dipakai offline.</li>
			<li><strong>Di server kami:</strong> tidak ada data silsilah. Server hanya menukar kode login Google menjadi token akses. Refresh token disimpan terenkripsi di cookie browser Anda, bukan di database kami.</li>
		</ul>
		<h2>Akses Google</h2>
		<p>Sedulur meminta izin <code>drive.file</code>, yang hanya memberi akses ke file yang dibuat oleh Sedulur atau yang Anda pilih sendiri. Sedulur tidak bisa melihat file lain di Drive Anda. Penggunaan data dari Google API mematuhi <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener">Google API Services User Data Policy</a>, termasuk ketentuan Limited Use.</p>
		<h2>Pencarian lokasi</h2>
		<p>Saat Anda mencari alamat atau memasang pin, teks pencarian/koordinat dikirim melalui server kami ke layanan OpenStreetMap (Photon dan Nominatim). Hasilnya disimpan sementara di cache tanpa identitas Anda.</p>
		<h2>Berbagi</h2>
		<p>Silsilah hanya dibagikan ke orang yang Anda undang lewat izin Google Drive. Anda bisa mencabut akses kapan saja.</p>
		<h2>Menghapus data</h2>
		<p>Hapus folder <code>Sedulur</code> di Google Drive untuk menghapus data, lalu cabut akses aplikasi di <a href="https://myaccount.google.com/connections" rel="noopener">pengaturan akun Google</a>. Data lokal bisa dihapus dari menu pengaturan pohon atau dengan menghapus data situs di browser.</p>
	</div>
</main>
