// Hybrid logical clock encoded as a fixed-width string so plain string
// comparison orders events: "<ms:13>:<counter:5>:<deviceId>".
export type Hlc = string;

export const HLC_ZERO = '0000000000000:00000:';

export class HlcClock {
	private ms = 0;
	private counter = 0;

	constructor(
		readonly deviceId: string,
		private readonly now: () => number = Date.now
	) {}

	tick(): Hlc {
		const wall = this.now();
		if (wall > this.ms) {
			this.ms = wall;
			this.counter = 0;
		} else {
			this.counter += 1;
		}
		return encode(this.ms, this.counter, this.deviceId);
	}

	receive(remote: Hlc): void {
		const r = decode(remote);
		if (!r) return;
		const wall = this.now();
		const maxMs = Math.max(wall, this.ms, r.ms);
		if (maxMs === this.ms && maxMs === r.ms) this.counter = Math.max(this.counter, r.counter) + 1;
		else if (maxMs === this.ms) this.counter += 1;
		else if (maxMs === r.ms) this.counter = r.counter + 1;
		else this.counter = 0;
		this.ms = maxMs;
	}
}

export function encode(ms: number, counter: number, deviceId: string): Hlc {
	return `${String(ms).padStart(13, '0')}:${String(counter).padStart(5, '0')}:${deviceId}`;
}

export function decode(h: Hlc): { ms: number; counter: number; deviceId: string } | null {
	const m = /^(\d{13}):(\d{5}):(.*)$/.exec(h);
	if (!m) return null;
	return { ms: +m[1], counter: +m[2], deviceId: m[3] };
}

export function hlcTime(h: Hlc): number {
	return decode(h)?.ms ?? 0;
}
