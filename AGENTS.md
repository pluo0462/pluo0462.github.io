# Repository Guidelines

## GitHub Pages Compatibility (Mandatory)

Every change must keep the full application deployable as a static GitHub Pages project site at `https://<owner>.github.io/<repository>/`. Changes that break this requirement must not be merged.

- All user-facing features must work without a runtime backend, server-side routing, or directory listings. Resolve assets, templates, workers, and data URLs relative to the deployed project path.
- The Pages build must publish the repository's top-level JSON saves from `save/` and generate `save/manifest.json`. Use this index for default loading and the built-in map library. With no explicit seed, load the first valid save in natural filename order or generate a map if none is usable.
- Keep repository saves read-only. Preserve browser-local IndexedDB copies and JSON import and export for personal saves.
- For changes affecting deployment, assets, routing, or saves, run `node scripts/build-pages.js <new-output-directory>` and serve the generated site under a project subpath. Verify affected features in a browser and test startup with both an empty index and a valid repository save.

## Project Structure

Astral Atlas is a static single-page app with hash routing and SVG maps. Start with `index.html` for script order, global controls, and the inline overview template.

- `core/application.js` starts the app. `core/map-state.js` manages shared `Atlas` state and the active document. `core/router.js` loads templates, mounts views, and handles browser history. Bind view listeners to the supplied abort signal and release other resources on unmount.
- `overview.js` displays the sector. `app.js` implements the route planner using the breadth-first searches in `galaxy.js`. `system.js`, `system-editor.js`, `system-interaction.js`, and `system-profile.js` handle system and body details, editing, interaction, and derived profiles.
- `planner.html`, `system.html`, `planet.html`, and `editor/index.html` supply `<template id="view">` and redirect direct visits to the app. Planets and asteroid belts share a template. The legacy `overview.html` redirects to `index.html`.
- `star-system.js` defines entities and `galaxy-generator.js` generates seeded sectors. `core/map-document.js` owns the map, derived indexes, revisions, and serialization. Use document commands for edits so validation, undo/redo in `core/map-history.js`, and view notifications stay consistent. IDs can be sparse after deletion. Look up stars with `galaxy.byId`.
- `core/spatial-geometry.js` provides distance, bounds, and box queries. `core/map-selection.js` constructs and normalizes star and route selections. Use `SpatialGeometry` and `MapSelection` directly across views. Keep these modules independent of the DOM and editor.
- Load `core/drawing-geometry.js` after spatial geometry and before `core/drawing-commands.js`. The latter owns `Drawing`, including layer data, annotations, regions, validation, and detachment. Keep these scripts usable without `AtlasEditor` in the migration page and standalone drawing tests.
- `core/map-placement.js` provides position checks shared by gesture previews and final commands. `core/map-commands.js` owns star, route, and batch changes and record replay. Submit edits through `MapDocument.execute`. Keep the data layer usable without editor scripts or browser UI.
- Load `core/route-rules.js` before network analysis, route commands, and validation. Use `RouteRules.key` for undirected edge lookups and `RouteRules.maxAdditions` for the batch limit. Preserve edge order and orientation during import and history replay. Keep the worker's script imports in sync.
- `editor/editor.js` assembles the editor. The editor owns interaction state, gestures, inspectors, drawing controls, and export UI. Keep group statistics and deletion previews in `editor/editor-selection.js`. `core/network-analysis.js` provides graph analysis and `editor/network-worker.js` runs background tasks.
- Load `ui/dom.js` before `ui/controls.js` and both before view scripts. Use `AtlasUI.el` for ID lookup and `AtlasUI.element(parent, tag, text, className)` for plain text nodes. Use `AtlasUI.button` for actions, `AtlasUI.submit` for form submission, and `AtlasUI.stats(parent, rows)` for definition lists. Keep validation, focus, and draft handling in the caller.
- `paint/` contains SVG rendering, label layout, viewports, overlays, and map export. `style.css` provides shared styles. View and menu styles live in `system.css`, `editor/`, and `files/`.

Classic scripts share globals. Load dependencies before callers in `index.html`. When changing dependencies, check worker imports, test fixtures that load scripts explicitly, and the directories and file types copied by `scripts/build-pages.js`.

## Maps and Saves

- An explicit `?seed=AT-01&count=80` generates a sector directly. A seed URL recreates the initial sector only. Keep edits in memory until the user saves a local copy or exports JSON.
- `core/map-validator.js` validates map and system data. `core/map-format.js` owns version selection, serialization, and the 32 MiB UTF-8 limit. Keep document operations independent of `files/`, Blob, and the DOM. Preserve V1–V5 compatibility and test export followed by reimport. See `save/README.md` for format and naming details.
- `files/map-io.js` handles default loading and JSON transfer. Use `MapIO.readBuiltin` for repository maps and `MapIO.snapshot` for downloads and local copies. The file menu owns export acknowledgement. Cancelling confirmation during replacement must preserve the dirty state.
- `files/save-library.js` manages read-only built-in maps and personal IndexedDB copies. Keep summary and content writes in one transaction and preserve version checks across tabs. `files/file-menu.js` and `files/file-dialog.js` handle file actions and prompts. `migration/` provides a separate legacy export tool.
- The source `save/manifest.json` uses `"source": "directory"` for local development. Keep this configuration in the source tree. The Pages build writes a separate `files` array in the output directory. An empty array is a valid index.

## Local Development

Local development needs no dependency installation or build step. Run commands from the repository root. The Pages workflow uses Node.js 24.

- `python -m http.server 8000 --bind 127.0.0.1` serves the app at `http://127.0.0.1:8000/`.
- `node --check app.js` checks JavaScript syntax without executing browser code. Repeat for each changed script.
- `node --test` discovers the Node test suites. Run a focused suite with a command such as `node --test editor/editor.test.js`. The Pages workflow in `.github/workflows/pages.yml` names test files explicitly. Include new suites there so they run before deployment.
- To test a Pages build, choose an unused directory such as `_site-check`, run `node scripts/build-pages.js _site-check`, and serve the repository root with the Python command above. Open `http://127.0.0.1:8000/_site-check/`. Prepare test saves in an isolated fixture or temporary checkout. Keep generated output out of commits.

## Coding Style

Use two-space indentation, double-quoted JavaScript strings, and semicolons. Prefer `const` for stable bindings and `let` for reassignment. Use camelCase for functions and variables, PascalCase for classes, and kebab-case for multiword filenames. Keep UI text and explanatory comments in Chinese. No formatter or linter is configured.

## Manual Testing

Check affected flows in a browser and watch the console and network requests for errors.

1. Load a fresh seed twice with the same star count. Verify identical names and positions.
2. Pan, zoom, and fit the map. Check label placement at different scales.
3. Add a star, undo and redo the edit, then save a local copy. Reload and reopen the copy from the library. Verify the same edit survives JSON export and reimport.
4. Test shortest routes and reachable range in the planner. Open a system and verify its details. Check back and forward navigation with pending edits.
5. For drawing or image export changes, open `http://127.0.0.1:8000/editor/drawing-export.test.html` on the source server. The Pages build excludes test files.
6. For Pages startup checks, open the project subpath without a seed. Verify generation with an empty index and loading with a valid built-in save. Check that an explicit seed overrides the save.

## Commits and Pull Requests

Use version-only subjects such as `V1.4` and `V1.5` for releases. In pull requests, describe the change, link related issues, and list automated and manual checks. Include screenshots for visual changes and the seed and star count for reproducible map issues.
