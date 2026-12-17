# Camera Manifest v1

Saved cameras exported as one ZIP: settings, DORI coverage (EN 62676-4), and a
1920×1080 capture of each camera's current view. Produced by the **Saved
Cameras** panel's download button.

## Layout

```
manifest.json                  # source of truth (this document)
cameras.csv                    # one row per camera, for spreadsheets
captures/
  01-lobby-cam-a1b2c3d4.png    # 1920×1080, named by index + slug + short id
  02-corridor-e5f6g7h8.png
```

## Envelope (top-level manifest fields)

| Field | Value | Purpose |
|---|---|---|
| `format` | `"openplan3d-camera-manifest"` | Identifies the format so readers can reject unknown versions |
| `version` | `1` | Additive changes bump this |
| `generatedAt` | ISO 8601 UTC string | When the ZIP was built |
| `appVersion` | string | App version that produced the file; `"unknown"` if not injected |
| `standard` | `{ name: "EN 62676-4", thresholdsPxPerMeter: { identify: 250, recognize: 125, observe: 63, detect: 25 } }` | The DORI standard the distances refer to |
| `units` | `{ position: "cm", angles: "deg" }` | Units for the whole file |
| `project` | `{ id, name }` | Identifies the source project |
| `cameras` | array of `ManifestCameraEntry` | One entry per saved camera, ordered by floor level then camera order |

## Camera entry

| Field | Type | Notes |
|---|---|---|
| `floor` | string | Floor name as shown in the editor |
| `floorLevel` | number | Floor level (basements negative, ground = 0) |
| `camera` | string | Camera name (user-editable) |
| `id` | string | Camera id from the project JSON |
| `positionX`, `positionY` | number (cm) | Plan coordinates, same convention as stairs/columns/furniture |
| `heightCm` | number (cm) | Eye height above the floor surface |
| `rotationDeg` | number | Absolute facing angle in degrees, same as stored in `SavedCamera` |
| `pitchDeg` | number | Vertical look angle (negative = down) |
| `fovDeg` | number | Vertical field of view |
| `resolution` | `"720p" \| "1080p" \| "2k" \| "4k" \| "8k" \| "12k" \| "16k" \| "20k"` | Default `"1080p"` when omitted in legacy projects |
| `hFovDeg`, `vFovDeg` | number | Horizontal and vertical FOV in degrees (computed) |
| `pixelsW`, `pixelsH` | number | Rendered sensor size for the chosen resolution (16:9) |
| `identifyM`, `recognizeM`, `observeM`, `detectM` | number (m) | Max distance for each DORI band at that FOV and resolution |
| `captureFile` | string | Relative path inside the ZIP (`captures/<filename>.png`) |
| `capture.status` | `"ok" \| "unavailable"` | `"unavailable"` when the renderer could not be used |
| `capture.error` | string? | Reason when status is `"unavailable"` |

## CSV sidecar

The same data as the camera entry, without the nested capture object. Column
order: `floor, floorLevel, camera, id, positionX, positionY, heightCm,
rotationDeg, pitchDeg, fovDeg, resolution, hFovDeg, vFovDeg, pixelsW, pixelsH,
identifyM, recognizeM, observeM, detectM`. Values with commas, quotes or
newlines are quoted per RFC 4180.

## Filename convention

`<pad>-<slug>-<shortId>.png` where:
- `pad` is the 1-indexed camera number, zero-padded to 2 digits,
- `slug` is the lowercased, NFKD-normalized, filesystem-safe camera name
  (up to 40 chars; empty names skip the slug segment),
- `shortId` is the last 8 characters of the camera id (disambiguates
  same-named cameras on different floors).

## Capture rules

- 1920×1080 PNG (matching the editor's "Capture 1920×1080" button),
- Rendered fresh for every export; no stored capture image is reused,
- Same lighting, materials and theme-independent rules as the editor's
  Interior Camera capture: no markers, no FOV helper, no selection UI,
- Stored without ZIP compression (`STORE`) because PNG is already compressed.

## Graceful degradation

If a render fails (WebGL unavailable, context lost, unsupported browser), the
camera is still included in the manifest with `capture.status: "unavailable"`
and an empty `captures/` entry. The ZIP and the JSON/CSV are still produced,
so the manifest's data value never depends on the fragile rendering part.

## Forward compatibility

- Unknown fields in a v1 entry are ignored.
- New optional fields may be added in v1 (additive only).
- Breaking changes bump `version` to 2.

## Scope decisions

- **Cross-floor camera-name search**: the panel lists cameras by floor, but
  the manifest records every camera on every floor — there is no ambiguity.
- **No DORI ground-projected polygons**: the HUD already shows them live;
  the manifest records the distances only. Polyynomials can be added in v2
  if a downstream consumer needs them.
- **No PDF report**: the CSV serves the spreadsheet workflow; a PDF can be
  added later as a fourth file inside the same ZIP.
