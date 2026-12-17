/**
 * Camera manifest — what it must do, independent of the editor UI.
 * Every test fails without the feature being implemented.
 */

import { describe, expect, it } from 'vitest';
import {
  buildCameraManifest,
  buildManifestCsv,
  captureFilename,
  gatherManifestCameras,
  manifestDoriDistances,
  slugify,
  shortId,
  MANIFEST_FORMAT,
  MANIFEST_VERSION,
  DORI_STANDARD,
} from '$lib/utils/cameraManifest';
import type { Project, Floor, SavedCamera } from '$lib/models/types';

function makeFloor(id: string, name: string, level: number, cameras: SavedCamera[] = []): Floor {
  return {
    id, name, level,
    walls: [], rooms: [], doors: [], windows: [], furniture: [], stairs: [], columns: [],
    cameras, guides: [], measurements: [], annotations: [], textAnnotations: [], groups: [],
  };
}

function makeCamera(partial: Partial<SavedCamera> & { id: string }): SavedCamera {
  return {
    name: 'Camera',
    position: { x: 100, y: 200 },
    rotation: 0, pitch: 0, height: 160, fov: 90,
    ...partial,
  };
}

function makeProject(floors: Floor[]): Project {
  return {
    id: 'proj-1',
    name: 'Test Project',
    floors,
    activeFloorId: floors[0]?.id ?? 'missing',
    createdAt: new Date(2026, 0, 1),
    updatedAt: new Date(2026, 0, 2),
  };
}

describe('gatherManifestCameras', () => {
  it('orders cameras by floor level ascending, then by each floor\'s camera order', () => {
    const top = makeFloor('top', 'Top', 1, [makeCamera({ id: 'c-top-a', name: 'Top A' }), makeCamera({ id: 'c-top-b', name: 'Top B' })]);
    const basement = makeFloor('basement', 'Basement', -1, [makeCamera({ id: 'c-base-1', name: 'Basement 1' })]);
    const ground = makeFloor('ground', 'Ground', 0, [makeCamera({ id: 'c-gnd-x', name: 'Ground X' })]);
    const entries = gatherManifestCameras(makeProject([top, basement, ground]));
    expect(entries.map((e) => e.camera.id)).toEqual(['c-base-1', 'c-gnd-x', 'c-top-a', 'c-top-b']);
  });

  it('treats missing `cameras` as empty (legacy floors)', () => {
    const floor = makeFloor('f', 'F', 0);
    delete (floor as any).cameras;
    expect(gatherManifestCameras(makeProject([floor]))).toEqual([]);
  });
});

describe('buildCameraManifest', () => {
  it('produces the versioned envelope', () => {
    const { manifest } = buildCameraManifest(makeProject([makeFloor('f', 'F', 0, [makeCamera({ id: 'c1' })])]), { appVersion: '0.9.0' });
    expect(manifest.format).toBe(MANIFEST_FORMAT);
    expect(manifest.version).toBe(MANIFEST_VERSION);
    expect(manifest.standard).toEqual(DORI_STANDARD);
    expect(manifest.units).toEqual({ position: 'cm', angles: 'deg' });
    expect(manifest.appVersion).toBe('0.9.0');
    expect(manifest.project).toEqual({ id: 'proj-1', name: 'Test Project' });
  });

  it('records DORI distances at the camera\'s FOV and resolution', () => {
    // 1080p, 90° vFOV → identify ≈ 2.16 m (1080 / (2 * 250 * tan(45°)) = 1080/500 = 2.16).
    const { manifest } = buildCameraManifest(makeProject([makeFloor('f', 'F', 0, [makeCamera({ id: 'c', fov: 90 })])]));
    const cam = manifest.cameras[0];
    expect(cam.identifyM).toBeCloseTo(2.16, 1);
    expect(cam.recognizeM).toBeCloseTo(4.32, 1);
    expect(cam.observeM).toBeCloseTo(8.64, 0);
    expect(cam.detectM).toBeCloseTo(21.6, 0);
  });

  it('uses 1080p as the default resolution for legacy cameras without `resolution`', () => {
    const cam: SavedCamera = { id: 'c', name: 'Legacy', position: { x: 0, y: 0 }, rotation: 0, pitch: 0, height: 160, fov: 60 };
    const { manifest } = buildCameraManifest(makeProject([makeFloor('f', 'F', 0, [cam])]));
    expect(manifest.cameras[0].resolution).toBe('1080p');
    expect(manifest.cameras[0].pixelsW).toBe(1920);
    expect(manifest.cameras[0].pixelsH).toBe(1080);
  });

  it('starts every capture as unavailable (the renderer marks it ok later)', () => {
    const { manifest } = buildCameraManifest(makeProject([makeFloor('f', 'F', 0, [makeCamera({ id: 'c' })])]));
    expect(manifest.cameras[0].capture.status).toBe('unavailable');
  });

  it('rounds DORI distances to two decimals for stable JSON output', () => {
    const { manifest } = buildCameraManifest(makeProject([makeFloor('f', 'F', 0, [makeCamera({ id: 'c' })])]));
    const all = manifest.cameras[0];
    for (const k of ['identifyM', 'recognizeM', 'observeM', 'detectM', 'hFovDeg', 'vFovDeg'] as const) {
      const s = String(all[k]);
      const decimals = s.includes('.') ? s.split('.')[1].length : 0;
      expect(decimals).toBeLessThanOrEqual(2);
    }
  });
});

describe('buildManifestCsv', () => {
  it('emits one header row plus one row per camera', () => {
    const { manifest } = buildCameraManifest(makeProject([makeFloor('f', 'F', 0, [makeCamera({ id: 'a' }), makeCamera({ id: 'b' })])]));
    const lines = buildManifestCsv(manifest.cameras).split('\n');
    expect(lines[0]).toMatch(/^floor,floorLevel,camera,id,/);
    expect(lines.length).toBe(3 + 1); // header + 2 rows + trailing newline splits into 4
  });

  it('quotes values that contain commas, quotes or newlines', () => {
    const { manifest } = buildCameraManifest(makeProject([
      makeFloor('f', 'F', 0, [
        makeCamera({ id: 'c1', name: 'Hall, main' }),
        makeCamera({ id: 'c2', name: 'Room "A"' }),
        makeCamera({ id: 'c3', name: 'Line1\nLine2' }),
      ]),
    ]));
    const csv = buildManifestCsv(manifest.cameras);
    expect(csv).toContain('"Hall, main"');
    expect(csv).toContain('"Room ""A"""');
    expect(csv).toContain('"Line1\nLine2"');
  });
});

describe('captureFilename', () => {
  it('pads the index and includes a short id to disambiguate same-named cameras', () => {
    expect(captureFilename(0, 'Lobby', 'abc-1234-defg-5678')).toBe('01-lobby-efg-5678.png');
    expect(captureFilename(9, 'Hall', 'a1b2c3d4')).toBe('10-hall-a1b2c3d4.png');
  });

  it('omits the slug segment when the camera name is empty', () => {
    expect(captureFilename(0, '', 'abc12345')).toBe('01-abc12345.png');
  });

  it('keeps non-ASCII letters in the slug (the manifest travels in every locale)', () => {
    expect(captureFilename(0, 'Küche', 'abcd1234')).toMatch(/^01-kuche-[a-z0-9]+\.png$/);
  });
});

describe('slugify', () => {
  it('lowercases and replaces unsafe characters with dashes', () => {
    expect(slugify('  Hall / "Main"  ')).toBe('hall-main');
  });
  it('returns empty string for empty input', () => {
    expect(slugify('')).toBe('');
    expect(slugify('   ')).toBe('');
  });
  it('truncates long names', () => {
    expect(slugify('a'.repeat(100)).length).toBeLessThanOrEqual(40);
  });
});

describe('shortId', () => {
  it('returns the last 8 characters of the id', () => {
    expect(shortId('abcdef1234567890')).toBe('12345678');
  });
  it('pads short ids rather than returning empty', () => {
    expect(shortId('abc')).toBe('abc');
    expect(shortId('')).toBe('00000000');
  });
});

describe('manifestDoriDistances', () => {
  it('matches the known 90°/1080p identify distance (~2.16 m)', () => {
    const d = manifestDoriDistances(90, '1080p');
    expect(d.identify).toBeCloseTo(2.16, 1);
    expect(d.recognize).toBeCloseTo(4.32, 1);
  });
  it('doubles distances when FOV halves at the same resolution', () => {
    const d90 = manifestDoriDistances(90, '1080p');
    const d45 = manifestDoriDistances(45, '1080p');
    expect(d45.identify / d90.identify).toBeCloseTo(2, 1);
  });
});
