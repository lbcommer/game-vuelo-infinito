# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

"Vuelo infinito" is a browser flight game (Three.js, WebGL2, raw GLSL) over an endless procedurally generated world. UI text, code comments, commit messages and docs are in Spanish; keep them that way.

## Commands

```sh
npm install
npm run build        # bundles src/ into index.html (minified) and dist/vuelo.html
npm run dev          # same, unminified; one-shot build, not a server or watcher
npx serve .          # play it
node herramientas/capturas.cjs herramientas/ejemplo.json   # scripted screenshots to dist/capturas/ (needs Playwright)
node herramientas/iconos.cjs                               # regenerates favicon and home-screen icons (needs Playwright)
```

There are no tests and no linter. Verify changes by building and taking screenshots.

- The root `index.html` is generated **and committed**. Edit `src/` (the page template is `src/index.html`), then run `npm run build` and commit the result. `npm run dev` also overwrites the root `index.html`, so do a normal build before committing.
- `dist/` is git-ignored. `dist/vuelo.html` is the same page without doctype or head tags, for publishing as a Claude artifact. The doctype, viewport and icon tags live in `build.mjs`.

### Screenshots and scripted checks

`capturas.cjs` opens the built root `index.html` (so build first) with software WebGL, and runs a list of jobs from a JSON file: `{name, w, h, dpr, q, url, js, nos}`. `js` runs with `N` = `window.NAVE`, the debug handle exported at the end of `src/main.js`; a returned value is printed, and `nos` skips the screenshot. Shader compile errors and page errors are printed to the console. Keep jobs that share size, quality and URL next to each other so the page is reused; small sizes with `q: "movil"` render much faster.

Useful on `NAVE`: `tod` (hour), `jump({x,z,yaw,agl,...})`, `setMode('fuera'|'cabina'|'mapa')`, `custom` (free camera), `sim(seconds)` (fly without drawing), `frame(dt)`, `begin('libre'|'misiones')`, `exit()`, `pause(bool)`, `mis` (the missions object: `mis.start(n)`, `mis.fire()`, `mis.step(dt, true)`), `mus` and `snd` (music and sound), `wx` (weather: `wx.set('lluvia', true)` applies it at once, `wx.strike(dist, side)`), `useSeed('text')` (switch to that seed's world; `''` returns to the original), `shot()` (draw one fully synchronous frame), `scan(cx,cz,tx)` (sample a 256×256 area of the world to find places).

URL parameters: `q=movil|alta` (quality preset), `hora=17.5`, `semilla=<text>` (generated world), `mundo=<key in WORLDS>`, `tiempo=despejado|nublado|lluvia|tormenta|arcoiris|arena|ceniza` (fixed weather), `auto` (autopilot), `shot` (no main loop; draw only through `NAVE`).

## Architecture

**A world is data.** `src/worlds.js` holds parameter objects (seed, biome bias, colours, atmosphere, start). `makeWorld(text)` derives one deterministically from a seed (text → 32-bit hash → PRNG): a landscape `kind` plus an optional compatible `alt`, listed in `NAMES`. Changing the order or number of its `r()` calls, or anything in `world()`, changes every world already shared by link, so treat both as a public format. `setWorld()` in `main.js` swaps worlds without reloading: `applyWorld()` writes the uniforms, everything read back from the GPU is invalidated (`epoch` discards readbacks in flight) and `findStart()` picks a scenic start. New parameters go in `BASE` with a value that leaves `primero`, the hand-made default, pixel-identical. World parameters become uniforms, and all terrain comes from one GLSL function, `world(vec2 p)` in `glsl_terrain.js`. It returns `(height, erosion, packed biome weights, cold)`. Height below 0 is water. In volcanic worlds (`uVolc`) the mountain slot becomes `volcanoH()` and the erosion channel carries lava instead (`0.5 + 2·lava`). The cone lottery in `volcanoH()` is repeated on the CPU by `plumes.js` to place smoke, so change both together. Biome order is always dunes, canyon, mountain, jungle; the last three are packed 8 bits each in the third channel and dunes is the remainder. `sample()` in `main.js` unpacks this format on the CPU, so change both sides together.

**The CPU has no terrain function.** Every height the game logic needs is read back from the GPU. `doProbe` renders `world()` to a 64×64 patch (10 m per texel) ahead of the ship, and `sample(x,z)` interpolates it for collision, terrain avoidance, dust, camera clearance and zone name. It is only valid near the ship (it clamps at the edges). The map and `scan` use the same `GEN_PROBE` shader. Readbacks are async in the main loop and synchronous when drawing with `shot()`; the `sync`/`snap` arguments select this.

**Terrain is a clipmap** (`terrain.js`). `L` concentric levels, each twice the size of the previous one, are stored as layers of three toroidal array textures: height (`uH`), normal/erosion/curvature (`uNrm`) and sun shadow/occlusion (`uLit`). When the ship moves, only the newly exposed strips are regenerated, in the order height, normal, light. Light is also refreshed continuously in bands, because the sun moves. Shaders declare per-level arrays of 10, which caps `L`. `world()` drops octaves too small for the level's `uTexel` through `oct()`.

**Coordinates.** `st` (ship state) and dust are in absolute world metres, in JS doubles. Everything drawn is relative to `terr.origin`, which snaps along with the ship, so subtract the origin before handing positions to a shader. Shaders that need stable world patterns get wrapped offsets such as `uWp` (origin mod 4096) and `uCloudO`.

**Shared uniforms.** `S` in `main.js` is one object of uniforms spread into almost every material, so updating `S.x.value` reaches all of them. The matching GLSL declarations are in `COMMON` (sky, light, haze) and `CLIP` (clipmap access) in `glsl_scene.js`. Materials are `RawShaderMaterial` with GLSL3; the ship and cockpit (`ship.js`) mostly use standard Three.js materials.

**Frame** (`draw` in `main.js`): sky table, sun and exposure (`updateSky`) → clipmap update → ship shadow and probe → camera (`place`) → world scene → clear depth → ship scene with its own near-plane camera (`camIn`) → bloom and final tone mapping (`post`). Map mode skips the scene and draws `MAP_FRAG` plus a 2D canvas overlay (`#ov`). Trees and rocks are an instanced grid around the camera, placed on the terrain in the vertex shader. Cockpit screens and HUD are 2D canvases used as textures.

**Game modes** (`main.js`): `begin('libre'|'misiones')` leaves the menu, `exit()` returns to it, and `setPause` freezes the loop (nothing is stepped or drawn; the last frame stays on the canvas). Behind the menu the ship flies itself.

**Missions** (`missions.js`, `targets.js`, `glsl_missions.js`). `Missions` owns targets, missiles, particles (`Fx`), aiming markers and map icons; everything is a no-op while `mis.on` is false, so free flight is unaffected. `KINDS` in `targets.js` is the single table of target types (hit points, radii, flat ground needed, geometry, names); adding a type means an entry there plus an icon in `mapIcon`. Positions follow the same absolute/origin split as the ship. Since `sample()` only works near the ship, target sites and missile terrain-following read `world()` at arbitrary points through `GEN_POINTS`. Targets take their ground height from the clipmap in the vertex shader, so they sit on whatever level is drawn; their shadows are the same mesh projected onto the terrain, using the stencil buffer to avoid double darkening. `uClear`/`uNC` keep trees and rocks off target sites (at most 10, the array size). The `#ov` canvas is shared by the map overlay and the markers.

**Weather** (`weather.js`, `glsl_weather.js`). `SKIES` lists the states; `step(dt)` eases a few numbers (`cov`, `gloom`, `rain`, `storm`, `wet`, `powder`, `flake`) towards the current one, `push()` copies them to uniforms declared in `COMMON`, and `choose()` picks the next state from the biome under the ship and the world's `sky` factors; `skies` lists the states the N key may show. Snow versus rain depends on `st.cold`. With everything at 0 the image is identical to having no weather; keep it so. `updateSky` keeps the clear-sky light read from the GPU in `skyUp`/`skyHor` and applies `gloomy()` on top (the same formula exists in GLSL); lightning is added to the ambient uniforms later, in `wx.place`, so it never reaches the exposure. Precipitation is drawn in `shipScene` so the hull and cockpit occlude it.

The sandstorm is a slab of dust between two vertical planes (`uSandW`: wind direction and distances from the camera to the front and the tail), integrated analytically by `sandy()` at the end of `aerial()` and of the sky shader. `wx.lo`/`wx.hi` move those planes, relative to the ship; `wx.dust` is how deep the ship is in it. The rainbow (`bow()`) is added in the same two places. Raindrops on the canopy are drawn in `POST_FINAL`: an invisible mesh in `shipScene` writes alpha 8 where glass is visible, and the final pass refracts the image there, so other materials must not write large alpha values.

**Quality.** The `PRE` presets in `main.js` (`movil`, `alta`) set clipmap size, MSAA, pixel ratio and vegetation density; the main loop also adjusts render scale to the measured frame time. Check visual changes in both presets, since `movil` also compiles the terrain shader with different defines.

**Sound** (`audio.js`) is fully synthesized with Web Audio and driven each frame by `st`. **Music** (`music.js`) plays only in free flight, on its own bus with its own on/off, and lowers the effects level (`snd.setLevel`) while it plays. `PIECES` (chords), `THEMES` (melodies) and `FORM` (sections and layer intensities) are the score; `writeBar` schedules one bar at a time about 1.5 s ahead from `update()`. It takes any audio context, so it can be rendered and measured with an `OfflineAudioContext`.

## Status

First prototype. Frame rate, sound and tilt control are still unverified on a real iPhone, missions included (tilt needs HTTPS). Known weak spots: trees seen very close, and some rivers that get cut off.
