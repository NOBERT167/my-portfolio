# Systems City — homepage scroll world

One persistent Three.js world sits behind the homepage. Native scroll drives the
camera and the world state; the HTML sections stay the real story, and the
fallback.

**World sentence.** Travel from the dark edge of a quiet systems city, past its
full-stack foundation and down the avenue of towers it built, over the bridge of
past roles and through the lattice of tools, to the beacon where a conversation
starts — while the city wakes in violet light.

**Interaction contract.** Scroll owns the camera and global state. Hovering or
focusing a project card lights that project's tower. Nothing captures the wheel.

## Files

| file | role |
| --- | --- |
| `components/world/world-spec.ts` | Chapter ledger (cameras, world channels) and landmark layout |
| `components/world/scroll-conductor.ts` | Native scroll → exact + damped chapter progress |
| `components/world/systems-city.ts` | Renderer, procedural city, landmarks, camera rig, quality governor, teardown |
| `components/world/scroll-world.tsx` | Canvas, boot, theme/reduced-motion sync, card → tower hover |
| `components/world/scroll-world-loader.tsx` | `next/dynamic` with `ssr: false`, so Three.js stays out of SSR and the first bundle |
| `app/globals.css` | `html.has-world` rules: transparent body, translucent section bands, experience scrim |

## Chapter ledger

Chapters map 1:1 to `#main-content > section`, in order. If the section count
changes, the world disables itself (dev console warns) until `CHAPTERS` is updated.

| # | section | landmark | change from previous | wake |
| --- | --- | --- | --- | --- |
| 0 | hero | skyline, distant beacon beam | open approach, camera pitched up so copy reads on sky | .14 |
| 1 | about | stacked core: data / service / interface layers, glowing seams | descend to the plinth | .20 |
| 2 | projects | six project towers, one per showcase card | street level down the avenue | .30 |
| 3 | testimonials | district from above; crowns glow (`district` .6) | crane up 100 m | .34 |
| 4 | experience | cable bridge, one pylon per `EXPERIENCES` entry | swoop down over the river | .36 |
| 5 | skills | rotating lattice of lit nodes | along the right bank | .42 |
| 6 | contact | beacon spire and beam | look up from the plaza | .50 |

Every chapter has a separate portrait/phone camera (`mobile`).

## Visual grammar

- **Units:** 1 unit = 1 m. Floors 3.5 m, windows 2.6 m bays. Avenue along −Z.
- **Palette roles (dark / light):** world dark `#050409` / `#bfb3d3`, structure `#17131d` / `#d6cfe1`, story accent `#b76ae3` / `#7131ad` (the site's `--neon`), warm practical windows `≈#ffad61`.
- **Materials:** one shared `MeshStandardMaterial` extension for all buildings: procedural windows from world position, contact darkening near the ground, glass roughness. No textures.
- **Light:** hemisphere fill + one cool key; practical light is emissive (windows, seams, beacon). No realtime shadows; grounding comes from the shader's base darkening.
- **Atmosphere:** `FogExp2` per chapter, gradient sky dome with a violet glow toward the beacon, camera-relative motes, stars in dark mode only.
- **Motion:** camera damping 4.6 (faster on long jumps, capped near one second), eased inside each segment so the camera settles while a chapter is read. Pointer parallax ≤1.6 m on fine pointers only.

## Budgets (measured in the dev build, 1440×900 at DPR 1.25)

| | measured | target |
| --- | --- | --- |
| frame rate | 43–60 fps | ≥ 60 ideal |
| draw calls | 16–89 per chapter | ≤ 160 desktop / 90 mobile |
| triangles | 8–18k | ≤ 1.2M / 300k |
| 3D chunk (lazy) | 149 KB gzip | not in the critical path |
| time to world | ~1 s after load (warm dev) | page readable immediately |

Quality tiers: `high` (DPR 1.75, 950 filler blocks) and `medium` for coarse pointers,
narrow screens or ≤4 cores/GB (DPR 1.3, 480 blocks). A governor drops DPR in 0.35
steps after sustained frames over 22 ms.

## Fallbacks and access

- No WebGL2, a failed start or a lost context: `html.has-world` is removed and the page renders exactly as before.
- `prefers-reduced-motion`: the camera snaps to the nearest composed chapter, ambient loops stop, and frames render only when something changes.
- The canvas is `aria-hidden` and `pointer-events: none`; every link and control is real HTML.
- Reload part-way down lands directly on the right chapter (no fly-through).

## Debugging

In `npm run dev`, open `/?world-debug` for an overlay (chapter, exact/smooth
progress, fps, calls, triangles, DPR, tier) and a `window.__city` handle
(`highlightProject(i)`, `setTheme(dark)`, `setReducedMotion(v)`). The dev build also
warns in the console if a camera route passes through landmark geometry.

## Changing things

- **Re-frame a chapter:** edit its `camera` / `mobile` pose in `world-spec.ts`; the filler city re-carves itself around the new route and sight lines.
- **Change the showcase projects:** keep `TOWERS` in the same order as `SHOWCASE_TITLES` in `components/projects.tsx` (the hover link maps by card index).
- **Add a homepage section:** add a matching chapter to `CHAPTERS` in the same position.
