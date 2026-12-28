# AGENTS.md

Instructions for AI agents working in this repository. Read this before changing anything. For the game itself, see [README.md](README.md).

---

## 1. Purpose of the agent

The project is a browser action-survival game: a cyberpsycho wrecks a cyberpunk city, survives police escalation, and levels up between waves. The city is the main character. Full concept in [README.md](README.md).

The agent's job depends on the current task:

- **Documentation or cleanup tasks:** read the project and keep documentation accurate. Do not change game code or assets unless asked.
- **Implementation phases:** follow the orchestration rules in §3 and the roadmap in [README.md](README.md) §10.

When documentation disagrees with code, trust the code and fix the documentation. Mention the mismatch in your report.

---

## 2. Project rules (always apply)

### Language

- All Markdown and docs in this repo are written in **English**.
- In-game text (HUD, buttons, status labels) is in **English**.

### Scope and development discipline

Development rules:

1. Implement one roadmap phase at a time. Do not start the next phase without authorization.
2. Before starting a phase, say briefly what will be built.
3. Do not implement features from future phases.
4. Keep code modular. Avoid unnecessary abstractions.
5. Prefer simple, working solutions. Do not rewrite working systems without a reason.
6. Do not add dependencies unless they are needed.
7. Do not build complex systems for problems that do not exist yet.
8. A phase is done only after it runs, has no compile errors, and has been tested. Compiling alone is not enough.

Gameplay mechanics stay simple: fixed-stat weapons, no crafting, no inventory combinations, no random stats. The only choices outside a run are in the shop: which hacks to buy, how much RAM, and one version of each hack to take along. Ask before adding more of that.

### Destruction scope

- Cars and the building models listed in `DESTRUCTIBLE` (`app/city/config/buildings.ts`, now all eleven) take damage. A new building model stays static until it has a fractured GLB and an entry there.
- Keep building geometry modular and replaceable. Do not hard-code building internals into gameplay code.

### Git

- Stage changes for review. **Do not commit** unless the user explicitly asks.
- Do not commit `game/.next/`, `node_modules/`, or other build output.
- Do not change git config.

---

## 3. Orchestration model (implementation phases)

Follow this model when the user asks you to build a phase.

- The main agent orchestrates. It does not edit code itself.
- Work is delegated to subagents of type **worker**, run **synchronously** (`async: false`). Other agent types and async runs have been unstable.
- Never run several subagents at once. The harness is synchronous.
- Sequence for each phase:
  1. **Planner:** reads and explores, returns instructions. Does not edit code.
  2. **Implementer:** receives the plan and makes the change.
  3. **Validator:** receives the original plan and checks that what was asked is actually there.
- Wait for each subagent to finish and summarise its result before the next step.
- If the context is compacted, re-read this file and the roadmap in [README.md](README.md) §10.

Outside implementation phases, such as this documentation pass, you may do the work directly.

---

## 4. Verification

Run these before reporting a change as done. Do the ones that apply to what changed.

From `game/`:

```bash
bun install          # if dependencies are missing
bun run lint         # ESLint (eslint-config-next)
bun run test         # unit tests (bun test): enemies, collision, layout, player
bun run build        # Next.js production build, catches type errors
bun dev              # manual check at http://localhost:3000
```

Also:

- Check the browser console for errors on the page you touched.
- For visual changes, take screenshots and check the result in the browser.
- Report the actual output. If a check fails or cannot run, say so. Do not claim success.

Known issues are listed in [README.md](README.md) §9. Check them before assuming something is broken.

---

## 5. Next.js rules

These apply to everything under `game/`:

- This is **Next.js 16.5.2**, which has breaking changes from older versions. Before writing Next code, read the relevant guide in `game/node_modules/next/dist/docs/`. Heed deprecation notices.
- This repo keeps one `AGENTS.md` (root) and one `README.md` (root). `next dev` may re-create `game/AGENTS.md`. Delete it instead of committing it.
- Client-side Three.js and Rapier code needs `"use client"` at the top of the file.
- Initialise Rapier with `await RAPIER.init()` before creating a `World`.
- Dispose of WebGL renderers, controls, geometries, materials and textures in effect cleanup. `BuildingCollapseDemo.tsx` shows the pattern.
- Tailwind 4 is set up through the Turbopack loader in `game/next.config.ts`.

---

## 6. Three.js and asset rules

### Units and placement

- **1 Three.js unit = 1 meter.** Y is up. This matches glTF.
- Positions, physics and gameplay code all assume meters.
- Origin: the world origin is at the map centre. Floating origin is not needed for a ~1.5 km map.
- Eye height 1.70 m. Door 2.10 m. Street 14 m curb to curb. Alley 6 m. Block pitch 120 m. See [README.md](README.md) §6.

### Assets

- Source GLBs for the city are in `game/public/3D/`. Real footprints are in [README.md](README.md) §6 and in `ASSETS` in `game/app/city/config/assets.ts`.
- `*_optimized` GLBs require a `DRACOLoader`. Without it, the scene loads empty and the error is silent.
- Every city GLB has a `Ground_Plane` slab (or `Asphalt_grp`, `Ground_Plane_1..3` on the police station) that is not part of the building. Strip meshes whose name starts with `Ground_Plane` or `Asphalt` before measuring or placing. The front of every model is **+Z**.
- `neon_grocery.glb` real size is 49.9 × 26 × 30.6 m, placed at scale 1.0.
- Use the files listed in README §6. Older variants (v1 bank, building, grocery, money tower, heavy `soviet_u_block.glb`) were removed. Do not re-add them.
- `commercial_01` (`game/public/buildings/commercial_01/`) is the fractured demo building. `intact.glb` is the source and must **never be modified**. `collapse.glb` and `metadata.json` are regenerated by the Voronoi skill.
- Metadata convention: `dimensions` and `center` are Blender Z-up (`x=width, y=depth, z=height`). The `*_gltf_yup` fields are glTF Y-up. Use the `_gltf_yup` fields at runtime.

### Destruction and physics

- Destructible blocks are independent Rapier rigid bodies with convex-hull colliders. Use the box half-extents from `metadata.json` as the fallback.
- Use a fixed physics timestep (currently 1/60 s, max 3 sub-steps per frame). Use a seeded RNG (`mulberry32`) for impulses so runs are repeatable. The simulator and the city share `app/city/buildings/fall.ts` and `dust.ts`: check both after a change there.
- Shrink hulls slightly (currently 0.995) so neighbouring cells do not start overlapped.

---

## 7. Blender and the asset pipeline

Blender assets are made in Blender and driven over MCP. The skill library lives in `.claude/skills/`. Start with `blender-director` for pipeline questions, `voronoi-fracture` for destruction, `asset-optimization` before export, and `export-pipeline` for GLB output.

Rules for Blender work:

- Use the Blender MCP tool `execute_blender_code` for Python. Use `look` to check the result visually.
- Find shader nodes by **type**, not by name. Names are localised.
- Do not hard-code enum identifiers. Read them from `bl_rna`.
- Material colours go on shader node inputs. `material.diffuse_color` only affects the viewport.
- `generate_3d`, `generate_image`, `generate_video` and `render_cloud` cost the user money or credits. Use them only when the user asks. `render_cloud` needs confirmation first.
- Keep `intact.glb` unchanged. Back up any `collapse.glb` before replacing it.

---

## 8. Files and folders

| Path | Contents | Edit rules |
|---|---|---|
| `README.md` | Project overview | Keep accurate after structural changes |
| `AGENTS.md` | This file | Update when project rules change |
| `docs/improvements.md` | Code improvements backlog | Analysis only, keep it in step with the code |
| `game/` | The Next.js game | Follow §4 and §5 |
| `game/public/buildings/commercial_01/` | Fractured building source and output, served at `/buildings/commercial_01/` | `intact.glb` is read-only |
| `.claude/skills/` | Agent skill library | Do not edit unless asked |

Temporary and scratch files go outside the repository, or in a folder you will not commit. Do not leave screenshots, reports or `.next` output in tracked folders unless the task asks for them.

---

## 9. Reporting

When you finish a task:

- Say what changed, with file paths.
- Say what you ran to verify it, and the result. Include failures.
- Say what you did **not** verify.
- List decisions you made on the user's behalf.
- If a follow-up is needed, name it. Do not start it without asking.
- Do not claim a phase is complete until the goal for that phase in [README.md](README.md) §10 is met.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
