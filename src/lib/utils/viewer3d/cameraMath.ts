/**
 * Field-of-view conversions for the interior camera.
 * Pure math, free of THREE.js and resolution presets, so the DORI engine and the HUD
 * share one formula instead of two copies drifting apart.
 */

/**
 * Calculates horizontal FOV in degrees from vertical FOV and aspect ratio.
 * Formula: hFOV = 2 * atan(tan(vFOV / 2) * aspectRatio)
 */
export function calculateHorizontalFov(verticalFovDegrees: number, aspectRatio: number): number {
  const vFovRad = verticalFovDegrees * (Math.PI / 180);
  const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * aspectRatio);
  return hFovRad * (180 / Math.PI);
}
