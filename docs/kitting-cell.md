# Blender-built kitting cell

The default scene is **Kitting cell / Franka Panda / Pack a parts kit**. Use the Scene dropdown to return to the lab or other presets. All four robot choices remain available.

The cell has a beveled laminate worktop, aluminum frame with extrusion slots and mounting hardware, drawers, an ESD work area, a perforated rear panel, four labeled supply bins with spare components, task-light housing, procedure signage, a side staging tray, and an emergency-stop prop. The procedure signage and bin labels are fixed environmental markings and never depend on memory answers or evaluator state. The emergency-stop prop is decorative, not an interactive safety control.

The current implementation improves environmental detail. It uses bundled robot meshes and configurable camera capture; it is not a claim of photorealism or calibrated sensor simulation.

## Files and regeneration

- `assets/scenes/kitting-cell.blend`: editable Blender scene, created with Blender 4.5.12.
- `scripts/create-kitting-cell.py`: reproducible procedural authoring script, including bevels, normals, materials, and geometry export.
- `assets/scenes/kitting-cell.json.gz.b64`: checked-in render asset; 108,176 triangles, ten material batches, about 1.28 MB base64 text.
- `src/scenes/kitting-cell.js`: decodes the asset and creates cached Three.js geometry/materials.
- `src/main.js`: scene selection, visibility, cell framing, exposure, and shadow settings.

This uses Blender's evaluated geometry directly rather than a glTF loader. The exporter combines triangles by material and converts Blender Z-up coordinates to Three.js Y-up metres. Lights/cameras in the `.blend` are useful for editing; the browser uses its own renderer. No Blender runtime is needed to open or rebuild the HTML.

To regenerate using an installed Blender:

```sh
blender --background --python scripts/create-kitting-cell.py
npm run build
```

The isolated Blender Python installation used here can also regenerate it:

```sh
.tools/blender-env/bin/python scripts/create-kitting-cell.py
npm run build
```

For a new environment, `uv venv --python 3.11 .tools/blender-env` followed by `uv pip install --python .tools/blender-env/bin/python bpy==4.5.12` installs the authoring dependency. `.tools/` is ignored. Ordinary builds use the committed asset and do not install Blender. The authoring script recreates the scene; preserve manual `.blend` edits separately before rerunning it.

The finished standalone HTML is approximately 19 MB. A cell instance is created once and hidden/reused across resets to avoid repeatedly rebuilding the static meshes. The lab workbench is hidden only in the cell preset; it remains available for other scenes.

## Precision Lab details

Studio, Photoreal and Cinema add a second Blender layer with beveled fasteners, extrusion channels, supply-bin ribs, an ESD snap and metric markings. The layer adds 33,772 triangles in five batches and loads on the first enhanced draw. The new geometry and signage are procedural, using Blender 4.5.12 and its built-in font. Rebuild only this layer with `blender --background --python scripts/create-kitting-cell.py -- --precision-only`, then run `npm run build`. The checked-in asset is `assets/scenes/precision-lab.json.gz.b64`.

The Panda casting label and textured finger pads use projected materials on the original mesh shapes. The studio uses locally generated HDR panel reflections. Performance and sensor views keep the base cell and robot. The detail layer, hand finish and camera framing do not change collision geometry or pad friction.

The enhanced viewport adds satin Panda link finishes, bearing rings, a mounting flange, rounded polymer blocks, brushed steel, a task strip and workshop cabinets. Photoreal draws a mirrored view clipped at the worktop, then samples it at different roughness levels on the steel and ESD mat.

The visible windows and the HDR environment share a procedural daylight profile. Studio generates the reflection map locally, including ceiling lights and window frames. Seeded texture tiles add grain, polishing marks and fine scratches to steel, a woven pattern to the mat and subtle relief to the molded bins. These effects need no network requests.

In Photoreal, shadow softness varies with the distance between a surface and the object casting the shadow. With ambient occlusion enabled, nearby visible surfaces also contribute a small amount of reflected color. This screen-space approximation depends on the camera and cannot capture off-screen light paths. The renderer filters high-contrast diagonal edges and uses up to four multisamples where supported.

Photoreal snapshots accumulate eight samples in a temporary half-float buffer before tone mapping. Each sample varies the camera projection by less than half a pixel and rotates shadow and occlusion sampling. The camera pose and scene stay fixed during capture. The renderer releases the buffer after export.

The Panda pedestal and wrist collar use smooth procedural profiles in link coordinates. The enhanced view subdivides the six arm link housings once and limits each vertex adjustment to 0.6 mm. The reflections approximate light bouncing off steel and the dark mat. The sensor cameras and Performance view retain the original robot meshes. The rear shelf holds steel blanks, brass bushings and pin connectors. Four spanners hang on the tooling panel under a strip approximated by three light sources. These props are cosmetic and cannot be picked up. They are batched in `src/scenes/tooling.js` and attached with the workshop only during spectator draws. These effects do not add obstacles or extend the simulated gripper.

Run `npm run benchmark:studio` after building to measure the idle Panda cell in a 1920 × 1080 viewport. The report in `reports/studio-benchmark.json` includes the build hash, renderer, startup, frame intervals and pixel density. Refresh rate limits the measured frame rate. Measure active policies separately.

## Physics and experiment boundaries

The worktop's upper surface remains at y=0 and retains the existing 2.8×1.85 m flat-table collision model. Bins, gantry, drawer cabinet, buttons, and staging fixture are **visual-only**. The central manipulation area remains open; this implementation does not simulate picking from the supply bins or placing into the side staging tray. “Pack a parts kit” still uses the existing three task objects and goal positions on the bench. The Scene panel states the visual-fixture limitation.

The cell initializes both renderers at 0.88 exposure. Enhanced spectator draws apply a temporary exposure adjustment. The shadow frustum/bias is tuned for the cell; lab settings are restored when leaving it. Capture still hides path/ghost overlays, and the memory/evaluator interfaces remain separated.

Authored fixtures and task objects have their own collision geometry. A separate lighting task includes a simulated work-light switch. These do not make every decorative fixture interactive.

## Validation

`npm test` includes a nominal SO-101 three-part kit and measured UR5e authored placement checks. `npm run test:browser` exercises all four robots, camera capture and recording; `npm run test:dataset` independently checks the exported images and sensor data.

The nominal SO-101 fixture has completed in 1,176 control steps with approximately 1.59 mm mean final goal distance. This is one scripted rollout, not a reliability estimate across arbitrary objects or seeds. See [validation](validation.md) for the full test scope.

### Industrial details

The Panda's cable follows the hand flange, and each jaw carriage follows its own finger. Procedural roughness and bump maps distinguish enamel, machined metal and rubber. These are visual approximations based on the bundled robot geometry.

In the enhanced views, the kitting blocks have vented sides and a six-contact pattern. The contacts are surface markings. The blocks retain their original box contacts and color targets. Authored trays and fixtures also receive surface finishes. The M10 and M6 examples show numbered bolt seats, plate identification and a ribbed driver sleeve. Choose **Performance** to see the original visuals.
