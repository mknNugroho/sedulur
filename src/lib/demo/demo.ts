import { db } from '#lib/db/db.js';
import { commit } from '#lib/db/ops.js';
import { newId, upsert } from '#lib/db/plan.js';
import type { Change } from '#lib/db/ops.js';
import type { Family, FuzzyDate, LifeEvent, Media, Person, Place, Tree } from '#lib/model/types.js';
import { cacheMediaBlobs, preparePhoto } from '#lib/sync/media.js';

const DAY = 86_400_000;

function shifted(days: number): Date {
	return new Date(Date.now() + days * DAY);
}

// Day and month land `days` from today, so birthdays and anniversaries always show as upcoming.
function birthdayIn(days: number, year: number): FuzzyDate {
	const d = shifted(days);
	return { y: year, m: d.getMonth() + 1, d: d.getDate() };
}

function daysAgo(days: number): FuzzyDate {
	const d = shifted(-days);
	return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
}

// A Hijri year is ~354.37 days; dying this many Hijri years before (today + days) puts the haul `days` ahead.
function hijriYearsAgo(years: number, days: number): FuzzyDate {
	return daysAgo(Math.round(years * 354.367) - days);
}

const y = (year: number): FuzzyDate => ({ y: year });
const ymd = (year: number, m: number, d: number): FuzzyDate => ({ y: year, m, d });

type Scene = 'house' | 'mosque' | 'field';

function drawScene(scene: Scene): Promise<Blob> {
	const w = 960,
		h = 720;
	const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
	const g = c.getContext('2d')!;
	const sky = g.createLinearGradient(0, 0, 0, h);
	sky.addColorStop(0, '#e9dcc2');
	sky.addColorStop(1, '#c9b48d');
	g.fillStyle = sky;
	g.fillRect(0, 0, w, h);
	g.fillStyle = '#a8916a';
	g.beginPath();
	g.moveTo(0, 470);
	g.quadraticCurveTo(250, 380, 520, 450);
	g.quadraticCurveTo(760, 510, 960, 420);
	g.lineTo(960, 720);
	g.lineTo(0, 720);
	g.fill();
	g.fillStyle = '#7d6847';
	g.fillRect(0, 560, w, 160);

	if (scene === 'house') {
		g.fillStyle = '#5c4a32';
		g.beginPath();
		g.moveTo(250, 400);
		g.lineTo(380, 290);
		g.lineTo(580, 290);
		g.lineTo(710, 400);
		g.fill();
		g.fillStyle = '#8a7350';
		g.fillRect(290, 400, 380, 170);
		g.fillStyle = '#3f3222';
		g.fillRect(450, 460, 60, 110);
		g.fillRect(330, 440, 70, 60);
		g.fillRect(560, 440, 70, 60);
	} else if (scene === 'mosque') {
		g.fillStyle = '#6b5639';
		g.fillRect(300, 400, 360, 170);
		g.beginPath();
		g.arc(480, 400, 110, Math.PI, 0);
		g.fill();
		g.fillRect(700, 260, 50, 310);
		g.beginPath();
		g.moveTo(690, 260);
		g.lineTo(725, 200);
		g.lineTo(760, 260);
		g.fill();
		g.fillStyle = '#3f3222';
		for (const x of [340, 420, 500, 580]) g.fillRect(x, 470, 40, 100);
	} else {
		g.strokeStyle = '#5c4a32';
		g.lineWidth = 4;
		for (let i = 0; i < 14; i++) {
			g.beginPath();
			g.moveTo(-200 + i * 90, 720);
			g.lineTo(380 + i * 22, 470);
			g.stroke();
		}
		g.fillStyle = '#4e3f2a';
		for (const [x, s] of [
			[160, 1],
			[780, 1.3]
		] as const) {
			g.fillRect(x, 330 * s - 10, 14, 200);
			g.beginPath();
			g.arc(x + 7, 320 * s - 20, 60 * s, 0, Math.PI * 2);
			g.fill();
		}
	}

	const vignette = g.createRadialGradient(w / 2, h / 2, h / 3, w / 2, h / 2, w * 0.75);
	vignette.addColorStop(0, 'rgba(0,0,0,0)');
	vignette.addColorStop(1, 'rgba(40,25,10,0.45)');
	g.fillStyle = vignette;
	g.fillRect(0, 0, w, h);
	return new Promise((res, rej) =>
		c.toBlob((b) => (b ? res(b) : rej(new Error('canvas'))), 'image/jpeg', 0.9)
	);
}

export async function findDemoTree(): Promise<Tree | undefined> {
	return db.trees.filter((t) => !!t.demo).first();
}

export async function createDemoTree(name: string): Promise<Tree> {
	const existing = await findDemoTree();
	if (existing) return existing;

	const pl = (p: Omit<Place, 'id'>): Place => ({ id: newId(), ...p });
	const places = {
		rumahKudus: pl({
			name: 'Rumah Mbah Umar',
			kind: 'home',
			lat: -6.8048,
			lng: 110.8405,
			address: 'Kauman, Kota Kudus',
			adminArea: {
				village: 'Kauman',
				regency: 'Kudus',
				province: 'Jawa Tengah',
				country: 'Indonesia'
			}
		}),
		makamKauman: pl({
			name: 'Makam Desa Kauman',
			kind: 'grave',
			lat: -6.806,
			lng: 110.838,
			address: 'Kauman, Kota Kudus',
			adminArea: { regency: 'Kudus', province: 'Jawa Tengah', country: 'Indonesia' },
			note: 'Blok B, dekat pohon kamboja.'
		}),
		menara: pl({
			name: 'Masjid Menara Kudus',
			kind: 'mosque',
			lat: -6.8045,
			lng: 110.8327,
			adminArea: { regency: 'Kudus', province: 'Jawa Tengah', country: 'Indonesia' }
		}),
		rsKudus: pl({
			name: 'RSUD Kudus',
			kind: 'birthplace',
			lat: -6.809,
			lng: 110.847,
			adminArea: { regency: 'Kudus', province: 'Jawa Tengah', country: 'Indonesia' }
		}),
		rumahSemarang: pl({
			name: 'Rumah Pak Ahmad',
			kind: 'home',
			lat: -7.0051,
			lng: 110.4381,
			address: 'Tembalang, Semarang',
			adminArea: { regency: 'Kota Semarang', province: 'Jawa Tengah', country: 'Indonesia' }
		}),
		ugm: pl({
			name: 'Universitas Gadjah Mada',
			kind: 'school',
			lat: -7.7713,
			lng: 110.3775,
			adminArea: { regency: 'Sleman', province: 'DI Yogyakarta', country: 'Indonesia' }
		}),
		dpu: pl({
			name: 'Dinas Pekerjaan Umum Jawa Tengah',
			kind: 'work',
			lat: -6.9932,
			lng: 110.4203,
			adminArea: { regency: 'Kota Semarang', province: 'Jawa Tengah', country: 'Indonesia' }
		}),
		rumahJakarta: pl({
			name: 'Rumah Dimas',
			kind: 'home',
			lat: -6.2615,
			lng: 106.8106,
			address: 'Kebayoran Baru, Jakarta Selatan',
			adminArea: { regency: 'Jakarta Selatan', province: 'DKI Jakarta', country: 'Indonesia' }
		}),
		rumahJogja: pl({
			name: 'Rumah Pak Yusuf',
			kind: 'home',
			lat: -7.7956,
			lng: 110.3695,
			address: 'Kotagede, Yogyakarta',
			adminArea: { regency: 'Kota Yogyakarta', province: 'DI Yogyakarta', country: 'Indonesia' }
		}),
		makamPati: pl({
			name: 'Makam Pak Hasan',
			kind: 'grave',
			lat: -6.7559,
			lng: 111.038,
			adminArea: { regency: 'Pati', province: 'Jawa Tengah', country: 'Indonesia' }
		}),
		mekkah: pl({
			name: 'Masjidil Haram',
			kind: 'other',
			adminArea: { regency: 'Mekkah', country: 'Arab Saudi' }
		}),
		medan: pl({
			name: 'Rumah keluarga Siregar',
			kind: 'birthplace',
			lat: 3.5952,
			lng: 98.6722,
			address: 'Medan',
			adminArea: { regency: 'Kota Medan', province: 'Sumatera Utara', country: 'Indonesia' }
		})
	};

	const ps = (p: Omit<Person, 'id' | 'privacy'> & { privacy?: Person['privacy'] }): Person => ({
		id: newId(),
		privacy: 'family',
		...p
	});
	const P = {
		umar: ps({
			givenName: 'Umar',
			surname: 'Said',
			nickname: ['Mbah Kakung', 'Mbah Umar'],
			sex: 'M',
			living: false,
			birth: { date: { y: 1918, qualifier: 'about' }, placeId: places.rumahKudus.id },
			death: {
				date: hijriYearsAgo(33, 6),
				placeId: places.rumahKudus.id,
				burialPlaceId: places.makamKauman.id
			},
			bio: 'Pedagang kain di Pasar Kudus sejak muda. Dikenal tegas tapi suka bercanda, dan rajin mengajar ngaji anak-anak kampung selepas Magrib. Berangkat haji tahun 1975 dengan kapal laut dari Semarang.',
			tags: ['perintis', 'haji']
		}),
		aminah: ps({
			givenName: 'Aminah',
			nickname: ['Mbah Putri'],
			sex: 'F',
			living: false,
			birth: { date: y(1925), placeId: places.rumahKudus.id },
			death: { date: ymd(2010, 8, 17), burialPlaceId: places.makamKauman.id },
			bio: 'Membuka warung jajan pasar di depan rumah. Resep jenang kudusnya masih dipakai cucu-cucunya sampai sekarang.'
		}),
		ahmad: ps({
			givenName: 'Ahmad',
			surname: 'Said',
			nickname: ['Pakde Ahmad'],
			sex: 'M',
			living: true,
			birth: { date: ymd(1948, 2, 11), placeId: places.rumahKudus.id },
			bio: 'Insinyur sipil lulusan UGM, ikut membangun banyak jembatan di pantura. Pensiun 2006 dan sekarang sibuk merawat kebun mangga.',
			contacts: { email: 'ahmad.said@example.com' }
		}),
		rina: ps({
			givenName: 'Rina',
			surname: 'Siregar',
			sex: 'F',
			living: true,
			birth: { date: ymd(1955, 6, 3), placeId: places.medan.id },
			clan: { system: 'marga', name: 'Siregar' }
		}),
		siti: ps({
			givenName: 'Siti',
			surname: 'Fatimah',
			nickname: ['Bude Siti'],
			sex: 'F',
			living: true,
			birth: { date: ymd(1952, 9, 21), placeId: places.rumahKudus.id }
		}),
		hasan: ps({
			givenName: 'Hasan',
			surname: 'Basri',
			sex: 'M',
			living: false,
			birth: { date: y(1950) },
			death: { date: daysAgo(989), burialPlaceId: places.makamPati.id }
		}),
		yusuf: ps({
			givenName: 'Yusuf',
			surname: 'Said',
			nickname: ['Paklik Yusuf'],
			sex: 'M',
			living: true,
			birth: { date: ymd(1958, 12, 1), placeId: places.rsKudus.id },
			tags: ['guru']
		}),
		wulan: ps({
			givenName: 'Wulan',
			surname: 'Sari',
			sex: 'F',
			living: true,
			birth: { date: { y: 1962, qualifier: 'about' } }
		}),
		dimas: ps({
			givenName: 'Dimas',
			surname: 'Said',
			sex: 'M',
			living: true,
			birth: { date: birthdayIn(12, 1980) },
			contacts: { email: 'dimas@example.com' },
			bio: 'Anak sulung Ahmad. Merantau ke Jakarta setelah kuliah dan bekerja di bidang teknologi.'
		}),
		anisa: ps({
			givenName: 'Anisa',
			surname: 'Rahma',
			sex: 'F',
			living: true,
			birth: { date: ymd(1983, 4, 9) }
		}),
		laila: ps({
			givenName: 'Laila',
			surname: 'Said',
			sex: 'F',
			living: true,
			birth: { date: birthdayIn(25, 1985) }
		}),
		fajar: ps({
			givenName: 'Fajar',
			surname: 'Nugroho',
			sex: 'M',
			living: true,
			birth: { date: y(1983) }
		}),
		rizky: ps({
			givenName: 'Rizky',
			surname: 'Basri',
			sex: 'M',
			living: true,
			birth: { date: ymd(1978, 10, 30) }
		}),
		bayu: ps({
			givenName: 'Bayu',
			surname: 'Said',
			sex: 'M',
			living: true,
			birth: { date: ymd(1990, 1, 15), placeId: places.rumahJogja.id }
		}),
		nisa: ps({
			givenName: 'Nisa',
			sex: 'F',
			living: true,
			birth: { date: y(1995) },
			privacy: 'private'
		}),
		raka: ps({
			givenName: 'Raka',
			surname: 'Said',
			sex: 'M',
			living: true,
			birth: { date: ymd(2010, 7, 7), placeId: places.rumahJakarta.id }
		}),
		kirana: ps({
			givenName: 'Kirana',
			surname: 'Said',
			sex: 'F',
			living: true,
			birth: { date: birthdayIn(3, 2014) }
		}),
		alya: ps({
			givenName: 'Alya',
			surname: 'Nugroho',
			sex: 'F',
			living: true,
			birth: { date: ymd(2015, 11, 2) }
		})
	};

	const kids = (...ids: string[]): Family['children'] =>
		ids.map((personId, i) => ({ personId, relation: 'biological', order: i + 1 }));
	const fam = (
		partners: Person[],
		children: Family['children'],
		marriage?: Family['marriage']
	): Family => ({
		id: newId(),
		partnerIds: partners.map((p) => p.id),
		kind: 'married',
		children,
		...(marriage ? { marriage } : {})
	});
	const families: Family[] = [
		fam([P.umar, P.aminah], kids(P.ahmad.id, P.siti.id, P.yusuf.id), {
			date: { y: 1946, qualifier: 'about' },
			placeId: places.menara.id
		}),
		fam([P.ahmad, P.rina], kids(P.dimas.id, P.laila.id), {
			date: ymd(1978, 5, 14),
			placeId: places.medan.id
		}),
		fam([P.hasan, P.siti], kids(P.rizky.id), { date: y(1975) }),
		fam(
			[P.yusuf, P.wulan],
			[...kids(P.bayu.id), { personId: P.nisa.id, relation: 'adopted', order: 2 }],
			{ date: y(1988) }
		),
		fam([P.dimas, P.anisa], kids(P.raka.id, P.kirana.id), {
			date: ymd(2008, 3, 22),
			placeId: places.rumahSemarang.id
		}),
		fam([P.fajar, P.laila], kids(P.alya.id), { date: y(2013) })
	];

	const ev = (e: Omit<LifeEvent, 'id'>): LifeEvent => ({ id: newId(), ...e });
	const events: LifeEvent[] = [
		ev({
			type: 'hajj',
			title: 'Naik haji bersama Mbah Putri',
			date: y(1975),
			placeId: places.mekkah.id,
			personIds: [P.umar.id, P.aminah.id],
			note: 'Berangkat dengan kapal laut dari Pelabuhan Semarang, perjalanan hampir tiga bulan.'
		}),
		ev({
			type: 'education',
			title: 'Kuliah Teknik Sipil',
			date: { y: 1967, qualifier: 'between', y2: 1973 },
			placeId: places.ugm.id,
			personIds: [P.ahmad.id]
		}),
		ev({
			type: 'work',
			title: 'Insinyur di Dinas PU',
			date: y(1975),
			placeId: places.dpu.id,
			personIds: [P.ahmad.id]
		}),
		ev({
			type: 'migration',
			title: 'Pindah dari Kudus ke Semarang',
			date: y(1976),
			placeId: places.rumahSemarang.id,
			personIds: [P.ahmad.id, P.rina.id]
		}),
		ev({
			type: 'migration',
			title: 'Merantau ke Jakarta',
			date: y(2004),
			placeId: places.rumahJakarta.id,
			personIds: [P.dimas.id]
		}),
		ev({
			type: 'work',
			title: 'Guru SD Muhammadiyah Kotagede',
			date: { y: 1984, qualifier: 'after' },
			placeId: places.rumahJogja.id,
			personIds: [P.yusuf.id]
		}),
		ev({
			type: 'custom',
			title: 'Reuni Bani Umar pertama',
			date: ymd(2012, 6, 24),
			placeId: places.rumahKudus.id,
			personIds: [P.ahmad.id, P.siti.id, P.yusuf.id, P.dimas.id, P.laila.id, P.rizky.id, P.bayu.id]
		})
	];

	const tree: Tree = {
		id: newId(),
		name,
		role: 'local',
		demo: true,
		homePersonId: P.dimas.id,
		createdAt: Date.now(),
		lastOpenedAt: Date.now()
	};

	const photos: {
		scene: Scene;
		caption: string;
		date: FuzzyDate;
		personIds: string[];
		placeId: string;
	}[] = [
		{
			scene: 'house',
			caption: 'Rumah Mbah Umar di Kauman, sebelum direnovasi',
			date: { y: 1970, qualifier: 'about' },
			personIds: [P.umar.id, P.aminah.id],
			placeId: places.rumahKudus.id
		},
		{
			scene: 'mosque',
			caption: 'Masjid Menara, tempat Mbah Umar menikah',
			date: y(1946),
			personIds: [P.umar.id],
			placeId: places.menara.id
		},
		{
			scene: 'field',
			caption: 'Sawah peninggalan Mbah Umar di pinggir kota',
			date: y(1985),
			personIds: [P.umar.id, P.ahmad.id],
			placeId: places.rumahKudus.id
		}
	];
	const media: Media[] = [];
	await db.trees.put(tree);
	for (const ph of photos) {
		try {
			const blob = await drawScene(ph.scene);
			const prepared = await preparePhoto(
				new File([blob], `${ph.scene}.jpg`, { type: 'image/jpeg' })
			);
			const m: Media = {
				id: newId(),
				mime: prepared.full.type,
				caption: ph.caption,
				date: ph.date,
				personIds: ph.personIds,
				placeId: ph.placeId,
				width: prepared.width,
				height: prepared.height
			};
			await cacheMediaBlobs(tree.id, m.id, prepared.full, prepared.thumb);
			media.push(m);
		} catch {
			// Photos are decoration; the demo still works without them.
		}
	}

	const changes: Change[] = [
		...Object.values(places).map((p) => upsert('place', undefined, p)),
		...Object.values(P).map((p) => upsert('person', undefined, p)),
		...families.map((f) => upsert('family', undefined, f)),
		...events.map((e) => upsert('event', undefined, e)),
		...media.map((m) => upsert('media', undefined, m))
	];
	await commit(tree.id, changes);
	return tree;
}
