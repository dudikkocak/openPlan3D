# Camera Viewer (`/view`) — plan

A dedicated, chrome-free route that renders a single saved camera's shot,
with pan/tilt-in-place. Planning only — nothing in this document is
implemented yet.

## Goal

Given a project and a saved camera's name, show exactly what that camera
sees, continuously rendered, with the ability to look around in place
(pan/tilt) but not move. No editor UI at all.

## Route

```
/view?id=<projectId>&camera=<name>&full=1
```

| Param | Required | Behavior |
|---|---|---|
| `id` | yes | Project id, resolved the same way `/editor` already does: `localStore.load(id)` from `src/lib/services/datastore.ts`. No `id` → error state (see below), never a silent fallback to "whichever project is in storage." |
| `camera` | yes | Case-insensitive exact match against `SavedCamera.name`, searched across **all floors** of the project (camera names aren't enforced unique per floor, so first match wins — not ambiguous-resolved, just documented as first-match). |
| `full` | no | `1`/truthy strips every bit of page chrome (see "Page chrome" below). Omitted or falsy renders the same view inside a minimal branded shell — title plus a link back to the editor — closer to how `src/routes/render-lab/+page.svelte` presents itself. This is the one existing precedent in the codebase for a standalone, non-editor route. |

No other params. No floor param — the camera's own floor is used, implied by
the match.

## Explicit non-goals (decided, not open questions)

- **Position is always locked.** No walking, no strafing, no dolly/zoom.
  Moving the camera's position defeats the purpose of a *saved, named* shot
  — that's what the existing walkthrough mode is for, on a different
  surface, and this route doesn't touch it.
- **FOV is always locked** to the saved camera's stored `fov`. No
  scroll-to-zoom.
- **No `THREE.OrbitControls`.** OrbitControls lets the camera's position
  orbit/dolly around a target, which is exactly the thing being excluded
  above. Pan/tilt here is implemented as yaw/pitch rotation in place,
  reusing the same mechanism the editor's Interior Camera preview already
  uses for its "drag to look around" — not a generic controls library.
- **No camera markers.** The idle body+lens icons and the live FOV helper
  are editing affordances for composing a shot; a presentation render never
  shows them. The new renderer simply never calls `buildCameras()` — this
  isn't a visibility toggle to get right, it's geometry this component
  never builds in the first place.
- **No Saved Cameras panel, no switching cameras from within `/view`.** One
  URL, one camera, one locked position. Viewing a different camera means a
  different URL (`camera=<other name>`).

## Page chrome (`full=1` vs. not)

```html
<svelte:head>
  <title>{camera.name} · {project.name}</title>
  <meta name="robots" content="noindex" />
</svelte:head>
```

- `full=1`: `html, body { margin: 0; height: 100%; overflow: hidden; }`, the
  renderer's host `<div>` at `position: fixed; inset: 0;`. Nothing else on
  the page — no header, no footer, no branding, no back-link.
- Not `full=1`: same component, wrapped in a small shell (title, link back
  to `/editor?id=<projectId>`) — a legitimate lighter-weight "preview page"
  mode, not a half-measure; just the one difference is the surrounding
  chrome, never the rendering itself.

## New component: `CameraViewRenderer.svelte`

A small, new component — **not** `ThreeViewer.svelte`, which is ~4,900
lines of toolbar/Edit Mode/walkthrough/furniture-placement/AI-render/Saved
Cameras panel and far too much weight and risk to reuse or CSS-hide for
this. Takes a `Floor` and a `SavedCamera` as plain props. Responsibilities,
and only these:

1. One `THREE.WebGLRenderer`, sized to its host element (which `full=1`
   makes the full viewport).
2. Scene geometry via the **existing, already-decoupled** builders in
   `src/lib/utils/viewer3d/sceneFloors.ts` (`buildFloorIntoGroup`,
   `buildWallBodies`, etc.) — pure functions taking a `Floor` and a
   `THREE.Group`, no editor-state coupling, safe to call fresh here. Visual
   parity with the editor's own 3D view is automatic, same code.
3. A `THREE.PerspectiveCamera`, positioned once from the saved camera's
   `position`/`height`/`rotation`/`pitch`/`fov` and never moved — only
   re-aimed in place by pan/tilt (below).
4. A `requestAnimationFrame` render loop — continuous, so it reads as a
   live view, not a static screenshot, but with nothing else interactive.
5. No raycasting, no picking, no keyboard shortcuts, no undo/redo, no
   project-store writes of any kind. This component only ever reads the
   `Floor`/`SavedCamera` data it was given.

## Shared helpers to extract (so `/view` and the editor can't drift apart)

Two pieces currently exist only inline inside `ThreeViewer.svelte` and need
pulling out into standalone, reusable functions — both surfaces call the
same code instead of two copies quietly diverging over time:

- **`computeCameraPose(cam, yaw, pitch)`** → `{ position, lookAt, fov }`.
  Today this math (`dirX`/`dirZ` from `cameraBaseDir` + yaw, `lookY` from
  pitch) lives inline in `updateInteriorCamera()`. Proposed home:
  `src/lib/utils/viewer3d/interiorCameraPose.ts`. Both the editor's live
  preview and `CameraViewRenderer.svelte` would call this.
- **`createStandardLighting(scene)`**. Today `ambientLight`/`hemiLight`/
  `sunLight`/`fillLight`/`rimLight` are declared as local component state
  directly inside `ThreeViewer.svelte` (confirmed — not factored out
  anywhere else). Without extracting this, `/view` would have to
  re-derive the light rig by eye and risk a visible mismatch from the
  editor's 3D view.

## Pan/tilt interaction

Reuses the editor's existing drag-to-look mechanism (`ThreeViewer.svelte`'s
Interior Camera preview), not a generic controls library:

```js
onpointermove={(e) => {
  const dx = e.clientX - dragStart.x;
  const dy = e.clientY - dragStart.y;
  yaw = dragStart.yaw + dx * 0.5;
  pitch = clamp(dragStart.pitch - dy * 0.3, -45, 45);
  // recompute lookAt via computeCameraPose(cam, yaw, pitch) and re-aim
  // the camera in place; position and fov never change.
}}
```

- Pointer drag (mouse and touch both get this for free via Pointer Events).
- Pitch clamped to ±45° (matching the editor preview's existing limit) so
  the view can't flip upside down; yaw unclamped (full 360° look-around).
- Position and FOV are read-only inputs to this handler — it only ever
  updates yaw/pitch, recomputes `lookAt` via the shared
  `computeCameraPose`, and re-aims the one fixed-position camera.
- Explicitly out of scope for this pass: device-orientation / gyroscope
  look-around on mobile. That's a meaningfully bigger lift (iOS permission
  prompts, sensor fusion) and would be a separate, later addition on top
  of this, not part of it.

## Data flow (on route load)

1. Parse `id`, `camera`, `full` from the URL.
2. `localStore.load(id)` → project JSON. Not found → error state.
3. Search `project.floors[].cameras` (case-insensitive name match, first
   floor with a match wins) → `{ floor, camera }`. Not found → error state
   naming the camera that wasn't found, not a blank/default view.
4. Mount `CameraViewRenderer` with that `floor`/`camera`, inside either the
   bare (`full=1`) or shelled (not `full=1`) chrome.
5. No further reactivity needed — this route never subscribes to the
   editor's project store at all. It loads once, renders a fixed camera,
   and that's the whole lifecycle (unlike `/editor`, which stays live-bound
   to `currentProject` for ongoing edits).

## Error states

- No `id`, or project not found for `id` → a plain message page (not the
  editor's toast/notice system — this route doesn't import that store
  graph), something like "This project couldn't be found."
- No `camera`, or no camera with that name on any floor → "No camera named
  '<name>' was found in this project." — names it, doesn't fail silently
  into a default/orbit view.

## Files this would touch (for reference — not doing yet)

- `src/routes/view/+page.svelte` — new route, param parsing, loading,
  error states, chrome shell for non-`full` mode.
- `src/lib/components/viewer3d/CameraViewRenderer.svelte` — new, as
  described above.
- `src/lib/utils/viewer3d/interiorCameraPose.ts` — new, `computeCameraPose`
  extracted from `ThreeViewer.svelte`'s `updateInteriorCamera()`.
- `src/lib/utils/viewer3d/sceneLighting.ts` (or similar) — new,
  `createStandardLighting` extracted from `ThreeViewer.svelte`'s light
  declarations.
- `src/lib/components/viewer3d/ThreeViewer.svelte` — changed only to call
  the two extracted helpers instead of its inline versions, so behavior
  there is unchanged, not altered incidentally by this work.

## Open questions for you, not yet decided

- Should `/view` with no `full` param exist at all, or should chrome-vs-not
  simply not be a feature until there's a concrete second use for it? (The
  plan above treats it as "free" since it's just a wrapper, but it's extra
  surface to maintain either way.)
- Is cross-floor camera-name search (first match wins) acceptable, or would
  you rather require unique names, or add an optional `floor=` param to
  disambiguate?
