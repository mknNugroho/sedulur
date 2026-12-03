<script lang="ts">
	import { page } from '$app/state';
	import { useSidebar } from '#lib/components/ui/sidebar/index.js';

	const sidebar = useSidebar();
	$effect(() => {
		void page.url.pathname;
		if (sidebar.isMobile) sidebar.setOpenMobile(false);
	});
</script>
