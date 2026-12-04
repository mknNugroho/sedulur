export type Qualifier = 'exact' | 'about' | 'before' | 'after' | 'between';

export type FuzzyDate = {
	y?: number;
	m?: number;
	d?: number;
	qualifier?: Qualifier;
	y2?: number;
	m2?: number;
	d2?: number;
	text?: string;
};

export type Sex = 'M' | 'F' | 'U';

export type ClanSystem = 'marga' | 'suku' | 'other';

export type Person = {
	id: string;
	givenName: string;
	surname?: string;
	nickname?: string[];
	sex: Sex;
	birth?: { date?: FuzzyDate; placeId?: string };
	death?: { date?: FuzzyDate; placeId?: string; burialPlaceId?: string };
	living: boolean;
	photoMediaId?: string;
	domicile?: string;
	address?: string;
	bio?: string;
	contacts?: { phone?: string; email?: string; social?: string };
	tags?: string[];
	clan?: { system: ClanSystem; name: string };
	privacy: 'family' | 'private';
	birthOrder?: number;
};

export type ChildRelation = 'biological' | 'adopted' | 'step' | 'foster';

export type FamilyChild = { personId: string; relation: ChildRelation; order?: number };

export type Family = {
	id: string;
	partnerIds: string[];
	kind: 'married' | 'partner' | 'unknown';
	marriage?: { date?: FuzzyDate; placeId?: string };
	divorce?: { date?: FuzzyDate };
	children: FamilyChild[];
};

export type PlaceKind = 'home' | 'birthplace' | 'grave' | 'school' | 'work' | 'mosque' | 'other';

export type AdminArea = {
	village?: string;
	district?: string;
	regency?: string;
	province?: string;
	country?: string;
};

export type Place = {
	id: string;
	name: string;
	address?: string;
	lat?: number;
	lng?: number;
	kind: PlaceKind;
	adminArea?: AdminArea;
	note?: string;
};

export type EventType = 'education' | 'work' | 'migration' | 'hajj' | 'military' | 'custom';

export type LifeEvent = {
	id: string;
	type: EventType;
	title: string;
	date?: FuzzyDate;
	placeId?: string;
	personIds: string[];
	note?: string;
};

export type Media = {
	id: string;
	driveFileId?: string;
	thumbDriveFileId?: string;
	mime: string;
	caption?: string;
	date?: FuzzyDate;
	personIds: string[];
	placeId?: string;
	width?: number;
	height?: number;
};

export type Note = { id: string; title?: string; body: string; personIds: string[] };

export type EntityMap = {
	person: Person;
	family: Family;
	place: Place;
	event: LifeEvent;
	media: Media;
	note: Note;
};

export type EntityKind = keyof EntityMap;

export const ENTITY_KINDS: EntityKind[] = ['person', 'family', 'place', 'event', 'media', 'note'];

export type TreeRole = 'owner' | 'writer' | 'reader' | 'local';

export type Permission = {
	id: string;
	type: string;
	role: string;
	emailAddress?: string;
	displayName?: string;
	photoLink?: string;
};

export type Tree = {
	id: string;
	name: string;
	role: TreeRole;
	ownerEmail?: string;
	homePersonId?: string;
	claimedPersonId?: string;
	createdAt: number;
	lastSyncAt?: number;
	lastOpenedAt?: number;
	demo?: boolean;
};
