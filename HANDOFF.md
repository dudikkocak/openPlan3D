# Handoff — Saved Cameras as placeable objects

December 12, 2026. Written for whoever picks this up next (a person or
another AI session) — read this before reading the diffs.

## What this is

The 3D view's "Interior Camera" tool (compose a shot, capture a 1920×1080
render, optionally run it through ✨ AI Render) used to be pure transient
component state — nothing about a camera's position/aim/FOV was ever saved.
This work turns a camera into a real, persisted, placeable object, on par
with stairs and columns: named, listed, re-visitable, editable in place,
undo/redo-able, and saved in project JSON.

## State: done, verified, but not run against the real repo

20 commits (`fb93005` baseline → `63ca36b` HEAD), delivered as patches
`0001`–`0020` plus a combined `0000-combined-all-steps.diff`, all in
`/mnt/user-data/outputs/`. Every commit was checked with a real
`npm run check` (svelte-check) after it landed — **currently 0 errors, 0
warnings** against the full codebase. One store-level behavior (camera pose
persistence) was additionally verified with an isolated test run against
the real `project.ts` store logic, bypassing the UI — see "What's actually
verified" below for exactly what that does and doesn't cover.

**What I could not verify, and why**: the zip this was built from doesn't
include a `tests/` directory (so the project's own unit/browser suites
never ran) or `static/models`/`static/textures` (so `npm run build` fails
on an unrelated, pre-existing asset gap, after transforming all 491 modules
cleanly). Both are almost certainly present in your actual repo checkout —
rerun `npm run build` and `npm test` there before trusting this beyond what
`svelte-check` already confirms.

## How to apply

```
cd <your repo>
git am ..\0001-*.patch ..\0002-*.patch ... ..\0020-*.patch   # in order
```
or, for one shot with no per-commit history:
```
git apply 0000-combined-all-steps.diff
```
If `git am` complains about a stale `.git/rebase-apply` from an earlier
attempt, run `git am --abort` first — that directory is leftover session
state from a previous interrupted run, not a sign anything here is wrong.

## Architecture, in build order

1. **Data model** (`src/lib/models/types.ts`, `src/lib/stores/project.ts`,
   `src/lib/utils/projectValidation.ts`) — `SavedCamera { id, name,
   position, rotation, pitch, height, fov }`, `Floor.cameras?`. `rotation`
   is stored as an *absolute* facing angle in degrees (not the internal
   baseDir+yaw split the live preview uses), so it round-trips through JSON
   cleanly with no THREE.js-specific sign convention leaking into the data.
2. **Store CRUD** (`project.ts`) — `addCamera`/`updateCamera`/
   `removeCamera`/`moveCamera`, plus `activeCameraId` (which saved camera,
   if any, the Interior Camera view currently reflects) and
   `savedCamerasPanelOpen`.
3. **3D rendering** (`sceneFloors.ts`, `interiorCameraMarker.ts`) — two
   distinct visuals that must never both show for the same camera at once
   (see bug #2 below): an idle body+lens-only icon for every camera
   *except* whichever one is active, and the existing full body+lens+FOV-
   cone helper for the active one only.
4. **2D plan** (`canvasRenderer.ts`, `hitTesting.ts`,
   `FloorPlanCanvas.svelte`) — icon, hit-test, single- and multi-select
   drag, select-all, generic Delete-key support — all for free from
   patterns already used by columns.
5. **Panel** (`SavedCamerasPanel.svelte`, new) — list, inline rename via a
   dedicated edit icon (not double-click — see bug #1), delete with
   `confirm()`.
6. **Toolbar + flow** (`ThreeViewer.svelte`) — the camera button now opens
   the Saved Cameras list instead of placing directly; "Add camera" starts
   the existing two-click place-then-aim flow; clicking a saved camera
   loads its pose into the existing preview panel; every preview control
   (sliders, drag-to-look, move arrows, Reposition) writes back to the
   active camera via `syncActiveCamera()`.
7. **i18n** — ~10 new keys, hand-translated into all 8 locales (`en`, `de`,
   `es`, `zh`, `ja`, `ko`, `fr`, `pt`); `npm run check` hard-fails if any
   locale falls out of sync, so this is self-verifying going forward.
8. **Docs** — `FEATURES.md`, `NEXT.md`, the roadmap review doc,
   `docs/handoff-format-v1.md`, and the plan-authoring skill's JSON schema
   table all updated to mention `cameras[]`.

## Real bugs found and fixed along the way (not hypothetical — each has a
## concrete mechanism and a verified fix)

1. **Rename via double-click didn't work.** The whole list row was one
   native `<button onclick={() => onView(cam)}>` with the rename target and
   delete control nested *inside* it. A click on any descendant of a native
   button still bubbles and fires the button's own click — and a
   double-click fires two `click` events *before* the `dblclick` event,
   which nothing inside the row was listening for — so `onView(cam)` fired
   first, every time, reopening the Interior Camera preview instead of
   renaming. Fixed by making the row three sibling controls (view, edit,
   delete), none nested inside another, and dropping double-click entirely.

2. **The active camera's idle icon overlapped its own live FOV helper.**
   `buildCameras()` added an idle icon for every camera unconditionally,
   with no exclusion for whichever one was active; separately,
   `viewSavedCamera()` adds the full live helper at the same position.
   Since selecting a saved camera doesn't mutate the project, nothing ever
   triggered a rebuild to apply any exclusion, so both sat there overlapped
   indefinitely. Fixed with an `excludeId` parameter on `buildCameras()`
   and explicit `rebuildScene(true)` calls at every point the active camera
   changes (`viewSavedCamera`, `closeCamera`, `startAddCamera`, and one
   timing-gap case in the placement-click handler where `addCamera()`'s own
   reactive rebuild runs *before* `activeCameraId` is set to the new id).

3. **A camera placed and only adjusted in the preview — never "aimed" with
   a second click — was silently never saved.** The preview panel opens
   right after the first (position) click, and every preview control
   writes through via `syncActiveCamera()` — but a brand-new camera wasn't
   actually created until the *second* (aim) click. Closing the panel
   before that click lost it entirely. Fixed: the first click now creates
   the saved camera immediately (with a default straight-ahead aim); the
   second click is now purely optional, for a more precise aim.

4. **(Investigated, not conclusively a bug.)** A report that pose edits
   "don't persist" couldn't be reproduced at the store level — an isolated
   test (`addCamera` then three sequential `updateCamera` calls simulating
   FOV, height, and a full position/rotation/pitch change) against the real
   store persisted correctly every time. Likely explanation: bug #1 above —
   every click in a camera's row (not just double-clicks) called
   `onView(cam)`, reloading the camera's *stored* pose over the live
   preview, which would look exactly like a lost edit if the user clicked
   back into the list mid-adjustment. **If this still happens after bug
   #1's fix, it needs a fresh, precise repro** (which control; does the 3D
   view change at all *during* the interaction, or only fail to stick after
   closing and reopening) — don't assume it's fixed on my say-so alone.
   Worth ruling out independently: Look mode (`src/lib/stores/viewOnly.ts`)
   makes every store mutation a silent no-op with just an easy-to-miss
   notice, no error.

## Deliberate scope decisions (not bugs, not forgotten)

- **No 3D move/rotate gizmo for saved cameras.** Repositioning in the 3D
  view is click-to-place only, via the existing "Reposition" button — not
  drag handles. 2D plan dragging (including multi-select) works fine; this
  is 3D-specific.
- **Cameras are per-floor**, like stairs/columns/furniture — matches the
  original screenshot showing the list scoped under "Ground Floor."
- **`ElementListPanel.svelte`/`PropertiesPanel.svelte` untouched** — the
  Saved Cameras panel is the dedicated surface for this object type, as
  originally requested, not folded into the generic element list.
- **No device-orientation/gyroscope look-around** was ever in scope for
  anything built — only the `/view` *plan* (below) considered pan/tilt, and
  even there gyroscope was explicitly flagged as a separate, later item.

## Planned but NOT implemented — `/view` route (see `CAMERA_VIEWER.md`)

A separate design document, committed but deliberately not coded, for a
chrome-free `/view?id=&camera=&full=1` route that renders one saved
camera's shot full-page with pan/tilt-in-place (not OrbitControls — reuses
the editor's existing yaw/pitch drag-to-look math, position and FOV always
locked). Needs two small helpers extracted out of `ThreeViewer.svelte`
first (`computeCameraPose`, currently inline in `updateInteriorCamera()`;
`createStandardLighting`, currently inline light declarations) so the new
route and the editor can't drift apart. Full design, open questions, and
file list are in that document — start there before writing any code for
this route.

## Files touched (28 total; `+995 -112` lines against baseline)

**New files:**
- `src/lib/components/viewer3d/SavedCamerasPanel.svelte`
- `docs/saved-cameras-validation.md`
- `CAMERA_VIEWER.md`
- `HANDOFF.md` (this file)

**Changed:**
- `src/lib/models/types.ts`, `src/lib/stores/project.ts`,
  `src/lib/utils/projectValidation.ts` — data model
- `src/lib/utils/viewer3d/sceneFloors.ts`,
  `src/lib/utils/viewer3d/interiorCameraMarker.ts`,
  `src/lib/utils/viewerPicking.ts` — 3D rendering/picking
- `src/lib/utils/canvasRenderer.ts`, `src/lib/utils/hitTesting.ts`,
  `src/lib/components/editor/FloorPlanCanvas.svelte` — 2D plan
- `src/lib/components/viewer3d/ThreeViewer.svelte` — toolbar, placement
  flow, live write-through, placement indicator, cancel (by far the
  largest single-file diff; read its commits in order, not as one block)
- `src/lib/i18n/locales/{en,de,es,zh,ja,ko,fr,pt}.ts` — i18n
- `FEATURES.md`, `NEXT.md`, `docs/handoff-format-v1.md`,
  `docs/reviews/2026-09-05-current-state-and-roadmap.md`,
  `docs/skills/openplan3d-plan-authoring/SKILL.md` — docs
- `.gitignore` — excludes `node_modules` (added only because `npm install`
  was run in this environment to make `npm run check` possible; harmless,
  but check it doesn't fight whatever your repo already ignores)

**Incidentally touched, not by me:** `package-lock.json` shows a 66-line
removal in the diff — that's `npm install`'s own normalization of the
lockfile against this environment's npm version, not a deliberate change.
Worth a quick look before merging; may be worth reverting if your repo
pins a different lockfile format/npm version.

## Recommended next steps, roughly in order

1. Pull this into your real repo checkout (with `tests/`, `static/models`,
   `static/textures` present) and run `npm run build` and `npm test` for
   real — neither ran to completion in this environment, for reasons
   unrelated to this feature (see "State" above).
2. Write the unit/browser tests listed in
   `docs/saved-cameras-validation.md`'s "Recommended follow-up validation"
   section — they were specified but never written, since this
   environment's archive had no `tests/` directory to add them to.
3. Get a real repro (or a clean bill of health) on bug #4 above before
   considering it closed.
4. If `/view` is still wanted, extract `computeCameraPose` and
   `createStandardLighting` first (useful on their own, reduces risk for
   everything after), then follow `CAMERA_VIEWER.md`.
