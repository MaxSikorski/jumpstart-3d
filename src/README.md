# src/: who owns which file

Read this before editing a file here or merging a new release from the JumpStart original.
The app is his MIT-licensed JumpStart 3D plus our additions (AGPL-3.0-only from build 24, see `NOTICE.md`).
Every change we make inside his code is a short block marked `// jumpstart-3d:`, so a new release can merge around it.
Counts below are `grep -c "jumpstart-3d:"` as of build 24; re-check with that command.

## 1. Ours: own modules, edit freely
Files the JumpStart original never shipped. Their first line usually says what they do. Keep them separate; do not fold them into its files.

| File | What it does |
|---|---|
| `shapefit.js` | Fits boxes, cylinders, cones, spheres, wedges and prisms to closed meshes for Make editable |
| `apicontract.js` | Versioned scripting API call and property manifest |
| `teach.js` | Short, safe values for API error messages |
| `kernelhints.js` | Suggestions for recognized geometry-engine errors |
| `embed.js` | Cross-origin temporary-design message channel |
| `lsguard.js` | Layerscape project guard: `cleanLayerscape(d)` keeps only embedded pictures, whole-number ids, hex colours, plain words and numbers from a diorama (doc.layerscape, a saved or opened project) before the JumpStart original's `layerscape.html` opens it, or refuses it (`layerscape.js` and `layerscape.html` call it); it drops layers no piece uses and throws an Error saying why when the used layers would need more than about 300 MB. `layerscape.js` keeps a refused or unreadable diorama in the design until the user agrees to replace it |
| `safeurl.js` | Shared embedded raster URL rule and load-time removal of unsafe media and sketch pictures; runtime video blobs never come from project data |
| `dragarrow.js` | Shared outlined pull arrow for Extrude and Offset face: theme colours, pixel sizing and shaft/head picking |
| `meshdetail.js` | Mesh detail menu: Normal, Fine, Extra fine, custom up to 32x |
| `params.js` | Named parameters that drive sketch and feature sizes |
| `projstore.js` | Designs kept in IndexedDB, with a localStorage fallback |
| `meshstore.js` | Shared mesh payloads, used-asset pruning and portable project assets |
| `folder.js` | Copies of designs in a folder the user picks |
| `backupnudge.js` | Gentle, optional backup reminder for the single file |
| `remote.js` | "Your server" tab: designs on a WebDAV server |
| `sharelink.js` | Share link: a small design inside a web address |
| `holepattern.js` | Rows, staggered rows or a circle of holes on a face |
| `fillopen.js` | Fill openings, the geometry: finds the openings in a flat face (vents, slots, holes, logos) and rebuilds the part's faces without them, no boolean; runs in the worker and in Node |
| `fillopenings.js` | Fill openings, the panel: click a flat face, outlines of every opening, click one to keep it open, Fill; one `fillopen` feature, editable from the timeline |
| `fillpick.js` | Plain helpers for that panel (`openingAt`: which opening is under a point; the keep-open matching), with no DOM so Node tests import them |
| `facebox.js` | Box on face (Beginner): click a flat face, drag a rectangle with live sizes, set the height (out, into or both ways); adds a plain box body on the face |
| `gears.js` | Spur, rack and bevel gears |
| `nameplate.js` | A plate sized to its text, raised or cut in |
| `knurl.js` | Knurled knobs |
| `spring.js` | Compression springs |
| `sketchmirror.js` | Sketch Mirror (M, Modify group): copies picked shapes across a line, the X or Y axis or the origin; `mirrorEnts` is the pure maths, the rest is the tool's clicks and panel box |
| `sketchsolve.js` | Sketch solver: one least-squares solve over the whole sketch, the rank count of what is still free (`sketchDof`), and the plain-English clash words; `editVerdict` (refuse, keep with a note, or allow an old clash to stay); `constraints.js` re-exports it in one marked block |
| `badgelayout.js` | Constraint badges: where each sits on screen (`layoutBadges`) so none lands on another badge, a corner or a dimension label; pure maths, no DOM |
| `bridgehistory.js`, `designdiff.js` | Page-memory checkpoints, undoable restore and pure readable design diffs |
| `bridge.js` | `window.JS3D`, the scripting API (see `BRIDGE.md`) |
| `bridgecad.js` | The Advanced CAD calls of `JS3D` (sketch, extrude, revolve, fillet, chamfer, shell, hole, pattern, faces, edges): reads the built shape into a world-frame topology, writes the same sketches and features the Advanced dialogs write |
| `cadselect.js` | Face and edge selectors (`top`, `>z`, `edges of top and (>x or <x)`, ...): the parser and evaluator, pure |
| `cadsketch.js` | Sketch shapes (rect, roundrect, circle, slot, polygon, polyline, line) as points, entities, constraints and dimensions with no degrees of freedom left, and the default profile choice; pure |
| `runscript.js` | Open/Export > Run script... |
| `chat.js`, `chattools.js`, `chatproviders.js` | Chat inside the app: panel, tools, four model providers |
| `loadui.js` | Engine-load note, splash, service-worker registration |
| `helperfonts.js` | Gives a helper page (FlexiGen, Mesh to STEP, Chisel) the self-hosted fonts and inserts the shared three.js (`withFonts(html, three)`) |
| `morefonts.js` | The JumpStart original's 140 extra Text fonts, read from his `fonts_more.js` as data (`helperAsset`). Their names are in the app (`build.mjs` `__MORE_FONTS__`), so every picker lists them at once; a font's data comes the first time a text uses it: on the site 42 share one file the service worker saves after the engine is ready and each of the other 98 is its own file, the single file has all inline. A body waits only for its own fonts, and so do exports and questions to the engine (`kernelClient.js` `waitFor`); a failed load says so once and that text builds in Rounded sans |
| `lazyload.js` | Code that loads on first use: one shared import, and a failed load that works again on the next click |
| `showwhole.js` | Shows a maker's new object whole, beside its dialog, unless you moved the view |
| `makerguard.js` | Cleans the saved settings of the Fitted Case, Lamp, Gameboard and Trophy makers, for their dialogs and for share links |
| `fontguard.js` | Checks a font of your own, or one inside an opened design, before anything parses it: size, count, key, damaged tables, tables made to hang or fill the memory |
| `helperpages.js` | Helper pages and helper data load on demand. `helperAsset("<file>")` returns the text of `helpers/<file>` (`Promise<string>`, any file type: the caller parses it): inline in the single file, else fetched once from the site's `helpers/` folder (it gives up after 30 s without data; if the network fails it tries the service worker's cache, which covers the first visit before the worker controls the page) and kept in memory. A failure is a plain `Error` and is forgotten, so a retry starts fresh. Each file on the site starts with a `js3d-build:<id>` line; an id other than the app's gives an error with `skew: true` (`helperFailText` turns it into "A newer version was installed: reload"). `helperPage("chisel" \| "flexigen" \| "meshstep")` is a page plus the shared three.js and the fonts, ready for `srcdoc`. `helperLoadingNote(onClose)` is the "Loading…" label with a Close button and Escape; `note.done()` removes it. To add a page or data file: put it in `src/`, list it in `tools/helper-files.mjs` with a mode (`"precache"`: the service worker saves it at install, for offline; `"on-use"`: saved the first time it is fetched), then import it in `helperpages.js` and add it to `INLINE`. The site's `app.js` gets the import as `""`, the single file the text. The call sites in `chisel.js`, `flexigen.js` and `meshstep.js` are one marked block each |
| `report.js` | Report a problem (prefilled GitHub issue link) |
| `gltf.js`, `paint3mf.js`, `objimport.js` | glTF export, pre-painted 3MF, OBJ import |
| `partsimport.js`, `partsbodies.js` | Multi-part OBJ and GLB parsing and body creation |
| `combinesplit.js` | Group and Combine leave one body per new piece, and say so when a cut removed nothing (`cutRemovedNothing`) |
| `pieces.js` | What counts as a near-empty film among the pieces of a cut (thickness test) |
| `directedit.js` | Direct edit: a finished sketch's shape lights up under the pointer; a click opens Extrude on it, a drag pulls it up or down (a shape drawn on a body, pulled down, cuts it); the idle handlers of both modes call it, the Extrude panel does the work |
| `pivot.js`, `fineturn.js`, `rotationui.js` | Movable pivot (its gizmo moves by `app.moveStep()`), status-bar Turn control, shared rotation helpers |
| `perfpanel.js` | Hidden rebuild-times panel (Ctrl+Alt+P or `?perf`) |
| `simpleabout.js` | Community About dialog, update check, help and support links |
| `phonefit.js` | Long menus scroll inside the window with a fade while more items are below; 44 px touch targets on touch screens for Save, Undo, Redo, view buttons, view-cube arrows and status-bar controls |
| `phonesheet.js` | Simple’s selected-shape sheet on a phone opens collapsed with the name and size; tap or pull to open it, sized to keep the shape in view; exports pull handling and sheet sizing reused by Simple Advanced’s Browser · Timeline sheet |
| `a11ynames.js` | Icon-only buttons or controls with a tooltip but no name get the tooltip as an aria-label, at start and when controls are added later |
| `simplemode.js` | Simple \| Original switch in the top bar, the stored choice (`jumpstart.face`, `?face=`), the Simple top bar with Customize and Your designs, Beginner tool rail, selected-shape panel, print check and searchable More panel, and the one-time Try Simple card |
| `simpleadvanced.js` | Simple Advanced rail, sketch rail, More and workspaces; Browser and Timeline panel with section controls, Timeline edit hint, pencil buttons and inline errors; phone sheet pulls open sized to keep the model in view; in Simple, a lesson's panel moves below a studio window's toolbar (the Lathe's) while one is open |
| `dropimport.js` | Drop a model file anywhere on the page: "Drop to import" note, then `app.advanced.openModelFile` (the Import button's own entry); also guards the Chisel, FlexiGen and Mesh to STEP frames |
| `insertpart.js` | Supplier links, a model drop card and optional watching of a chosen folder for downloaded parts |
| `drawingprojection.js` | Bodies as DXF drawing, the geometry (runs in the worker and in Node): OpenCascade's exact hidden-line removal (`HLRBRep_Algo`) per view (Top, Front, Right), keeping visible sharp edges and silhouettes; lines, circles and arcs stay true, other curves become polylines (0.01 mm); `cleanCurves` (run on the page) drops duplicates and merges touching collinear lines; over `FACE_LIMIT` (1500) faces a drawing is refused before it starts. `kernel.js` `drawingViews` and a `drawing` worker message (with a `drawingView` progress message per view) are marked blocks |
| `drawingclient.js` | Bodies as DXF drawing, the temporary worker (like `codecadclient.js`): a fresh engine per drawing with the design's imported files and fonts, terminated after the answer, on Cancel, or after 2 minutes, so the design's own worker never waits behind a drawing |
| `bodydrawing.js` | Bodies as DXF drawing (Open/Export menu): the dialog (views, scale, mm or inches, overall sizes), refuses imported meshes by name, lays out Top above Front and Right beside it, adds the size lines and labels, writes the file with `dxf.js` `writeDXF` (marked blocks there: inch units, TEXT); `drawBodies` is shared with `JS3D.drawing` |
| `bridgegen.js` | JS3D generator calls: Box Maker sets, gear sets, library hardware, textures, DXF drawings, written as the dialogs write them |
| `genopts.js` | Their option checks and bevel and helical pair placement, pure |
| `sendslicer.js` | Send to slicer (Open/Export menu): the Export > 3MF bytes handed to the slicer: a download on a computer, the share sheet on a phone or tablet that can share files; a one-time tip on making .3mf open in OrcaSlicer, PrusaSlicer, Cura or Bambu Studio |
| `importtoast.js` | Import units: a closed mesh of known units (3MF, OBJ and STL from 6 mm up) comes in at once; the note with its size, repairs and mm / cm / in buttons (one undo step); the dialog stays for open or non-manifold meshes and STL or OBJ under 6 mm; the note also has a CAD faces… shortcut to Mesh to STEP |
| `stepload.js` | Checked STEP transfer, one fresh-reader healing retry, scoped build stages, Normal-only dense STEP angular policy; all face centers remain exact |
| `stepprogress.js` | STEP import sessions, stage/elapsed panel, current-mesh completion checks and timeout formatting |
| `meshpreview.js` | Import preview: an imported mesh shows at once as a see-through "Preparing…" copy of the file's own triangles while the solid is built; display only, so every tool still sees an unbuilt body |
| `bridgeinspect.js` | Inspect calls on JS3D |
| `bridgespec.js` | Read-only JS3D part spec bridge |
| `checkspec.js` | Part spec validation and measurement |
| `inspectgeo.js` | Pure mesh maths and the Ready-to-print rule `checkPrint`, Node-tested; Simple mode may reuse it |
| `printcheck.js` | Pure world bounds, plate fit, bed contact and print verdict calculations; `curvedBottom` (a round bottom resting on the plate: a sphere, a cylinder on its side, a cone tip down) |
| `placebeside.js` | Where a clicked shape goes when its drop spot is taken: beside the rightmost shape, 5 mm apart, on the plate; pure |
| `facesnap.js`, `facedrag.js` | Face snap: a Beginner drag lands on the face under the pointer (top: rests on it; side: turns to stand out of it). `facesnap.js` is the pure maths (no DOM, no three.js); `facedrag.js` is the glue the move drag calls |
| `makersload.js` | Opens the Trophy, Fitted Case, Lamp and Gameboard makers: one shared import each on first use, a busy note, a plain error and a retry |
| `fitcasecmd.js`, `lampcmd.js`, `gameboardcmd.js` | Those makers' dialogs, moved out of his `advanced.js` so they load on first use (his code, our marked lines); on a port, compare them with his `advanced.js` |
| `sketchshapesload.js` | Loads the ready-made sketch shapes (`sketchshapes.js` and its data) when the Shapes tool is first picked |
| `escapekey.js` | Escape closes the dialog in front, or an open menu or Simple panel, and nothing else (Grok review, build 36); full-window studios keep their own Escape |
| `codecad.js` | Code CAD dialog and `JS3D.codeCad`: replicad code builds one solid in a temporary worker and is added as a STEP body that keeps its recipe as inert text; runs again only on Update |
| `codecad-worker.js` | Code CAD, worker side: locks the temporary worker down (no network, storage or extra scripts), builds one closed solid and proves its STEP reads back; not a full sandbox |
| `overhang.js`, `printerpresets.js`, `printerpreview.js` | Overhang rule, printer list labels and saved plate, plate and overhang shading |
| `tutorial_data_community.js` | Community tutorials (built on his `tutorial_data.js`) |
| `meshbool.js` | Joins, cuts and combines that involve an imported mesh run on Manifold (triangle-mesh engine, `third_party/manifold-3d/`) instead of OpenCascade. `startManifold()` / `manifoldReady()` load it (the worker starts it on a mesh asset; a failed or 15 s stuck start ends in a kept error and OpenCascade does the booleans); `kernel.js` calls it from marked blocks (`import` + `initMeshBool`, the top of `evalNode`, `buildBodies`, `clearCache`). `meshBody` draws a meshy body from a Manifold (`meshEngine: "manifold"`); `meshBrep` builds a B-rep from it on demand; a refusal runs today's OpenCascade code (`meshEngine: "occt-fallback"`). Corners of a moved operand go back to the decimal they were written as, through the matrix in doubles, to float32 once (so a moved mesh still meets a box set on its face); `simplify(1e-5)`, cavities kept with the solid around them, closed-by-position check, films dropped |
| `sw.js` | Service worker, site only (see section 4) |

## 2. The JumpStart original's, with our marked blocks
Edit only as short `// jumpstart-3d:` blocks next to his code. Most markers: `advanced.js` 153, `projects.js` 60, `app.js` 94, `beginner.js` 43, `index.html` 49, `kernel.js` 21, `printsim.js` 15, `viewport.js` 13, `kernelClient.js` 12, `store.js` 10, `sketcher.js` 14.
`fasteners.js` (since 2.8.1.3 his Fasteners parts library, `fastenerCmd` in `advanced.js`): our marked blocks add UNF sizes, the tap cutter, left-hand threads and the ISO minor-diameter nut bore, and at the bottom our `JS3D.fastener` builder (bolt, nut, threaded rod, tap cutter: its own tested shapes); the dialog's print offset per part, hand, turns guard and F8 spacing are marked blocks in `fastenerCmd`.
Few markers (1 to 5): `layerscape.js`, `layerscape.html` and `lsimport.js` (Layerscape, from 2.9.8.9: the on-demand page and `lsguard.js` checks), `dxf.js` (body drawing: inch units and TEXT in `writeDXF`), `inflate.js`, `icons.js`, `tutorials.js`, `tutorial_data.js`, `dims.js`, `facepat.js`, `meshimport.js`, `ops.js`, `voxel.js`, `constraints.js`, `lathe.js`, `recovery.js`, `scene.js`, `worker.js`, `version.js`, `util.js` (our `IS_ANDROID`, `LOW_MEMORY` and `cloneDoc`); from 3.0.8.63 to 3.0.8.90 `fitbox.js` (Fitted Case), `trophy.js`, `lampsim.js` (Light it up), `honeycomb.js` (Paper Honeycomb), `revolveaxis.js` (where a Revolve turns), `chatbuilder.js` (the offline Chat Builder, off until turned on), `dowelforge.js` and `dowelforge.html` (Dowel Connector Forge; its page runs in a sandboxed frame without our origin).
`kernel.js` also holds our boolean fix (with one in replicad's `operations.ts`) and exports STEP as bytes through replicad's `exportShapeSTEPBytes` (our block in its `export.ts`: Safari cannot read a Blob made inside the single file's engine worker); `version.js` holds the community build number that `/ship` bumps.

## 3. The JumpStart original's, untouched
No markers. On a port, take his new version whole. Do not "tidy" these.
`arch.js`, `archflood.js`, `archland.js`, `archplan.js`, `archweather.js`, `tutorial_arch.js` (Architect), `cam.js`, `camcore.js`, `camworker.js` (CAM Studio), `cosbody.js`, `coscut.js`, `cosforge.js`, `cosmesh.js`, `cosparts.js` (CosForge, from 2.6), `carve.js` (Chip Carving, from 2.7.5), `sdfshell.js` (Shell for any shape, from 2.7.7), `bins.js` (Bin & Box Maker), `hinges.js` (Quick Hinge), `gcode.js` and `motion.js` (3D Print Sim G-code and Orca-style print times), `sglass.js` and `stainedglass.js` (Stained Glass Studio), `archwin.js` (Architect windows), `floorplan.js` (Floor Planner window), `fonts_more.js` (the extra Text fonts, 42 at first and 140 since 3.0.8.71, made by `tools/make_fonts.py`; the others from 2.7.8 to 2.8.1.3), `gameboard.js` and `lampmaker.js` (the Gameboard and Lamp parts), `shapekit.js`, `sketchshapes.js`, `sketchshapes_more.js` and `sketchshapes_data.js` (Sketch > Shapes; the data is made by `tools/make_sketch_shapes.mjs`; all from 3.0.8.63 to 3.0.8.90), `archfurn.js`, `archmore.js`, `archanimals.js`, `archextras.js` (Architect furniture, luxury, food, people, greenhouses, animals, stairs, railings, porches), `gearlib.js` (his `gears.js`, the gear library behind Insert → Gears; renamed here because our `gears.js` is the Gear dialog: a merge must map his `gears.js` to `gearlib.js`), `meshcache.js` and `meshpack.js` (built meshes kept in IndexedDB and in project files), `neon.js` (Neon Sign Builder window; one marked block: its page loads on first use, like `floorplan.js`), `tutorial_pro.js` and `tutorial_chisel.js` (his ten Advanced/Expert and twelve Chisel tutorials; all from 2.8.1.4 to 2.9.3), `appearance.js`, `bricks.js`, `chisel.js`, `fea.js`, `flexigen.js`, `fonts.js`, `importers.js`, `licenses.js`, `measure.js`, `media.js`, `meshstep.js`, `pipecoil.js`, `projector.js`, `puffy.js`, `regions.js`, `render.js`, `section.js`, `simulate.js`, `sketch3d.js`, `textgeo.js`, `texture.js`, `texture_themes.js` (the 50 picture textures: Seasons, Holidays, Celebrations, Animals; from 2.9.8.2), `theme.js`, `thickline.js`, `trace.js`, `tutorial_anims.js`, `tutorial_data_more.js`, `units.js`; the `fontsub/` fonts. From 2.9.8.3 to 2.9.8.9.8: `colorlitho.js` (Colour Lithophane Studio), `jigs.js` (Jig Maker), `laser.js` (laser cut files), `photo3d.js` (picture to 3D, helmet photos), `ribkey.js` (Rib and Keyhole slot), `tutorial_lamps.js` (13 lamp and workshop lessons).

## 4. Special files
- `occt-gz.wasm` (7.2 MB): the OpenCascade kernel, gzipped. The worker fetches it on the site; the single file carries it as base64. If upstream's wasm changes, `tools/upstream-merge.mjs` only reports it: re-gzip with `gzip -9 -n`.
- `../third_party/manifold-3d/`: the Manifold engine (manifold-3d 3.5.4), vendored: the package's glue, its wasm as a gzipped base64 string in `wasm.js`, our loader `index.js`. It rides inside `docs/worker.js` and the single file (about +225 KB gzipped); `build.mjs` and `sw.js` needed no change. Regenerate with `tools/vendor-manifold.mjs`; the README there has the hashes.
- `layerscape.html` (430 KB, from 2.9.8.9; the JumpStart original's Layerscape page, a whole HTML document shown in a same-origin frame by `layerscape.js`) is an "on-use" helper file like the Neon Sign Builder: fetched the first time Layerscape opens on the site, inline in the single file. Every project it opens goes through `lsguard.js` first.
- `neon.html` (120 KB, from 2.9.1; made by `tools/make_neon.py`, which leaves the shared three.js out as for Chisel) is an "on-use" helper file like the Floor Planner: fetched the first time Simulate → Signs opens it, inline in the single file.
- `floorplan.html` (1 MB, from 2.8.1.2) and `fonts_more.js` (6 MB, 140 fonts): helper files (`tools/helper-files.mjs`), not in the site's `app.js`; the single file has them inline. On the site `fonts_more.js` is cut in two (`splitFonts`): 42 fonts stay one "precache" file (1.9 MB, saved quietly by the service worker once the engine is ready) and each of the other 98 is an "on-use" file in `helpers/fonts/`, fetched when a text uses it (`morefonts.js`), `floorplan.html` is "on-use" (fetched the first time the Floor Planner opens, `floorplan.js`, marked block). `floorplan.html` is the Floor Planner page with three.js r128 built in, made by `tools/make_floorplan.py` (see `tools/README-helpers.md`); nothing in it loads from the web.
- `flexigen.html`, `meshstep.html`, `chisel.html`: built helper pages, with `helper-three.html` as the generated shared three.js, all committed. The single file carries them inline; the site's `app.js` does not: `build.mjs` writes them to `docs/helpers/`, `helperpages.js` fetches each the first time it opens, and `sw.js` caches them after the engine is ready (offline works; "on-use" files are cached when first fetched). Rebuild steps: `tools/README-helpers.md`.
- `sw.js`: site only. `build.mjs` copies it to `docs/sw.js` with a version hash and fills `FONTS`, `HELPERS` and `ON_USE` with the files in `docs/fonts/` and `docs/helpers/`. Never remove it from the site (a 404 keeps the old worker serving its cache forever).
- `camworker.js`: `build.mjs` bundles it in memory for CAM Studio's Blob worker. `camworker.bundle.txt` is gitignored; a stale copy can never win.
- Images, `manifest.webmanifest`, `webfonts.css`, `fonts/`: static assets that the build copies.

## 5. How a new upstream release comes in
```
node tools/upstream-merge.mjs --base <last source zip> --new <new source zip>
```
It three-way merges each file (his old, our current, his new) in a new `upstream-<version>` worktree, never commits, and writes a plain-English report. Add `--dry-run` to look first. The source zips live on the `upstream-originals` GitHub release (latest: 2.5.1). After a merge: resolve conflicts around our markers, `node build.mjs`, `npm test`.
