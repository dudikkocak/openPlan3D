/**
 * Camera manifest exporter: builds a versioned ZIP package containing every saved
 * camera's settings, DORI coverage (EN 62676-4) and a fresh 1920×1080 capture of
 * its current view. Pure client-side: no network, no store writes, no undo entry.
 *
 * The ZIP layout is documented in docs/camera-manifest-v1.md.
 */

import JSZip from 'jszip';
import type { Project, Floor, SavedCamera, CameraResolution } from '$lib/models/types';
import { orderedFloors } from './floors';
import { computeDoriDistances, DORI_THRESHOLDS, getResolutionDimensions, type DoriDistances } from './viewer3d/dori';
import { calculateHorizontalFov } from './viewer3d/cameraMath';

/** The envelope identifies the file format so readers can reject unknown versions. */
export const MANIFEST_FORMAT = 'openplan3d-camera-manifest';
export const MANIFEST_VERSION = 1;

/** DORI thresholds from EN 62676-4, repeated here for the manifest envelope only. */
export const DORI_STANDARD = {
	name: 'EN 62676-4',
	thresholdsPxPerMeter: DORI_THRESHOLDS,
};

/** One entry of the CSV table: flat, one row per camera. */
export interface ManifestCameraRow {
	floor: string;
	floorLevel: number;
	camera: string;
	id: string;
	positionX: number;
	positionY: number;
	heightCm: number;
	rotationDeg: number;
	pitchDeg: number;
	fovDeg: number;
	resolution: CameraResolution;
	hFovDeg: number;
	vFovDeg: number;
	pixelsW: number;
	pixelsH: number;
	identifyM: number;
	recognizeM: number;
	observeM: number;
	detectM: number;
}

/** The JSON document that ships inside the ZIP. */
export interface CameraManifest {
	format: typeof MANIFEST_FORMAT;
	version: typeof MANIFEST_VERSION;
	generatedAt: string;
	appVersion: string;
	standard: typeof DORI_STANDARD;
	units: { position: 'cm'; angles: 'deg' };
	project: { id: string; name: string };
	cameras: ManifestCameraEntry[];
}

/** One camera's full record in the manifest. */
export interface ManifestCameraEntry extends ManifestCameraRow {
	captureFile: string;
	capture: {
		width: number;
		height: number;
		status: 'ok' | 'unavailable';
		error?: string;
	};
}

/** Options passed into buildCameraManifest. */
export interface ManifestBuildOptions {
	/** The capture width in pixels; capture height follows at 16:9. Defaults to 1920×1080. */
	captureWidth?: number;
	/** App version to record in the envelope. Defaults to 'unknown'. */
	appVersion?: string;
}

const CAPTURE_WIDTH = 1920;
const ASPECT = 16 / 9;

/**
 * Compute the per-camera data (no side effects, no renders, no blobs).
 * Deterministic order: floor level ascending, then each floor's camera array order.
 */
export function gatherManifestCameras(project: Project): { floor: Floor; level: number; camera: SavedCamera }[] {
	const result: { floor: Floor; level: number; camera: SavedCamera }[] = [];
	for (const entry of orderedFloors(project.floors)) {
		const cameras = entry.floor.cameras ?? [];
		for (const camera of cameras) result.push({ floor: entry.floor, level: entry.level, camera });
	}
	return result;
}

/** Build a per-camera record from the project's saved values, no rendering. */
export function describeCamera(
	camera: SavedCamera,
	floor: Floor,
	floorLevel: number,
	captureWidth: number = CAPTURE_WIDTH,
): ManifestCameraEntry {
	const resolution: CameraResolution = camera.resolution ?? '1080p';
	const dims = getResolutionDimensions(resolution);
	const vFov = camera.fov;
	const hFov = calculateHorizontalFov(vFov, dims.width / dims.height);
	const dori = computeDoriDistances(vFov, resolution);
	return {
		floor: floor.name,
		floorLevel,
		camera: camera.name,
		id: camera.id,
		positionX: camera.position.x,
		positionY: camera.position.y,
		heightCm: camera.height,
		rotationDeg: camera.rotation,
		pitchDeg: camera.pitch,
		fovDeg: vFov,
		resolution,
		hFovDeg: round(hFov, 2),
		vFovDeg: round(vFov, 2),
		pixelsW: dims.width,
		pixelsH: dims.height,
		identifyM: round(dori.identify, 2),
		recognizeM: round(dori.recognize, 2),
		observeM: round(dori.observe, 2),
		detectM: round(dori.detect, 2),
		captureFile: captureFilename(0, camera.name, camera.id),
		capture: {
			width: dims.width,
			height: dims.height,
			// Overwritten with the real PNG bytes by packManifestZip; 'unavailable' marks
			// the degraded path where WebGL could not render but the rest of the manifest is valid.
			status: 'unavailable',
		},
	};
}

/** Build the full manifest JSON (no PNG blobs, no ZIP). */
export function buildCameraManifest(project: Project, options: ManifestBuildOptions = {}): {
	manifest: CameraManifest;
	cameras: ManifestCameraEntry[];
	ordered: { floor: Floor; level: number; camera: SavedCamera }[];
} {
	const ordered = gatherManifestCameras(project);
	const cameras = ordered.map(({ floor, level, camera }) => describeCamera(camera, floor, level, options.captureWidth));
	return {
		manifest: {
			format: MANIFEST_FORMAT,
			version: MANIFEST_VERSION,
			generatedAt: new Date().toISOString(),
			appVersion: options.appVersion ?? 'unknown',
			standard: DORI_STANDARD,
			units: { position: 'cm', angles: 'deg' },
			project: { id: project.id, name: project.name },
			cameras,
		},
		cameras,
		ordered,
	};
}

/**
 * Pack the manifest, a CSV sidecar and any captures into a ZIP blob.
 * PNG entries are STORE'd (already compressed); JSON/CSV are DEFLATE'd.
 */
export async function packManifestZip(
	manifest: CameraManifest,
	captures: Map<string, Blob | null>,
): Promise<Blob> {
	const zip = new JSZip();
	zip.file('manifest.json', JSON.stringify(manifest, null, 2), { compression: 'DEFLATE' });
	zip.file('cameras.csv', buildManifestCsv(manifest.cameras), { compression: 'DEFLATE' });
	const capturesDir = zip.folder('captures');
	if (!capturesDir) throw new Error('Could not prepare captures folder');
	for (const [filename, blob] of captures) {
		if (!blob) continue;
		capturesDir.file(filename, await blob.arrayBuffer(), { compression: 'STORE' });
	}
	return zip.generateAsync({ type: 'blob', mimeType: 'application/zip' });
}

/** CSV for spreadsheet users. The manifest JSON is the authoritative source of truth. */
export function buildManifestCsv(cameras: ManifestCameraEntry[]): string {
	const header: (keyof ManifestCameraRow)[] = [
		'floor', 'floorLevel', 'camera', 'id',
		'positionX', 'positionY', 'heightCm', 'rotationDeg', 'pitchDeg',
		'fovDeg', 'resolution', 'hFovDeg', 'vFovDeg', 'pixelsW', 'pixelsH',
		'identifyM', 'recognizeM', 'observeM', 'detectM',
	];
	const lines = [header.join(',')];
	for (const row of cameras) {
		lines.push(header.map((h) => csvEscape(row[h])).join(','));
	}
	return lines.join('\n') + '\n';
}

function csvEscape(value: unknown): string {
	if (value === null || value === undefined) return '';
	const s = String(value);
	if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
	return s;
}

/** Safe, stable filename for a camera capture. Index is a display number; the short id avoids collisions. */
export function captureFilename(index: number, name: string, id: string): string {
	const pad = String(index + 1).padStart(2, '0');
	const slug = slugify(name);
	const suffix = shortId(id);
	const base = slug ? `${pad}-${slug}-${suffix}` : `${pad}-${suffix}`;
	return `${base}.png`;
}

/** URL-safe, filesystem-safe slug. Keeps non-ASCII letters (the manifest travels in every locale). */
export function slugify(value: string): string {
	const trimmed = (value ?? '').trim();
	if (!trimmed) return '';
	return trimmed
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[^a-z0-9\u00C0-\u024F\u0400-\u04FF\u4E00-\u9FFF\uAC00-\uD7AF\u3040-\u30FF]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 40);
}

/** Short stable suffix derived from the camera id, enough to disambiguate same-named cameras. */
export function shortId(id: string): string {
	const s = String(id ?? '');
	if (s.length <= 8) return s || '00000000';
	return s.slice(-8);
}

/** Round to a fixed number of decimals for stable JSON output. */
export function round(value: number, decimals: number): number {
	if (!Number.isFinite(value)) return 0;
	const factor = Math.pow(10, decimals);
	return Math.round(value * factor) / factor;
}

/** The manifest's own default capture size, reused by the renderer caller. */
export const MANIFEST_CAPTURE_WIDTH = CAPTURE_WIDTH;
export const MANIFEST_CAPTURE_HEIGHT = Math.round(CAPTURE_WIDTH / ASPECT);

/** Expose the DORI distances for callers that need them without re-importing the engine. */
export function manifestDoriDistances(fovDegrees: number, resolution: CameraResolution = '1080p'): DoriDistances {
	return computeDoriDistances(fovDegrees, resolution);
}
