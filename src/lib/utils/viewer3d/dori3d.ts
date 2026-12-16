import * as THREE from 'three';
import { horizontalFovDegrees, DORI_COLORS } from './dori';
import type { DoriDistances } from './dori';

/**
 * Builds a 3D group containing semi-transparent DORI coverage zones.
 * The zones are rendered as horizontal sectors on the XZ plane at the camera's height,
 * perfectly matching the 3 FOV vectors (left, center, right) shown by the camera marker.
 * 
 * @param position The 3D world position {x, y, z} (y is the camera height above ground)
 * @param yawRad The horizontal rotation in radians (angle from +Z towards +X)
 * @param verticalFov The vertical FOV in degrees
 * @param distances The computed DORI distances in meters
 * @returns A THREE.Group containing the DORI zone meshes
 */
export function buildDoriZones(
  position: { x: number; y: number; z: number },
  yawRad: number,
  pitchRad: number,
  verticalFov: number,
  distances: DoriDistances
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'dori_zones';
  
  const hFovRad = (horizontalFovDegrees(verticalFov) * Math.PI) / 180;
  const halfAngle = hFovRad / 2;
  const segments = 64; // Higher segments for smoother arcs

  // Distances in meters, convert to cm for Three.js
  const dIdentify = distances.identify * 100;
  const dRecognize = distances.recognize * 100;
  const dObserve = distances.observe * 100;
  const dDetect = distances.detect * 100;
  
  const zones = [
    { inner: 0, outer: dIdentify, color: DORI_COLORS.identify },
    { inner: dIdentify, outer: dRecognize, color: DORI_COLORS.recognize },
    { inner: dRecognize, outer: dObserve, color: DORI_COLORS.observe },
    { inner: dObserve, outer: dDetect, color: DORI_COLORS.detect },
  ];

  for (const zone of zones) {
    if (zone.outer <= 0) continue;
    
    // RingGeometry lies on the XY plane by default. 
    // We want it flat on the XZ plane, with the arc centered on the forward axis (+Z).
    // In RingGeometry, angle 0 is +X, angle PI/2 is +Y.
    // By setting thetaStart = PI/2 - halfAngle, the arc is centered on +Y.
    // Then, rotating the mesh by +PI/2 around X maps local +Y to world +Z (forward).
    const geometry = new THREE.RingGeometry(
      zone.inner, 
      zone.outer, 
      segments, 
      1, 
      Math.PI / 2 - halfAngle, 
      hFovRad
    );
    
    const material = new THREE.MeshBasicMaterial({
      color: zone.color,
      transparent: true,
      opacity: 0.45, // Clearly visible but still see-through
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    
    const mesh = new THREE.Mesh(geometry, material);
    // Lay the ring flat on the XZ plane. Local +Y (center of arc) becomes world +Z (forward).
    mesh.rotation.x = Math.PI / 2;
    mesh.renderOrder = 10; // Ensure it renders on top of walls/furniture
    
    // Explicitly draw the 3 vectors (Left, Center, Right) to perfectly match the camera marker.
    // These points are defined in the local XY plane, centered on +Y, so that rotation.x = PI/2 
    // correctly maps them to the XZ plane pointing in +Z (forward), matching the RingGeometry.
    const linePoints = [
      // Left radial line
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(zone.outer * Math.sin(halfAngle), zone.outer * Math.cos(halfAngle), 0),
      // Right radial line
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-zone.outer * Math.sin(halfAngle), zone.outer * Math.cos(halfAngle), 0),
      // Center radial line
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, zone.outer, 0)
    ];
    
    const lineGeo = new THREE.BufferGeometry().setFromPoints(linePoints);
    const lineMat = new THREE.LineBasicMaterial({
      color: zone.color,
      transparent: true,
      opacity: 0.9, // Strong, crisp lines
      depthWrite: false,
    });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.rotation.x = Math.PI / 2;
    lines.renderOrder = 11; // Draw on top of the fill
    
    group.add(mesh);
    group.add(lines);
  }

  // Orient the entire group to match the camera's yaw and pitch
  // Three.js default rotation order is 'XYZ', but for cameras it's 'YXZ'
  group.rotation.order = 'YXZ';
  group.rotation.y = yawRad;
  group.rotation.x = -pitchRad; // Negated to match camera's upward tilt (positive pitch = look up)

  // Position the group at the camera's exact 3D location (including height)
  group.position.set(position.x, position.y, position.z);
  
  return group;
}

export function clearDoriZones(group: THREE.Group | null) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      materials.forEach((m) => m.dispose());
    }
  });
  group.clear();
}
