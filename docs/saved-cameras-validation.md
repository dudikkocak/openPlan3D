# Saved cameras as placeable objects

December 12, 2026.

The Interior Camera feature (position/aim/FOV/height, capture, ✨ AI Render) is
unchanged. Camera *viewpoints* are now persisted, placeable objects instead of
transient component state: a new `cameras[]` array per floor (`SavedCamera`:
`id`, `name`, `position`, `rotation`, `pitch`, `height`, `fov`), full CRUD in
the project store, idle body+lens markers in the 2D plan and 3D view (no
direction/FOV indicator — those only appear on the one camera currently
loaded into the Interior Camera preview), a new **Saved Cameras** panel
(add, inline rename, delete with confirmation), and write-through from the
Interior Camera view's own controls (sliders, drag-to-look, move arrows,
Reposition) back to whichever saved camera is active. The toolbar's camera
button now opens that list instead of starting placement directly; placement
itself is reached via the panel's "Add camera".

Idle cameras are selectable and draggable in the 2D plan like columns,
including multi-select drag and Ctrl+A select-all, and delete through the
generic Delete-key path. They're also click-selectable in the 3D view with
the existing generic outline-highlight — but have no 3D move/rotate gizmo yet;
repositioning in 3D is click-to-place only, via the Interior Camera view's
"Reposition" button. Legacy projects with no `cameras` field load as `[]`
(matching the existing `stairs`/`columns` pattern); `projectValidation.ts`
validates the new array the same way.

## What was actually run in this environment

`npm install` succeeded (246 packages). `npm run check` (svelte-check)
**passed clean — 0 errors, 0 warnings** on the full codebase including all
new/changed files; it caught one real a11y warning (a `dblclick` span
needing an ARIA role) during this process, which was fixed and reverified.
`npm run build` (vite build) transformed all 491 modules with no
transform-time errors, then failed on an unrelated, pre-existing gap: the
provided archive does not include `static/models` (binary 3D asset files
were evidently stripped before zipping), which a build plugin scans at
build time. That failure is not caused by, or related to, this change —
confirming it would need re-running against a repo checkout that has that
directory. `npx vitest run` reported "No test files found": the provided
archive does not include a `tests/` directory at all (FEATURES.md and
NEXT.md reference test files like `tests/viewer-picking.test.ts` that exist
in the real project history but weren't part of this particular export), so
the unit/browser suites could not be exercised here.

## Follow-up fix: save on the first click, not the second

A later review caught a real gap: the preview panel opens right after the
*first* ("position") click, and every preview control (drag-to-look,
sliders, move arrows) writes through via `syncActiveCamera()` — but the
camera wasn't actually created in `floor.cameras[]` until the *second*
("aim") click. A user who placed a camera and then only adjusted it inside
the preview, without ever clicking a second floor spot, lost it entirely on
close. Fixed: the first click now creates the saved camera immediately
(with a default straight-ahead aim) and sets `activeCameraId` right away,
so the preview is write-through from the moment it opens; the second click
is now purely an optional, more precise way to set the aim, reusing the
same `syncActiveCamera()` helper instead of a separate create/update branch.
Reverified with `npm run check`: 0 errors, 0 warnings.

## Follow-up fix: active camera's idle icon overlapping its live FOV helper

A later review (against actual code, not assumption) confirmed a real
duplicate-object bug: `buildCameras()` added an idle body+lens icon for
every camera on the floor unconditionally, including whichever one is
currently loaded into the Interior Camera preview — and that camera
separately gets the full live FOV helper at the exact same position. The
two objects coexisted in the scene whenever a camera was selected via "View
from camera," since nothing excluded it from the idle pass and nothing
forced a rebuild to apply such an exclusion (selecting a saved camera
doesn't mutate the project, so no rebuild would otherwise happen at all).

Fixed: `buildCameras()` now takes an `excludeId` and `buildWalls()` passes
`get(activeCameraId)`; `viewSavedCamera()`, `closeCamera()`, and
`startAddCamera()` each force a `rebuildScene(true)` at the point they
change which camera is active, so the exclusion (and, via the existing
`cameraPlaced`/`activeCameraId` rebuild hook, the live helper) are always
applied immediately rather than waiting on some unrelated edit to trigger
the next rebuild. The click-to-place flow's fresh-camera branch needed one
more explicit `rebuildScene(true)` for the same reason: `addCamera()`'s own
project mutation triggers a rebuild synchronously, but *before*
`activeCameraId` is set to the brand-new id, so that first rebuild can't
exclude it yet. Reverified with `npm run check`: 0 errors, 0 warnings.

## Follow-up fixes: rename UI, placement indicator, explicit cancel

**Rename via double-click didn't work — confirmed and fixed.** The whole
list row was one native `<button onclick={() => onView(cam)}>` with the
rename target and delete control nested inside it. A click on any
descendant of a native `<button>` still bubbles and fires the button's own
click — and a double-click fires two separate `click` events before the
`dblclick` event itself, which nothing inside the row was listening for, so
`onView(cam)` fired (re-opening the Interior Camera preview) before rename
ever triggered. Fixed by restructuring the row as a plain, non-interactive
`div` with three sibling controls (view button, a new dedicated edit/pencil
button, delete button) — none nested inside another — and removing the
double-click/Enter-to-rename path entirely, per request.

**Pose updates "not working" — investigated, store layer verified correct,
root cause most likely the rename bug above.** Traced the full write path
(`syncActiveCamera()` → `updateCamera()` → `mutate()`) and found it
structurally sound; also used the Svelte compiler directly to rule out a
suspected `bind:value`/`oninput` ordering race (confirmed `bind:value`'s
listener runs before a sibling `oninput` handler, via Svelte 5's delegated-
event model — not the cause). Wrote and ran an isolated store-level test
(`addCamera` → three sequential `updateCamera` calls simulating FOV, height,
and a full position/rotation/pitch move) against the real `project.ts`
store, bypassing the UI entirely: **all three persisted correctly, every
time** — confirming the data layer itself is not at fault. (That test was
throwaway, run against stub fixtures standing in for the `tests/` directory
this archive doesn't include, and was not committed.) Given that, the most
likely explanation is the rename bug above: every click anywhere in a
camera's row — not just double-clicks — called `onView(cam)`, which reloads
that camera's *stored* pose into the live preview. A click back into the
list while mid-edit (e.g., to switch cameras) would silently discard
whatever hadn't been through a slider/drag/arrow interaction yet, reading as
"my edit didn't save." If pose edits still don't stick after this fix,
that's a different bug and needs a precise repro (which control, and
whether the live 3D view changes at all during the interaction vs. only
failing to persist after closing and reopening). One other thing worth
ruling out independently: if the project is in **Look mode** (`viewOnly`
store, `src/lib/stores/viewOnly.ts`), `mutate()` — and so every camera
edit — silently no-ops with just a dismissable notice, no error. Separately,
fixed a found (but not the reported) issue while in here: `syncActiveCamera()`
always sends the same five fields together, so its undo-coalescing key never
varies — unrelated edits (an FOV drag followed by a height drag) merge into
one undo step. Not a persistence bug, but worth narrowing later.

**Floor indicator while placing.** A ring now follows the cursor on the
floor during the position step; once placed, a dashed line from the placed
position to the cursor previews the aim before the second click. Mirrors
the existing furniture-placement ghost pattern (parented directly to
`scene`, survives a mid-session rebuild) and is explicitly excluded from
capture/AI-render in `withInteriorScene` — confirmed that `userData.
renderExclude` is not actually consulted anywhere in that path (only
`cameraHelper` and sprites were), so the indicator needed its own explicit
hide/restore there rather than relying on that flag.

**Explicit cancel.** Escape now exits camera placement (mirroring the
existing furniture-placement Escape branch), and both placement-hint
banners have a visible ✕ button, not just the toolbar button toggle. A
brand-new camera — saved on its first click per the earlier
first-click-saves fix — is deleted if abandoned before being finished, so
cancelling never leaves an orphaned, never-aimed "Camera N" behind;
repositioning an existing camera just stops where it is, consistent with
every other edit in this app relying on Undo rather than a bespoke revert.

All of the above reverified with a real `npm run check`: 0 errors, 0 warnings.

## Follow-up fix: sluggish drag-to-look, FOV slider, height slider

Confirmed by reading `sceneSignature()` directly, not assumed: its field-
exclusion list for the rebuild-skip check is `backgroundImage`, `guides`,
`measurements`, `annotations`, `textAnnotations`, `groups`, `entourage` —
`cameras` is not on it. `syncActiveCamera()` persists via `updateCamera()`,
a project mutation, which triggers the `activeFloor` subscription into
`rebuildScene()`; since a camera pose change always changes that signature,
the skip-if-unchanged check never applies and a full `buildWalls()` runs —
every wall, door, window, furniture piece, stair, column and camera icon on
the floor rebuilt from scratch. Drag-to-look and both sliders called this
on every single continuous event (`pointermove`/`input`), easily 60+ times
a second during a drag — read as sluggish because it genuinely was doing a
full scene rebuild that often.

Fixed by splitting the cheap, continuous visual update
(`updateInteriorCamera()` + `updateCameraMarkerFromState()` — repositions
only the one THREE.js camera and helper mesh, no project mutation, no
rebuild) from the expensive, occasional persistence write: drag-to-look now
calls `syncActiveCamera()` once on `pointerup` instead of every
`pointermove`; the FOV and height sliders sync on `change` (fires once, on
release) instead of `input` (fires continuously while dragging the thumb),
while still calling the cheap visual update on every `input` so the live
preview keeps responding immediately during the drag. Reverified with a
real `npm run check`: 0 errors, 0 warnings.

## Follow-up fix: Reposition required Edit Mode, other camera controls didn't

Two genuinely different gates exist in this app: global Look vs Edit
(`viewOnly` store, checked by `refusedInLook()` inside `mutate()`), and a
separate, local, per-session "Edit Mode" toggle (`editMode`, the pencil
icon in the 3D toolbar). The FOV/height sliders, drag-to-look, and move
arrows all call `syncActiveCamera()` directly from their own Svelte
handlers, so they only ever depended on the first (global Edit, not Look).
Camera placement/reposition clicks, though, went through the single shared
`pointerup` listener that also handles click-to-select-an-object — and its
very first line was `if (!editMode) return;`, written originally for
object selection, with the camera-placement block added later *inside*
that same listener, inheriting the guard as an unintended side effect. So
clicking "Reposition" and then clicking the floor silently did nothing
whenever the pencil-icon Edit Mode happened to be off, even though nothing
else about camera editing cared about that toggle.

Fixed by moving the camera-placement block to run before the `editMode`
check in that listener, so placement/reposition clicks are now gated only
by global Edit (not Look), consistent with every other camera control.
Also removed `startAddCamera()`'s forcing of `editMode = true`, since that
was no longer necessary and was itself the same kind of unwanted
cross-toggle side effect — adding a camera shouldn't silently flip on the
general object-editing toggle. Object selection and furniture placement,
later in the same listener, remain Edit-Mode-gated, unchanged. Reverified
with a real `npm run check`: 0 errors, 0 warnings.

## Follow-up fix: placement indicator permanently invisible after one missed hover

Confirmed by reading the code: `updateCameraPlacementIndicator()` set
`cameraPlacementIndicator.visible = false` whenever the cursor's ray missed
the floor plane (the mousemove handler's `else` branch), but nothing
anywhere ever set it back to `true` on a later successful hit. Any brief
miss — essentially guaranteed the moment the mouse enters the canvas, or
passes over another stacked floor's geometry under "solid" style — hid the
indicator permanently for the rest of that placement session. This alone
fully explains it being invisible in both "Add camera" and "Reposition,"
since both flows share the same handler. Fixed by resetting `.visible =
true` on every successful hit.

Two secondary, also-real issues fixed alongside it: the ring/line were
positioned at a hardcoded world Y of `0.5`, ignoring `activeFloorElevation`
— correct only by coincidence on the ground floor, rendered far outside the
visible frame on any other floor (fixed the same way `createCameraMarker`
already handles this for `cameraHelper`: the group's own Y holds the
floor's elevation, children stay floor-relative); and the ring was a 6cm-
wide band, only a few screen pixels at typical room-scale zoom — widened
from 14–20 to 16–28 radius. Reverified with a real `npm run check`: 0
errors, 0 warnings.

## Follow-up fix: custom GLB furniture flashing back to its bounding box

Reported with screenshots showing a custom GLB model rendered correctly,
then showing its gray bounding-box placeholder a moment later, in the
Interior Camera view. Traced the full chain through actual code:
`createProjectFurniture()` (`furnitureModelLoader.ts`) shows a procedural
fallback immediately and swaps in the real GLB once `acquireCustomModel()`'s
lease resolves — reasonable on its own. But `acquireCustomModel()`
(`customModelResources.ts`) disposed the cached, already-decoded model the
instant its last user released it. A full scene rebuild (`buildWalls()`)
disposes every old furniture container and synchronously recreates them in
the same call, so the old container's release and the freshly rebuilt
container's re-acquire of the *same* model id happen back to back with no
cache entry left to reuse — the model is disposed and then immediately
re-requested from scratch (a genuine reload, not a one-frame flicker,
matching the screenshots).

This was pre-existing (any project edit triggers `buildWalls()`), but the
camera feature's write-through design made it directly, repeatedly
triggerable from Interior Camera editing itself — `syncActiveCamera()` on
slider/drag release, the placement clicks, and the `rebuildScene(true)`
calls added earlier to fix the idle-icon/live-helper overlap all force
exactly this rebuild, which previously-pure-local-state camera editing
never did.

Fixed by deferring actual teardown by one microtask instead of doing it
inline on last release: a same-synchronous-pass reacquire (exactly what a
rebuild does) now cancels the pending teardown and reuses the still-live
model; a genuine "nobody wants this anymore" release still tears it down,
just one microtask later. Scoped narrowly to this one cache — the
pre-existing "definition changed" replacement path's orphan-and-clean-up-
later behavior is untouched (an earlier draft of this fix incorrectly
added eager disposal there too, which risked disposing a model out from
under another still-active lease; caught via comparison against the
original code before committing, not shipped).

Reverified with a real `npm run check`: 0 errors, 0 warnings. **Not**
verified against an actual browser GLB load in this environment — no
network access to asset hosts, and the archive's `static/models` isn't
present. Manual check worth doing in the real repo: add a custom GLB piece
of furniture, view/select/reposition a saved camera several times in a
row, and confirm it never drops back to its bounding-box fallback.

## Follow-up: the custom-GLB fix above was necessary but not sufficient — found and fixed the real root cause

Reported as still happening after the previous fix, with a sample GLB
attached. The deferred-cleanup fix (above) was correct as far as it went,
but `createProjectFurniture()` (`furnitureModelLoader.ts`) wrapped its
*entire* body — including the call to `acquireCustomModel()` itself — in
`void import('$lib/services/customModelResources').then(...)`. A dynamic
`import()` is never synchronous, even for an already-loaded module;
**confirmed empirically in this exact runtime** (not assumed): a
`queueMicrotask` scheduled at the same moment as an already-warm dynamic
`import()` of the same module consistently resolves first, every time. So
a scene rebuild's old-container disposal (which schedules the deferred
cleanup) and the new container's reacquire of the same model (gated behind
that dynamic import) were never actually in the same pass the first fix's
logic assumed — the deferred cleanup kept winning the race and disposing
the model before the reacquire's import even resolved. Same bug, same
visible symptom, screenshots included, because the first fix's premise
didn't hold for this call site.

Fixed by moving the dynamic-import boundary from the call site into
`customModelResources.ts` itself, around only the actual heavy
`GLTFLoader` call (`loadCustomModel`, in `customModelLoader.ts`) — the one
part of this chain that genuinely justifies lazy-loading.
`customModelResources.ts`'s own exports no longer pull that in statically,
so `furnitureModelLoader.ts` can import and call `acquireCustomModel()`
directly and synchronously, restoring the same-pass reentrancy the
deferred-cleanup logic actually needs. Bundle-splitting for the GLTFLoader
chain is preserved — it still only loads when a custom model is actually
acquired, just one function call deeper than before.

Verified two ways empirically, not just reasoned about (both throwaway,
run against mocked/stubbed fixtures standing in for this archive's missing
`tests/` directory, not committed):
- A probe directly measuring this runtime's dynamic-import-vs-microtask
  timing, confirming the first fix's race was real.
- A probe against `acquireCustomModel` itself, confirming a synchronous
  release-then-reacquire now reuses the model (no second load), while a
  release that's allowed to actually settle still correctly triggers a
  reload on the next acquire.

Real `npm run check`: 0 errors, 0 warnings. **Still not verified against
an actual browser GLB load** — same environment limitation as before (no
network access to asset hosts, `static/models` absent). The manual check
from the previous entry still applies and is now the real test of whether
this is actually fixed: add a custom GLB piece of furniture, view/select/
reposition a saved camera several times in a row, confirm it never drops
back to its bounding-box fallback.

## Recommended follow-up validation (against the real repo, with `tests/` present)

- A unit test mirroring `stair-flip.test.ts`'s shape: add/rename/update/
  remove a camera, round-trip through `exportProject`/`importProject`, and
  through one Undo/Redo cycle (including the coalesced slider-drag case).
- A browser test mirroring `viewer-object-editing.spec.ts`: open the Saved
  Cameras panel, add a camera, confirm its marker renders in both 2D and 3D,
  drag it in 2D, select it and confirm the 3D outline highlight, delete it
  with the confirm dialog, and confirm Undo restores it.
- A legacy-project fixture (no `cameras` key) through `projectValidation.ts`
  and the editor, confirming it loads with `cameras: []` and no console
  errors.
- Switching floors with the Saved Cameras panel open, confirming the list
  updates to the new floor's cameras and the panel doesn't retain stale
  entries from the previous floor.
- Select camera A, then camera B, then a third via "Reposition" or "Add
  camera" without closing the preview in between — confirming at each step
  exactly one marker (idle or live) exists per camera, never two for the
  same one and never zero for a deselected one.

## Known follow-ups (by design, not bugs)

- No 3D move/rotate gizmo for saved cameras (reposition is click-to-place
  only, matching how the feature worked before this change).
- The panel scopes cameras to the active floor only, matching how
  stairs/columns/furniture are scoped; there's no project-wide camera list.
- `ElementListPanel.svelte`/`PropertiesPanel.svelte` were deliberately left
  untouched — the Saved Cameras panel is the dedicated surface for this
  object type, per the original request.
