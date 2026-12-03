import { auth } from '#lib/stores/auth.svelte.js';

type PickerGlobal = {
	picker: {
		DocsView: new (viewId?: string) => { setIncludeFolders(b: boolean): unknown; setSelectFolderEnabled(b: boolean): unknown; setMimeTypes(s: string): unknown; setOwnedByMe?(b: boolean): unknown };
		PickerBuilder: new () => PickerBuilder;
		ViewId: { FOLDERS: string; DOCS: string };
		Action: { PICKED: string; CANCEL: string };
		Feature: { NAV_HIDDEN: string; SUPPORT_DRIVES: string };
	};
};
type PickerBuilder = {
	addView(v: unknown): PickerBuilder;
	setOAuthToken(t: string): PickerBuilder;
	setDeveloperKey(k: string): PickerBuilder;
	setAppId(id: string): PickerBuilder;
	setTitle(t: string): PickerBuilder;
	enableFeature(f: string): PickerBuilder;
	setCallback(cb: (d: { action: string; docs?: { id: string }[] }) => void): PickerBuilder;
	build(): { setVisible(v: boolean): void };
};

let loading: Promise<void> | null = null;

function loadScript(): Promise<void> {
	loading ??= new Promise((resolve, reject) => {
		const s = document.createElement('script');
		s.src = 'https://apis.google.com/js/api.js';
		s.onload = () => (window as unknown as { gapi: { load(n: string, cb: () => void): void } }).gapi.load('picker', () => resolve());
		s.onerror = reject;
		document.head.appendChild(s);
	});
	return loading;
}

export async function openPicker(title = 'Pilih folder silsilah'): Promise<string | null> {
	const { apiKey, appId } = auth.config;
	if (!apiKey || !appId) throw new Error('picker_not_configured');
	await loadScript();
	const token = await auth.getAccessToken();
	const g = (window as unknown as { google: PickerGlobal }).google;
	return new Promise((resolve) => {
		const view = new g.picker.DocsView(g.picker.ViewId.FOLDERS);
		view.setIncludeFolders(true);
		view.setSelectFolderEnabled(true);
		view.setMimeTypes('application/vnd.google-apps.folder');
		const picker = new g.picker.PickerBuilder()
			.addView(view)
			.setOAuthToken(token)
			.setDeveloperKey(apiKey)
			.setAppId(appId)
			.setTitle(title)
			.enableFeature(g.picker.Feature.SUPPORT_DRIVES)
			.setCallback((d) => {
				if (d.action === g.picker.Action.PICKED) resolve(d.docs?.[0]?.id ?? null);
				else if (d.action === g.picker.Action.CANCEL) resolve(null);
			})
			.build();
		picker.setVisible(true);
	});
}
