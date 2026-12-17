/**
 * Browser-side orchestrator for the Saved Cameras → Download manifest button.
 * Walks every saved camera in floor order, renders a 1920×1080 capture of its
 * current view (no UI, no marker, no theme dependency — same rules as
 * `captureInteriorPhoto`), packs the manifest JSON, a CSV sidecar and the
 * captured PNGs into a ZIP and returns it ready for `URL.createObjectURL`.
 *
 * The capture path is graceful: if a renderer cannot be built or a render fails,
 * the camera is still included in the manifest with `capture.status: 'unavailable'`
 * and the ZIP is still produced. The manifest's value never depends on the fragile
 * rendering part.
 */

import type { Project, Floor, SavedCamera } from '$lib/models/types';
import {
  buildCameraManifest,
  captureFilename,
  packManifestZip,
  MANIFEST_CAPTURE_WIDTH,
  MANIFEST_CAPTURE_HEIGHT,
} from './cameraManifest';

export interface ManifestCaptureHost {
  /** Render one saved camera into a PNG blob, or null if it cannot be rendered. */
  captureCamera: (camera: SavedCamera, floor: Floor) => Promise<Blob | null>;
  /** Abort signal for cancellation; optional. */
  signal?: AbortSignal;
  /** Progress callback, called with `(done, total)` after each camera. */
  onProgress?: (done: number, total: number) => void;
}

/**
 * Build the full manifest ZIP for a project. The caller supplies the renderer
 * (ThreeViewer wires it through its existing offscreen capture pipeline).
 * Pure function: does not touch the DOM, the store, or any global state.
 */
export async function buildCameraManifestZip(
  project: Project,
  host: ManifestCaptureHost,
  appVersion: string = 'unknown',
): Promise<Blob> {
  const { manifest, cameras, ordered } = buildCameraManifest(project, { appVersion });
  const captures = new Map<string, Blob | null>();
  const total = ordered.length;
  let done = 0;

  for (const [index, entry] of ordered.entries()) {
    if (host.signal?.aborted) break;
    const { camera, floor } = entry;
    const filename = captureFilename(index, camera.name, camera.id);
    cameras[index].captureFile = filename;
    let blob: Blob | null = null;
    try {
      blob = await host.captureCamera(camera, floor);
    } catch {
      blob = null;
    }
    if (blob) {
      captures.set(filename, blob);
      cameras[index].capture.status = 'ok';
      cameras[index].capture.error = undefined;
    } else {
      cameras[index].capture.status = 'unavailable';
      cameras[index].capture.error = 'Renderer unavailable for this camera.';
    }
    done = index + 1;
    host.onProgress?.(done, total);
  }

  return packManifestZip(manifest, captures);
}

/** Trigger a browser download of a Blob as the given filename. No-op outside a browser. */
export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  } finally {
    // Revoke after a beat so slow browsers can still start the download.
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

/** Project name → safe slug for the ZIP filename. */
export function manifestZipFilename(projectName: string): string {
  const date = new Date().toISOString().slice(0, 10);
  const slug = safeName(projectName);
  return `cameras-${slug}-${date}.zip`;
}

function safeName(value: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return 'project';
  return trimmed
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'project';
}

/** Expose the capture size so the renderer caller doesn't need to know the manifest constants. */
export const MANIFEST_CAPTURE = {
  width: MANIFEST_CAPTURE_WIDTH,
  height: MANIFEST_CAPTURE_HEIGHT,
} as const;
