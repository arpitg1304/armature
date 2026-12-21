# Studio reference

[Documentation](README.md) · [Open Studio](https://arpitg1304.github.io/armature/) · [Agent authoring](agent-authoring.md)

![Studio with a Panda in the kitting cell, task controls and camera previews](images/armature-studio.png)

Studio opens with a Franka Panda in a [Blender-built kitting cell](kitting-cell.md). To try a smaller arm, select **SO-101** under **Setup → Presets → Robot & environment**, choose **Pack a parts kit** and run the task. The same selector offers UR5e and xArm 6. Availability of individual skills depends on the arm.

## Workspace and camera controls

- **View** offers Orbit, Front, Overhead, Fixture close-up, Gripper close-up and Wide bench. The gripper preset frames the current tool location once. **Restore view** returns to the pose from before the first preset.
- Click a camera thumbnail or use **Cameras → Enlarge camera preview**. Switch between overhead and wrist images. Escape closes the larger view and returns focus. Magnification preserves the recorded resolution.
- Drag the sidebar edge to resize it. Double-click to restore the default width. Keyboard users can focus the divider and use arrow keys or Home.
- The browser remembers sidebar width, visible panels, accordion sections, recorder expansion and collapsed thumbnails. Robot, task and experiment settings have separate lifecycles. **Tools → Reset workspace preferences** preserves bookmarks.

### Robot bookmarks

Open **Tools → Robot bookmarks** to save, rename or delete a joint and gripper pose. Each robot has its own bookmarks in this browser. **Move to pose** uses the kinematic servos in joint space, without collision planning. Use **Stop move** to pause and reset ended episodes before moving.

Export or import JSON for the selected robot. Imports check robot identity, joint names, units and servo limits. On a name conflict Studio adds a suffix and preserves the original.

### Rendering quality

Under **Lights → Workspace quality**, choose a rendering profile. The setting lasts until reload.

| Profile | Workspace and PNG snapshots |
| --- | --- |
| Studio | Default kitting-cell textures and simulated light-panel reflections |
| Performance | Original finishes with capped pixel density and shadow resolution |
| Photoreal | Live kitting-cell reflections, soft shadows across the bench and storage, screen-space bounce light, edge smoothing and depth-based background blur |
| Cinema | Studio finishes with higher snapshot resolution and optional depth effects |

For a lower camera angle choose **View → Product view**. Append `?view=photoreal` to the Studio URL to launch the default Panda workcell with both settings. The new profile renders an additional mirrored view of the workcell. Switch to Studio if interaction slows down.

In **Photoreal**, click **Snapshot** to save a PNG at the current render resolution. Studio combines eight slightly offset samples of the same pose to smooth edges and shadows. Capture may briefly interrupt live playback. Other profiles export a single view.

**Contact shadows** fade as parts lift. In Cinema and Photoreal, **Ambient occlusion** and **Focus on gripper** use the current frame on WebGL 2 devices with floating-point color buffers. Unsupported devices keep Studio lighting. The **Cinema** toolbar button controls slow camera orbit independently of this profile.

View presets and workspace quality leave sensor calibration, recorded RGB and physics unchanged. Work lights and sensor exposure affect the images captured by cameras.

### Policy playback

Python policy playback starts in Photoreal when supported. Use **Replay quality** next to the view selector to lower GPU load. Calibrated camera angles reconstruct the recorded poses using the project's camera mounts and intrinsics. They bypass spectator postprocessing and do not reproduce recorded pixels.

For an embedded viewer, call `const view = window.armature.createPolicyView(canvas, project, { quality: "photoreal" })`. Read `view.quality` for the active profile after fallback. Call `view.setQuality("performance")` and redraw with `view.draw(frames, index, "cell")` to change profiles while paused. Release its WebGL context with `view.dispose()` when closing the viewer.

## Collision geometry and inertia

In **Lights → Inspect live collisions**, green outlines mark part proxies, orange marks finger bodies, and blue marks authored, insertion and trial fixtures. Pink dots show the mass centres of dynamic bodies. The overlay reads live solver shapes and offsets. It disappears during replay, memory tasks and sensor capture.

The inertia model uses uniform solid boxes, spheres and cylinders at the configured mass and scale. The spool excludes overlap between the core and flanges. The bottle places all mass in its filled barrel and treats the neck and cap as massless. Imported compound boxes use Cannon's bounding-box approximation. Surface friction, object identity and sensor appearance remain separate from inertia. Re-run older non-box experiments when comparing results across builds.

The [industrial workbench](agent-authoring.md#industrial-workbench) has a continuous contact surface. Open [Industrial packing](../examples/industrial-packing.json) in Composer to inspect the slotted mounting plates. The [machined fixture guide](agent-authoring.md#machined-fixtures-and-array-loading) explains bore clearance and edge approximations.

### Experimental coupled contacts

In **Tools → Robot physics**, choose **Coupled friction** with kinematic control and reset. In the JavaScript console use `armature.reset({contactModel: "coupled"})`. Existing demonstrations and recipes default to legacy contacts. Dynamic Panda uses its own solver configuration.

The coupled solver limits each pair of tangential impulses to a disk scaled by the current normal impulse. It uses one friction coefficient for sticking and sliding, compliant fingertip contacts and a separate correction for overlap with static surfaces. The model omits explicit torsional and rolling resistance. Kinematic fingers lack calibrated motor and total force limits. Discrete collision detection can allow transient penetration.

### Physics lab

After the standard [local build](../README.md#build-locally), generate both reports with Node. Generation needs no browser or server.

| Command | Open locally |
| --- | --- |
| `npm run test:physics` | `reports/physics-lab.html` |
| `npm run test:contacts` | `reports/physics-lab-coupled.html` |

Compare five Panda trials before changing a policy or dataset. Select a metric and drag the timeline or use the arrow keys to inspect individual control ticks. Cyan marks bilateral finger contact. The accompanying JSON files retain the samples.

The report distinguishes regression checks from deviations against ideal physics. The incline fixture rotates gravity, the impact test disables damping and the hold test tracks relative vertical displacement. For insertion, the report sums the magnitudes of contact equation multipliers for peg and fixture and takes the maximum across eight substeps. Treat spikes as solver diagnostics. Kinematic control cannot measure payload-dependent motor sag.

## Research and validation

Append `?memory=1` to the Studio URL to expose the memory experiments. The memory interface separates privileged evaluator data from policy observations. Debug overlays stay out of recorded RGB. The general simulator API exposes privileged state, so isolate policy inputs for blind evaluation.

The [dataset checks](validation.md#independent-dataset-checks) independently read Parquet files and PNGs from the LeRobot v3-style export. Stock LeRobot loading and training remain unverified. Phone pairing requires a separate backend and client outside this repository.

From the repository root, use Node.js 22+ and a local Chrome installation for browser checks.

```sh
npm ci
npm run build
npm test
npm run test:browser
npm run test:display
npm run test:stress-ui
npm run benchmark:motion
```

The browser suite covers simulation, authoring, sensors, recording and research tasks. Display checks exercise quality profiles and RGB isolation. The stress suite covers worker sweeps, export, replay and reproduction. The motion benchmark measures a moving Panda with live sensor refresh.

Use `npm run build:pages` and `npm run test:pages` to check the static site. GitHub Actions tests pull requests and deploys successful pushes to `main`. See [deployment](deployment.md), [validation](validation.md), [architecture](architecture.md) and [research directions](next-improvements.md).
