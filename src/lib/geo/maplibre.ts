import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

type MapLibre = typeof import('maplibre-gl');
let loading: Promise<MapLibre> | null = null;

// MapLibre looks for its worker next to its own module file, which no longer exists
// once the library is bundled, so hand it the worker Vite built instead.
export function loadMapLibre(): Promise<MapLibre> {
	loading ??= import('maplibre-gl').then((ml) => {
		ml.setWorkerUrl(workerUrl);
		return ml;
	});
	return loading;
}
