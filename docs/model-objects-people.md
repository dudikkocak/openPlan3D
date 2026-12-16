# Plan: Adding "People" Category to Objects Catalog

## 1. File Inventory & Naming Convention

| GLB File | ID (camelCase) | Display Name | Path |
|----------|---------------|--------------|------|
| `boy_child.glb` | `boyChild` | Boy Child | `static/models/people/boy_child.glb` |
| `boy_kid.glb` | `boyKid` | Boy Kid | `static/models/people/boy_kid.glb` |
| `female_adult.glb` | `femaleAdult` | Female Adult | `static/models/people/female_adult.glb` |
| `girl_child.glb` | `girlChild` | Girl Child | `static/models/people/girl_child.glb` |
| `male_adult.glb` | `maleAdult` | Male Adult | `static/models/people/male_adult.glb` |
| `male_delivery.glb` | `maleDelivery` | Male Delivery | `static/models/people/male_delivery.glb` |
| `male_scout.glb` | `maleScout` | Male Scout | `static/models/people/male_scout.glb` |
| `male_soldier.glb` | `maleSoldier` | Male Soldier | `static/models/people/male_soldier.glb` |
| `male_worker.glb` | `maleWorker` | Male Worker | `static/models/people/male_worker.glb` |

---

## 2. Build Order

### Phase 1: Data Model Layer

| File | Action |
|------|--------|
| `src/lib/models/types.ts` | Define `Person { id, modelId, name, position, rotation, floorId }` interface. Add `Floor.people?: Person[]` as optional field. |
| `src/lib/stores/project.ts` | Add CRUD actions: `addPerson`, `updatePerson`, `removePerson`, `movePerson`. Each action = one undo step. |
| `src/lib/utils/projectValidation.ts` | Add schema validation for `Person` type. Pass through unknown fields on load/save. |

### Phase 2: 2D Canvas Rendering & Interaction

| File | Action |
|------|--------|
| `src/lib/utils/canvasRenderer.ts` | Add drawing logic for 2D footprint/icon of people objects on `FloorPlanCanvas`. |
| `src/lib/utils/hitTesting.ts` | Add hit-test logic for pointer events on people objects. |
| `src/lib/components/editor/FloorPlanCanvas.svelte` | Wire up interactions (single/multi-select drag, select-all, Delete key — free from existing column patterns). |

### Phase 3: 3D Scene Rendering

| File | Action |
|------|--------|
| `src/lib/utils/viewer3d/sceneFloors.ts` (or new `scenePeople.ts`) | Add scene builder function to load GLB models from `/models/people/` and instantiate them at the correct position/rotation. |
| `src/lib/utils/viewer3d/` | Create model registry mapping `modelId` → GLB path. |

### Phase 4: UI / Sidebar

| File | Action |
|------|--------|
| `src/lib/components/sidebar/` | Create `PeoplePanel.svelte` (dedicated panel like `SavedCamerasPanel.svelte`) OR extend `ElementListPanel.svelte` with "People" category. |
| `PropertiesPanel.svelte` | Display/edit person properties when selected. |

### Phase 5: Localization (i18n)

| File | Action |
|------|--------|
| `src/lib/i18n/locales/{en,de,es,zh,ja,ko,fr,pt}.ts` | Add translation keys for: category name ("People"), all 9 display names, tooltips. Must update **all 8 locales** — `npm run check` hard-fails if out of sync. |

### Phase 6: Documentation

| File | Action |
|------|--------|
| `docs/project-package-v1.md` | Document `Person` JSON structure. |
| `docs/handoff-format-v1.md` | Document `Floor.people` field. |
| `docs/skills/openplan3d-plan-authoring/SKILL.md` | Update JSON schema table with `people[]`. |
| `FEATURES.md`, `NEXT.md` | Mention new category. |

### Phase 7: Testing

| Type | Scope |
|------|-------|
| Unit tests | Store CRUD operations, validation logic. |
| Playwright browser tests | 2D canvas placement, dragging, selection, deletion. |
| **Trap**: Playwright serves `build/` folder — rebuild after every source change. |

---

## 3. Key Constraints from AGENTS.md

| Rule | Application |
|------|-------------|
| **Optional fields only** | `Floor.people?` must be optional; preserve unknown fields on load/save for iOS/sibling app compatibility. |
| **600-line file budget** | If `ThreeViewer.svelte` or `FloorPlanCanvas.svelte` grow too large, extract logic to new files under `src/lib/utils/`. |
| **One gesture = one undo step** | Each `addPerson`/`movePerson`/`removePerson` = single undo entry. |
| **Exports independent** | PNG/SVG/PDF/DXF exports must not depend on theme/zoom/selection. |
| **i18n sync** | All 8 locale files must have identical key sets. |

---

## 4. Traps to Avoid

1. **Svelte `$state` proxies** — Use `$state.snapshot` or `$state.raw` for serialization, not `structuredClone`.
2. **Asset paths** — GLB files must be referenced as `/models/people/<filename>.glb` (Vite static asset serving).
3. **Model loading** — GLB loading is async; ensure 3D scene handles loading states gracefully.
4. **Playwright rebuild** — Browser tests run against `build/`, not sources.

---

## 5. Summary

This plan follows the exact architecture used for Saved Cameras (HANDOFF.md): data model → 2D canvas → 3D scene → UI panel → i18n → docs → tests. The "People" category becomes a first-class placeable object type, on par with columns/stairs/furniture/cameras.
