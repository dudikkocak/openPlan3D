// Columns, the stairwell under an open room, and the other floors of a stacked view. Moved out of
// ThreeViewer.svelte unchanged; the scene group and the project's floors are parameters.
import * as THREE from 'three';
import type { Floor, Person } from '$lib/models/types';
import { getWallStartHeight, getWallEndHeight } from '$lib/models/types';
import { createRoomSlabGeometry } from '$lib/utils/roomSlabGeometry';
import { roomHoles } from '$lib/utils/roomNesting';
import { createSlopedBoxGeometry } from '$lib/utils/slopedWallGeometry';
import { wallProfileSpans } from '$lib/utils/wallProfiles';
import { stackedFloorMaterial, type StackedFloorsStyle } from '$lib/utils/floorStack';
import type { StairwellView } from '$lib/utils/stairwell';
import { resolveRoomGeometry } from '$lib/utils/roomDetection';
import { DEPTH_ORDER, depthOffset } from '$lib/utils/depthOrder';
import { columnGeometry } from '$lib/utils/columnGeometry';
import { ownColorCanvasTexture } from '$lib/utils/viewerTextures';
import type { PickTag } from '$lib/utils/viewerPicking';
import { buildStairs } from './sceneStairs';
import { WALL_THICKNESS } from './sceneWalls';
import { buildCameraIcon } from './interiorCameraMarker';
import { getCatalogItem } from '$lib/utils/furnitureCatalog';
import { getModelFile } from '$lib/utils/furnitureModelFiles';
import { loadCatalogModel, disposeModel, isModelDisposed } from '$lib/utils/furnitureModelResources';
import { FURNITURE_FLOOR_OFFSET } from '$lib/utils/furnitureElevation';

/** The active floor's columns, selectable. */
export function buildColumns(floor: Floor, wallGroup: THREE.Group) {
  if (!floor.columns) return;
  for (const col of floor.columns) {
    const h = col.height || 280;
    const mat = new THREE.MeshStandardMaterial({ color: col.color || '#cccccc', roughness: 0.7, ...depthOffset(DEPTH_ORDER.column) });
    const mesh = new THREE.Mesh(columnGeometry(col), mat);
    mesh.position.set(col.position.x, h / 2, col.position.y);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.pick = { kind: 'column', id: col.id } satisfies PickTag;
    wallGroup.add(mesh);
  }
}

/** The active floor's saved cameras, selectable, as idle body+lens icons (no direction/FOV rays —
 *  those only appear on the one camera currently loaded into the Interior Camera view). */
export function buildCameras(floor: Floor, wallGroup: THREE.Group, excludeId?: string | null) {
  if (!floor.cameras) return;
  for (const cam of floor.cameras) {
    if (cam.id === excludeId) continue; // the active camera gets the full live helper instead, built separately
    const icon = buildCameraIcon(cam.position, cam.rotation, cam.height);
    icon.userData.pick = { kind: 'camera', id: cam.id } satisfies PickTag;
    icon.traverse((o) => { if (o !== icon) o.userData.pick = { kind: 'camera', id: cam.id } satisfies PickTag; });
    wallGroup.add(icon);
  }
}

/** The active floor's people, rendered as GLB models with a procedural capsule fallback. */
export function buildPeople(floor: Floor, wallGroup: THREE.Group) {
  if (!floor.people) return;
  for (const person of floor.people) {
    const catalogId = person.modelId;
    const def = getCatalogItem(catalogId);
    if (!def) continue;
    
    const file = getModelFile(catalogId);
    if (!file) continue;

    const container = new THREE.Group();
    container.name = `person_${person.id}`;
    
    // Procedural fallback (capsule)
    const height = def.height || 170;
    const radius = 12;
    const geometry = new THREE.CapsuleGeometry(radius, Math.max(1, height - radius * 2), 4, 8);
    const material = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8, ...depthOffset(DEPTH_ORDER.furniture) });
    const fallback = new THREE.Mesh(geometry, material);
    fallback.position.y = height / 2;
    fallback.castShadow = true;
    fallback.receiveShadow = true;
    container.add(fallback);

    // Async load GLB
    void loadCatalogModel(file).then(model => {
      if (!model) return;
      if (isModelDisposed(container)) { disposeModel(model); return; }
      
      // Fit model to catalog dimensions
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      if (size.x > 0 && size.y > 0 && size.z > 0) {
        model.scale.multiply(new THREE.Vector3(def.width / size.x, def.height / size.y, def.depth / size.z));
        model.updateMatrixWorld(true);
        bounds.setFromObject(model);
        const center = bounds.getCenter(new THREE.Vector3());
        model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
        model.updateMatrixWorld(true);
      }
      
      container.remove(fallback);
      disposeModel(fallback);
      container.add(model);
    }).catch(error => {
      console.warn(`[PersonLoader] Model unavailable for ${catalogId}:`, error);
    });

    container.position.set(person.position.x, FURNITURE_FLOOR_OFFSET, person.position.y);
    container.rotation.y = -(person.rotation * Math.PI) / 180;
    container.userData.pick = { kind: 'person', id: person.id } satisfies PickTag;
    wallGroup.add(container);
  }
}

/** The floor of the well below an "Open to floor below" room, its sides, and the stairs that stand in it.
 *  The caller cuts the ground away first. `projectFloors` are the project's floors, for the stairs' rise. */
export function buildStairwellBelow(view: StairwellView, wallGroup: THREE.Group, projectFloors: Floor[] | undefined) {
  const below = -view.depth;
  for (const opening of view.openings) {
    const shape = new THREE.Shape(opening.map(p => new THREE.Vector2(p.x, -p.y)));
    const bottom = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.9 }));
    bottom.userData.renderMaterial = 'floor';
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.y = below;
    bottom.receiveShadow = true;
    wallGroup.add(bottom);
    // The well's sides, from the floor below up to the ground, seen from inside or out.
    const sideMat = new THREE.MeshStandardMaterial({ color: 0xe7e3dc, roughness: 0.95, side: THREE.DoubleSide });
    opening.forEach((a, i) => {
      const b = opening[(i + 1) % opening.length], length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length < 1) return;
      const side = new THREE.Mesh(new THREE.PlaneGeometry(length, view.depth - 1), sideMat);
      side.position.set((a.x + b.x) / 2, below + (view.depth - 1) / 2, (a.y + b.y) / 2);
      side.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
      side.receiveShadow = true;
      wallGroup.add(side);
    });
  }
  const firstBelow = wallGroup.children.length;
  if (view.stairs.length) {
    const floor = { ...view.below, stairs: view.stairs };
    buildStairs(projectFloors ?? [floor], floor, wallGroup, below);
  }
  // They belong to the floor below, so nothing here selects them.
  for (const child of wallGroup.children.slice(firstBelow)) delete child.userData.pick;
}

/** A floating name label beside a stacked floor. */
export function addFloorLabel(wallGroup: THREE.Group, name: string, yOffset: number, labelX: number, labelZ: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(0,0,0,0.7)';
  ctx.roundRect(0, 0, 256, 48, 8);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(name, 128, 32);

  const tex = ownColorCanvasTexture(canvas);
  const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(spriteMat);

  sprite.position.set(labelX, yOffset + 130, labelZ);
  sprite.scale.set(200, 40, 1);
  wallGroup.add(sprite);
}

/** Build another floor's walls, slabs and columns into a group at a Y offset, translucent or solid.
 *  `projectFloors` are the project's floors, for the stairs' rise. */
export function buildFloorIntoGroup(floor: Floor, group: THREE.Group, yOffset: number, style: StackedFloorsStyle, projectFloors: Floor[] | undefined) {
  const look = stackedFloorMaterial(style);
  const stackedMat = (color: number, roughness = 0.9) => new THREE.MeshStandardMaterial({
    color, roughness, ...look, ...depthOffset(DEPTH_ORDER.interiorWall)
  });

  const defaultInteriorMat = stackedMat(0xffffff);
  const defaultExteriorMat = stackedMat(0xd4cfc9, 0.85);

  for (const sourceWall of floor.walls) {
    for (const span of wallProfileSpans(sourceWall, floor.doors.filter(d => d.wallId === sourceWall.id), floor.windows.filter(w => w.wallId === sourceWall.id))) {
      const wall = { ...sourceWall, ...span };
      const dx = wall.end.x - wall.start.x;
      const dy = wall.end.y - wall.start.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;

      const startH = getWallStartHeight(wall);
      const endH = getWallEndHeight(wall);
      const t = Math.max(wall.thickness, WALL_THICKNESS);
      const angle = Math.atan2(dy, dx);
      const cx = (wall.start.x + wall.end.x) / 2;
      const cy = (wall.start.y + wall.end.y) / 2;

      const segments = span.segments;

      const materials = [
        defaultExteriorMat, defaultExteriorMat,
        defaultInteriorMat, defaultInteriorMat,
        defaultInteriorMat, defaultExteriorMat,
      ];

      for (const seg of segments) {
        const geo = createSlopedBoxGeometry(seg.width, t, seg.bottomY, seg.topYLeft, seg.topYRight);
        const mesh = new THREE.Mesh(geo, materials);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const localX = seg.offsetX - len / 2;
        mesh.position.set(
          cx + localX * Math.cos(angle),
          yOffset,
          cy + localX * Math.sin(angle)
        );
        mesh.rotation.y = -angle;
        mesh.userData.renderMaterial = 'wall';
        group.add(mesh);
      }
  }

  }
  // Match active-floor footprints instead of bridging recesses and separate rooms.
  const rooms = resolveRoomGeometry(floor);
  const holes = roomHoles(rooms.map(r => r.polygon));
  for (const [index, { room, polygon }] of rooms.entries()) {
    if (room.floorOpening) continue;
    const geometry = createRoomSlabGeometry(polygon, floor.slabThickness, holes[index]);
    if (!geometry) continue;
    const slab = new THREE.Mesh(geometry, stackedMat(0xcccccc, 0.95));
    slab.userData.renderMaterial = 'floor';
    slab.position.y = yOffset;
    slab.receiveShadow = true;
    group.add(slab);
  }

  // Stairs, drawn like the rest of a reference floor (translucent or solid)
  buildStairs(projectFloors ?? [floor], floor, group, yOffset, look.opacity);

  // Columns
  if (floor.columns) {
    for (const col of floor.columns) {
      const h = col.height || 280;
      const mat = new THREE.MeshStandardMaterial({ color: col.color || '#cccccc', roughness: 0.7, ...look, ...depthOffset(DEPTH_ORDER.column) });
      const mesh = new THREE.Mesh(columnGeometry(col), mat);
      mesh.position.set(col.position.x, h / 2 + yOffset, col.position.y);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }
}
