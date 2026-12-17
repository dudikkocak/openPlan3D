// The marker that shows where the interior camera stands and looks in the 3D view. Moved out of
// ThreeViewer.svelte unchanged; the camera's height and field of view are parameters.
import * as THREE from 'three';
import type { Point } from '$lib/models/types';

/** The idle, placed-object marker for a saved camera: body and lens only — no direction line, FOV
 *  cone or target dot, so its selectable bounds are just the camera object, not its view rays.
 *  Tagged renderExclude so the Blender scene export and any capture that honors the flag skips
 *  it (matching buildCameraMarker); the live viewer hides it separately when its camera is
 *  selected, and withInteriorScene() hides every one during interior captures. */
export function buildCameraIcon(position: Point, rotation: number, height: number): THREE.Group {
  const icon = new THREE.Group();
  icon.name = 'saved_camera_icon';
  icon.userData.renderExclude = true;

  const bodyGeo = new THREE.BoxGeometry(20, 15, 25);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3, metalness: 0.5 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(position.x, height, position.y);
  body.rotation.y = -rotation * Math.PI / 180;
  body.castShadow = true;
  icon.add(body);

  const lensGeo = new THREE.CylinderGeometry(6, 8, 10, 8);
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.1, metalness: 0.7 });
  const lens = new THREE.Mesh(lensGeo, lensMat);
  lens.rotation.z = Math.PI / 2;
  const rad = rotation * Math.PI / 180;
  lens.position.set(position.x + Math.cos(rad) * 17, height, position.y + Math.sin(rad) * 17);
  lens.rotation.y = -rad;
  icon.add(lens);

  return icon;
}

/** A camera body, lens, direction line, field-of-view lines and a target dot. `pos` and `lookAt` are
 *  floor points (their y is ignored); the body stands `cameraHeight` cm above the group's origin. The
 *  group is left out of exported scenes. */
export function buildCameraMarker(pos: THREE.Vector3, lookAt: THREE.Vector3, cameraHeight: number, cameraFOV: number): THREE.Group {
  const cameraHelper = new THREE.Group();
  cameraHelper.userData.renderExclude = true;
  cameraHelper.name = 'interior_camera';

  // Camera body — small box
  const bodyGeo = new THREE.BoxGeometry(20, 15, 25);
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.3, metalness: 0.5 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.copy(pos);
  body.position.y = cameraHeight;
  cameraHelper.add(body);

  // Lens — cylinder
  const lensGeo = new THREE.CylinderGeometry(6, 8, 10, 8);
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.1, metalness: 0.7 });
  const lens = new THREE.Mesh(lensGeo, lensMat);
  lens.rotation.z = Math.PI / 2;
  const dir = new THREE.Vector3().subVectors(lookAt, pos).normalize();
  lens.position.copy(pos);
  lens.position.y = cameraHeight;
  lens.position.add(dir.clone().multiplyScalar(17));
  lens.lookAt(lookAt.x, cameraHeight, lookAt.z);
  lens.rotateX(Math.PI / 2);
  cameraHelper.add(lens);

  // Direction line
  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(pos.x, cameraHeight, pos.z),
    new THREE.Vector3(lookAt.x, cameraHeight * 0.75, lookAt.z)
  ]);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x3b82f6, linewidth: 2 });
  const line = new THREE.Line(lineGeo, lineMat);
  cameraHelper.add(line);

  // FOV cone wireframe
  const halfFov = (cameraFOV / 2) * Math.PI / 180;
  const coneLen = 150;
  const coneW = Math.tan(halfFov) * coneLen;
  const conePoints = [
    new THREE.Vector3(pos.x, cameraHeight, pos.z),
    new THREE.Vector3(pos.x + dir.x * coneLen + dir.z * coneW, cameraHeight, pos.z + dir.z * coneLen - dir.x * coneW),
    new THREE.Vector3(pos.x, cameraHeight, pos.z),
    new THREE.Vector3(pos.x + dir.x * coneLen - dir.z * coneW, cameraHeight, pos.z + dir.z * coneLen + dir.x * coneW),
  ];
  const coneGeo = new THREE.BufferGeometry().setFromPoints(conePoints);
  const coneLine = new THREE.LineSegments(coneGeo, new THREE.LineBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.6 }));
  cameraHelper.add(coneLine);

  // Target marker — small sphere
  const targetGeo = new THREE.SphereGeometry(5, 8, 8);
  const targetMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.3 });
  const target = new THREE.Mesh(targetGeo, targetMat);
  target.position.set(lookAt.x, cameraHeight * 0.75, lookAt.z);
  cameraHelper.add(target);
  return cameraHelper;
}
