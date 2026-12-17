import { describe, expect, it } from 'vitest';
import { getResolutionDimensions, getVerticalPixels, horizontalFovDegrees } from '$lib/utils/viewer3d/dori';
import { calculateHorizontalFov } from '$lib/utils/viewer3d/cameraMath';
import { findCameraById } from '$lib/utils/viewer3d/cameraUtils';
import { createDefaultFloor } from '$lib/stores/project';
import type { CameraResolution, SavedCamera } from '$lib/models/types';

const camera = (over: Partial<SavedCamera> = {}): SavedCamera => ({
  id: 'cam', name: 'Camera 1', position: { x: 100, y: 200 }, rotation: 0, pitch: 0, height: 160, fov: 90, ...over,
});

describe('getResolutionDimensions', () => {
  it('returns 16:9 dimensions for every preset, height matching getVerticalPixels', () => {
    const expected: Record<CameraResolution, [number, number]> = {
      '720p': [1280, 720], '1080p': [1920, 1080], '2k': [2560, 1440], '4k': [3840, 2160],
      '8k': [7680, 4320], '12k': [11520, 6480], '16k': [15360, 8640], '20k': [19200, 10800],
    };
    for (const [resolution, [width, height]] of Object.entries(expected) as [CameraResolution, [number, number]][]) {
      const dims = getResolutionDimensions(resolution);
      expect(dims).toEqual({ width, height });
      expect(dims.height).toBe(getVerticalPixels(resolution));
      expect(dims.width / dims.height).toBeCloseTo(16 / 9, 6);
    }
  });
});

describe('calculateHorizontalFov', () => {
  it('widens a 60° vertical FOV to ~91.5° at 1080p (16:9)', () => {
    expect(calculateHorizontalFov(60, 1920 / 1080)).toBeCloseTo(91.49, 1);
  });

  it('widens a 90° vertical FOV to ~121.3° at 16:9', () => {
    expect(calculateHorizontalFov(90, 16 / 9)).toBeCloseTo(121.28, 1);
  });

  it('leaves the FOV unchanged for a square aspect ratio', () => {
    expect(calculateHorizontalFov(60, 1)).toBeCloseTo(60, 6);
  });

  it('matches the DORI engine conversion (one shared formula)', () => {
    for (const v of [10, 60, 90, 120]) {
      expect(horizontalFovDegrees(v)).toBeCloseTo(calculateHorizontalFov(v, 16 / 9), 6);
    }
  });
});

describe('findCameraById', () => {
  it('finds a camera on any floor, tolerates legacy floors without cameras, and returns null when absent', () => {
    const ground = Object.assign(createDefaultFloor(0), { cameras: [camera({ id: 'a' })] });
    const upper = Object.assign(createDefaultFloor(1), { cameras: [camera({ id: 'b', name: 'Lobby' })] });
    const legacy = createDefaultFloor(2);
    delete legacy.cameras; // a legacy project floor has no cameras array at all
    const floors = [legacy, ground, upper];

    expect(findCameraById(floors, 'b')?.name).toBe('Lobby');
    expect(findCameraById(floors, 'a')?.id).toBe('a');
    expect(findCameraById(floors, 'missing')).toBeNull();
    expect(findCameraById([], 'a')).toBeNull();
  });
});
