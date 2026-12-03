import { auth, AuthError } from '#lib/stores/auth.svelte.js';

const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
export const FOLDER_MIME = 'application/vnd.google-apps.folder';

export type DriveFile = {
	id: string;
	name: string;
	mimeType: string;
	modifiedTime?: string;
	version?: string;
	size?: string;
	parents?: string[];
	ownedByMe?: boolean;
	owners?: { emailAddress: string; displayName?: string }[];
	capabilities?: { canEdit?: boolean; canAddChildren?: boolean; canShare?: boolean; canDelete?: boolean };
	appProperties?: Record<string, string>;
	webViewLink?: string;
};

export class DriveError extends Error {
	constructor(
		readonly status: number,
		message: string
	) {
		super(message);
	}
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function request(url: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
	const token = await auth.getAccessToken();
	const res = await fetch(url, { ...init, headers: { ...(init.headers ?? {}), authorization: `Bearer ${token}` } });
	if (res.ok) return res;
	if (res.status === 401 && attempt === 0) {
		auth.invalidateToken();
		return request(url, init, attempt + 1);
	}
	const retryable = res.status === 429 || res.status >= 500 || (res.status === 403 && /rateLimit|userRateLimit/i.test(await res.clone().text()));
	if (retryable && attempt < 5) {
		await sleep(Math.min(16_000, 500 * 2 ** attempt) + Math.random() * 300);
		return request(url, init, attempt + 1);
	}
	let msg = res.statusText;
	try {
		msg = ((await res.json()) as { error?: { message?: string } }).error?.message ?? msg;
	} catch {
		// keep statusText
	}
	if (res.status === 401) throw new AuthError(msg);
	throw new DriveError(res.status, msg);
}

const FILE_FIELDS = 'id,name,mimeType,modifiedTime,version,size,parents,ownedByMe,owners(emailAddress,displayName),capabilities(canEdit,canAddChildren,canShare,canDelete),appProperties,webViewLink';

function q(s: string) {
	return s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function getFile(id: string): Promise<DriveFile> {
	const res = await request(`${API}/files/${id}?fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`);
	return res.json();
}

export async function listFiles(query: string, fields = 'id,name,mimeType,modifiedTime,version,size'): Promise<DriveFile[]> {
	const out: DriveFile[] = [];
	let pageToken: string | undefined;
	do {
		const params = new URLSearchParams({
			q: query,
			fields: `nextPageToken,files(${fields})`,
			pageSize: '1000',
			spaces: 'drive',
			supportsAllDrives: 'true',
			includeItemsFromAllDrives: 'true'
		});
		if (pageToken) params.set('pageToken', pageToken);
		const res = await request(`${API}/files?${params}`);
		const body = (await res.json()) as { files: DriveFile[]; nextPageToken?: string };
		out.push(...body.files);
		pageToken = body.nextPageToken;
	} while (pageToken);
	return out;
}

export function listChildren(folderId: string, extra = ''): Promise<DriveFile[]> {
	return listFiles(`'${q(folderId)}' in parents and trashed = false${extra ? ` and ${extra}` : ''}`);
}

export async function findChild(folderId: string, name: string): Promise<DriveFile | undefined> {
	const files = await listChildren(folderId, `name = '${q(name)}'`);
	return files[0];
}

export async function createFolder(name: string, parentId?: string, appProperties?: Record<string, string>): Promise<DriveFile> {
	const res = await request(`${API}/files?fields=${encodeURIComponent(FILE_FIELDS)}&supportsAllDrives=true`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: parentId ? [parentId] : undefined, appProperties })
	});
	return res.json();
}

export async function ensureFolder(name: string, parentId: string): Promise<DriveFile> {
	const files = await listChildren(parentId, `name = '${q(name)}' and mimeType = '${FOLDER_MIME}'`);
	return files[0] ?? createFolder(name, parentId);
}

function multipart(metadata: object, body: Blob | string, mime: string): { body: Blob; boundary: string } {
	const boundary = `sedulur${Math.random().toString(36).slice(2)}`;
	const blob = new Blob(
		[
			`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
			`--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`,
			body,
			`\r\n--${boundary}--`
		],
		{ type: `multipart/related; boundary=${boundary}` }
	);
	return { body: blob, boundary };
}

export async function createFile(
	parentId: string,
	name: string,
	content: Blob | string,
	mime = 'application/json',
	appProperties?: Record<string, string>
): Promise<DriveFile> {
	const mp = multipart({ name, parents: [parentId], mimeType: mime, appProperties }, content, mime);
	const res = await request(`${UPLOAD}/files?uploadType=multipart&supportsAllDrives=true&fields=${encodeURIComponent(FILE_FIELDS)}`, {
		method: 'POST',
		headers: { 'content-type': `multipart/related; boundary=${mp.boundary}` },
		body: mp.body
	});
	return res.json();
}

export async function updateFile(id: string, content: Blob | string, mime = 'application/json'): Promise<DriveFile> {
	const res = await request(`${UPLOAD}/files/${id}?uploadType=media&supportsAllDrives=true&fields=${encodeURIComponent(FILE_FIELDS)}`, {
		method: 'PATCH',
		headers: { 'content-type': mime },
		body: content
	});
	return res.json();
}

export async function updateMetadata(id: string, metadata: Record<string, unknown>): Promise<DriveFile> {
	const res = await request(`${API}/files/${id}?supportsAllDrives=true&fields=${encodeURIComponent(FILE_FIELDS)}`, {
		method: 'PATCH',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(metadata)
	});
	return res.json();
}

export async function readText(id: string): Promise<string> {
	const res = await request(`${API}/files/${id}?alt=media&supportsAllDrives=true`);
	return res.text();
}

export async function readJson<T>(id: string): Promise<T> {
	return JSON.parse(await readText(id)) as T;
}

export async function readBlob(id: string): Promise<Blob> {
	const res = await request(`${API}/files/${id}?alt=media&supportsAllDrives=true`);
	return res.blob();
}

export async function deleteFile(id: string): Promise<void> {
	try {
		await request(`${API}/files/${id}?supportsAllDrives=true`, { method: 'DELETE' });
	} catch (e) {
		if (!(e instanceof DriveError && e.status === 404)) throw e;
	}
}

export type Permission = { id: string; type: string; role: string; emailAddress?: string; displayName?: string; photoLink?: string };

export async function listPermissions(fileId: string): Promise<Permission[]> {
	const res = await request(`${API}/files/${fileId}/permissions?supportsAllDrives=true&fields=permissions(id,type,role,emailAddress,displayName,photoLink)`);
	return ((await res.json()) as { permissions: Permission[] }).permissions;
}

export async function createPermission(fileId: string, email: string, role: 'writer' | 'reader' | 'commenter', message?: string, notify = true): Promise<Permission> {
	const params = new URLSearchParams({ supportsAllDrives: 'true', sendNotificationEmail: String(notify), fields: 'id,type,role,emailAddress,displayName' });
	if (notify && message) params.set('emailMessage', message);
	const res = await request(`${API}/files/${fileId}/permissions?${params}`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ type: 'user', role, emailAddress: email })
	});
	return res.json();
}

export async function deletePermission(fileId: string, permissionId: string): Promise<void> {
	await request(`${API}/files/${fileId}/permissions/${permissionId}?supportsAllDrives=true`, { method: 'DELETE' });
}

export async function about(): Promise<{ storageQuota: { limit?: string; usage: string } }> {
	const res = await request(`${API}/about?fields=storageQuota(limit,usage)`);
	return res.json();
}

export function folderIdFromLink(input: string): string | null {
	const s = input.trim();
	const m = /folders\/([A-Za-z0-9_-]{10,})/.exec(s) ?? /[?&]id=([A-Za-z0-9_-]{10,})/.exec(s);
	if (m) return m[1];
	return /^[A-Za-z0-9_-]{10,}$/.test(s) ? s : null;
}
