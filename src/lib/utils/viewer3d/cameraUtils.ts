import type { Floor, SavedCamera } from '$lib/models/types';

/**
 * Finds a saved camera by ID across all floors in a project.
 * Returns null if not found.
 */
export function findCameraById(floors: Floor[], cameraId: string): SavedCamera | null {
  for (const floor of floors) {
    const camera = floor.cameras?.find(c => c.id === cameraId);
    if (camera) return camera;
  }
  return null;
}
