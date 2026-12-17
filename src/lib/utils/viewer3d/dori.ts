/**
 * DORI (Detect, Observe, Recognize, Identify) calculation utilities.
 * Based on EN 62676-4 standard for CCTV camera planning.
 */

import type { CameraResolution } from '$lib/models/types';
import { calculateHorizontalFov } from './cameraMath';

export const DORI_THRESHOLDS = {
  identify: 250,   // px/m
  recognize: 125,  // px/m
  observe: 63,     // px/m
  detect: 25,      // px/m
} as const;

export type DoriLevel = keyof typeof DORI_THRESHOLDS;

export interface DoriDistances {
  identify: number;   // meters
  recognize: number;  // meters
  observe: number;    // meters
  detect: number;     // meters
}

/**
 * Maps a camera resolution string to its vertical pixel count.
 */
export function getVerticalPixels(resolution: CameraResolution = '1080p'): number {
  switch (resolution) {
    case '720p': return 720;
    case '1080p': return 1080;
    case '2k': return 1440;   // QHD
    case '4k': return 2160;   // UHD
    case '8k': return 4320;
    case '12k': return 6480;
    case '16k': return 8640;
    case '20k': return 10800;
    default: return 1080;
  }
}

/**
 * Returns the full resolution dimensions for a given resolution preset.
 * All presets use a 16:9 aspect ratio.
 */
export function getResolutionDimensions(resolution: CameraResolution): { width: number; height: number } {
  const height = getVerticalPixels(resolution);
  const width = Math.round(height * (16 / 9));
  return { width, height };
}

/**
 * Computes the maximum distance (in meters) for each DORI level given a vertical FOV.
 * @param fovDegrees Vertical field of view in degrees
 * @param resolution Camera resolution (defaults to '1080p')
 * @returns Object with distances in meters for each DORI level
 */
export function computeDoriDistances(
  fovDegrees: number,
  resolution: CameraResolution = '1080p'
): DoriDistances {
  const verticalPixels = getVerticalPixels(resolution);
  const fovRadians = (fovDegrees * Math.PI) / 180;
  const halfFovTan = Math.tan(fovRadians / 2);

  return {
    identify: verticalPixels / (2 * DORI_THRESHOLDS.identify * halfFovTan),
    recognize: verticalPixels / (2 * DORI_THRESHOLDS.recognize * halfFovTan),
    observe: verticalPixels / (2 * DORI_THRESHOLDS.observe * halfFovTan),
    detect: verticalPixels / (2 * DORI_THRESHOLDS.detect * halfFovTan),
  };
}

/**
 * Computes the Pixels Per Meter (PPM) at a specific distance.
 * @param fovDegrees Vertical field of view in degrees
 * @param distanceMeters Distance from camera in meters
 * @param verticalPixels Vertical resolution in pixels (default 1080)
 * @returns Pixels per meter at the given distance
 */
export function computePpmAtDistance(
  fovDegrees: number,
  distanceMeters: number,
  verticalPixels: number = 1080
): number {
  const fovRadians = (fovDegrees * Math.PI) / 180;
  const coverage = 2 * distanceMeters * Math.tan(fovRadians / 2);
  return verticalPixels / coverage;
}

/**
 * Computes the horizontal FOV in degrees from a vertical FOV and aspect ratio.
 * @param verticalFovDegrees Vertical field of view in degrees
 * @param aspectRatio Width/height ratio (default 1920/1080 = 16/9)
 * @returns Horizontal field of view in degrees
 */
export function horizontalFovDegrees(
  verticalFovDegrees: number,
  aspectRatio: number = 1920 / 1080
): number {
  return calculateHorizontalFov(verticalFovDegrees, aspectRatio);
}

/**
 * Colors for each DORI level (Tailwind palette)
 */
export const DORI_COLORS = {
  identify: '#22c55e',   // green
  recognize: '#eab308',  // yellow
  observe: '#f97316',    // orange
  detect: '#ef4444',     // red
} as const;

/**
 * Formats a distance in meters to a readable string.
 */
export function formatDoriDistance(meters: number): string {
  if (meters >= 10) {
    return `${meters.toFixed(1)} m`;
  }
  return `${meters.toFixed(1)} m`;
}
