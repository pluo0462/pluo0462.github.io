# Repository Guidelines

## GitHub Pages Compatibility (Mandatory)

Every change must keep the full application deployable as a static GitHub Pages project site at `https://<owner>.github.io/<repository>/`. Changes that break this requirement must not be merged.

- All user-facing features must work without a runtime backend, server-side routing, or directory listings. Resolve assets, templates, workers, and data URLs relative to the deployed project path.
- The Pages build must publish the repository's top-level JSON saves from `save/` and generate `save/manifest.json`. Use this index for default loading and the built-in map library. With no explicit seed, load the first valid save in natural filename order or generate a map if none is usable.
- Keep repository saves read-only. Preserve browser-local IndexedDB copies and JSON import and export for personal saves.
- For changes affecting deployment, assets, routing, or saves, run `node scripts/build-pages.js <new-output-directory>` and serve the generated site under a project subpath. Verify affected features in a browser and test startup with both an empty index and a valid repository save.

## Project Structure

Astral Atlas is a static browser app. All HTML, JavaScript, and CSS files live at the repository root. The app draws maps with SVG and shares `style.css` across pages.

- `index.html` and `overview.js` display and edit sectors. The legacy `overview.html` redirects to `index.html`.
- `planner.html` and `app.js` handle route planning. `galaxy.js` contains graph traversal logic.
- `system.html` and `system.js` display individual star systems.
- `star-system.js` defines the data model, `galaxy-generator.js` generates seeded sectors, and `sector-store.js` saves edits to browser local storage.
- `star-map.js`, `label-layout.js`, and `map-viewport.js` handle rendering, label placement, and navigation.

These pages use classic scripts that share globals. Load dependencies before their callers on every affected page.

## Local Development

No dependency installation or build step is required. Run these commands from the repository root.

- `python -m http.server 8000 --bind 127.0.0.1` serves the app at `http://127.0.0.1:8000/`.
- `node --check app.js` checks JavaScript syntax without executing browser code. Repeat for each changed script.

## Coding Style

Use two-space indentation, double-quoted JavaScript strings, and semicolons. Prefer `const` for stable bindings and `let` for reassignment. Use camelCase for functions and variables, PascalCase for classes, and kebab-case for multiword filenames. Keep UI text and explanatory comments in Chinese. No formatter or linter is configured.

## Manual Testing

There is no automated test suite or coverage threshold. Check affected flows in a browser and watch the console for errors.

1. Load a fresh seed twice with the same star count. Verify identical names and positions.
2. Pan, zoom, and fit the map. Check label placement at different scales.
3. Add a star, reload the same sector, and confirm the edit persists.
4. Test shortest routes and reachable range in the planner. Open a system and verify its details.

## Commits and Pull Requests

Recent commits use version-only subjects such as `V1.4` and `V1.5`. Follow that pattern for releases. In pull requests, describe the change, link related issues, and list manual checks. Include screenshots for visual changes and the seed and star count for reproducible map issues.
