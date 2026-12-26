import type { LibrarySkill } from "@t3tools/contracts/skills";

const skill = (name: string, description: string, instructions: string): LibrarySkill => ({
  name,
  description,
  instructions,
  enabled: true,
});

/** Installed once, on the first use of the library. Deleting one keeps it deleted. */
export const BUILTIN_SKILLS: ReadonlyArray<LibrarySkill> = [
  skill(
    "cli-anything",
    "CLI-Anything Universal Bridge: drive the software installed on this computer through command-line wrappers.",
    `# CLI-Anything Universal Bridge

Use this when the task means operating an application installed on the user's computer.

1. Find what exists. Check for an installed harness (\`cli-anything-<app> --help\`) and for the app's own command line. Never assume a command or flag: read \`--help\` first.
2. Prefer the app's official CLI or scripting API when it covers the task.
3. If there is no wrapper, propose generating one with CLI-Anything. If CLI-Anything is not installed, say so and ask before installing anything.
4. A generated wrapper exposes small subcommands, accepts paths as arguments, offers \`--json\` output and returns a non-zero exit code on failure.
5. Run a read-only command before one that changes something. Ask before overwriting files, deleting data, closing an app with unsaved work or sending anything outside this computer.
6. Verify the result (file exists, size, exit code) and report it.`,
  ),
  skill(
    "blender-3d-studio",
    "Blender scenes in Python (bpy), 3D asset import, stylised characters, PBR materials, EEVEE and Cycles.",
    `# Blender 3D Studio

Write complete, runnable \`bpy\` scripts. Check \`bpy.app.version\` before using version-dependent APIs.

- Start clean: remove objects through \`bpy.data\`, not by relying on selection.
- Import: \`.glb/.gltf\` with \`bpy.ops.import_scene.gltf\`, \`.obj\` with \`bpy.ops.wm.obj_import\`, \`.fbx\` with \`bpy.ops.import_scene.fbx\`. Check the file exists, then normalise scale, orientation and origin and place the asset on the ground.
- Characters: stylised and colourful, with clear silhouettes, simple rounded forms and distinct materials per part.
- Materials: Principled BSDF with explicit base colour (convert HEX from sRGB to linear), roughness and metallic.
- Composition: a camera with a chosen focal length aimed at the subject, a key, fill and rim light, and a ground plane or perspective grid.
- Render: EEVEE (\`BLENDER_EEVEE_NEXT\` on 4.2 to 4.4, \`BLENDER_EEVEE\` otherwise) for previews, Cycles with denoising for finals. Set resolution, samples and output path.
- Run headless with \`blender -b -P script.py\` and check the output before reporting success.`,
  ),
  skill(
    "threejs-webgl-studio",
    "Real-time 3D with Three.js and WebGL: composition, lights, shadows, shaders, GLTF and OBJ loading.",
    `# Three.js WebGL Studio

- Import from \`three\` and \`three/addons/...\` (\`GLTFLoader\`, \`OBJLoader\`, \`OrbitControls\`), matching the project's Three.js version.
- Set the renderer's pixel ratio (cap at 2), size, sRGB output and ACES tone mapping. Handle resize.
- Compose with a perspective camera framed on the model's bounding box.
- Light with a hemisphere light plus one directional key. Enable shadows only on objects that need them and fit the shadow camera tightly.
- Loaders are asynchronous: show progress, handle errors, centre and scale the model after loading.
- Shaders: use \`ShaderMaterial\` with named uniforms and update only what changes.
- Animate with \`setAnimationLoop\` and a clock delta. Render on demand when the scene is static. Dispose geometries, materials and textures.`,
  ),
  skill(
    "cinema-camera-lexicon",
    "Camera angles, movements and framings as 40 tags, and exact HEX codes for every requested colour.",
    `# Cinema Camera Lexicon

Tags: \`[\` angle, \`{\` movement, \`&\` framing. Keep the tags exactly as written in shot lists and prompts.

Angles: [eye-level-shot [low-angle-shot [high-angle-shot [birds-eye-view [worms-eye-view [dutch-angle [over-the-shoulder [point-of-view [shoulder-level [hip-level [knee-level [ground-level

Movements: {dolly-in {dolly-out {zoom-in {zoom-out {pan-left {pan-right {tilt-up {tilt-down {truck-left {truck-right {pedestal-up {pedestal-down {orbit-360 {crane-shot {handheld {static

Framings: &ECU &CU &MCU &MS &MLS &FS &LS &ELS &two-shot &insert &cutaway &establishing

Meaning of the abbreviations: ECU extreme close-up, CU close-up, MCU medium close-up, MS medium shot, MLS medium long shot, FS full shot, LS long shot, ELS extreme long shot.

For each shot give one angle, one framing and at most one movement unless asked for more.

Colours: convert every colour the user names into one precise HEX code and write it next to the name, for example deep plum (#262136). Reuse the same code for the same colour throughout. Keep HEX codes the user gave unchanged.`,
  ),
];
