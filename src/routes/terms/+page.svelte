<script lang="ts">
	import AppHeader from '#lib/components/app/AppHeader.svelte';
</script>

<svelte:head><title>Ketentuan Layanan · Sedulur</title></svelte:head>
<AppHeader />
<main class="mx-auto w-full max-w-5xl p-4 sm:p-6">
	<div class="prose max-w-prose dark:prose-invert">
		<h1>Ketentuan Layanan</h1>
		<p>Terakhir diperbarui: 3 Desember 2026.</p>
		<ol>
			<li>Sedulur disediakan apa adanya, tanpa jaminan. Untuk sinkronisasi cloud, data disimpan di infrastruktur Cloudflare kami; Anda tetap disarankan melakukan ekspor berkala sebagai cadangan pribadi.</li>
			<li>Gunakan Sedulur hanya untuk mencatat data keluarga yang Anda berhak catat. Hormati privasi anggota keluarga yang masih hidup dan hanya undang pihak yang berwenang.</li>
			<li>Istilah kekerabatan daerah yang ditampilkan bersifat bantuan dan bisa berbeda antar keluarga atau wilayah.</li>
			<li>Kami dapat mengubah atau menghentikan layanan sewaktu-waktu. Anda dapat mengekspor data Anda dalam format terbuka (JSON dan GEDCOM 7) kapan saja agar tetap dapat digunakan tanpa aplikasi ini.</li>
			<li>Aplikasi ini merupakan versi modifikasi dari <a href="https://github.com/Solusi-Koding/sedulur" target="_blank" rel="noopener">Solusi-Koding/sedulur</a> dan dirilis di bawah lisensi <strong>AGPL-3.0-or-later</strong>. Kode sumber versi modifikasi tersedia di <a href="https://github.com/mknNugroho/sedulur" target="_blank" rel="noopener">github.com/mknNugroho/sedulur</a>.</li>
		</ol>
	</div>
</main>
