# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A plain static HTML/CSS/JavaScript site hosted on GitHub Pages — no build step, no npm, no static-site generator. Files are served directly from the `main` branch at `https://treytomes.github.io`. The only external runtime dependency is **TWGL.js** (Tiny WebGL), loaded via CDN (a TODO item is to remove it entirely).

## Development

Open any `.html` file directly in a browser, or serve locally with any static file server:

```bash
./serve.sh        # default port 8080
./serve.sh 3000   # custom port
```

No compilation, transpilation, or installation steps needed.

## Architecture

### WebGL1 Framework (`games/framework/`)

All WebGL demos are built on a hand-rolled framework. The entry point is [games/framework/bootstrap.js](games/framework/bootstrap.js), which exports a `GameCanvas` base class and an `initialize()` function.

**Lifecycle pattern** — each demo extends `GameCanvas` and overrides:
- `onInit()` — one-time WebGL setup
- `onUpdate(time)` — game logic tick
- `onRender(time)` — draw call
- `onMouseDown/Up/Move(x, y, buttons)` — input (mouse and touch both mapped)

```js
import { GameCanvas, initialize } from './framework/bootstrap.js';
class MyDemo extends GameCanvas { ... }
window.addEventListener('load', () => initialize(new MyDemo()));
```

Each demo HTML loads TWGL from CDN as a plain `<script>`, then `framework/helper.js` as a plain script, then the demo `.js` as `type="module"`.

### Rendering Pipeline

Two-pass WebGL render:
1. **First pass** — writes pixel indices into a low-resolution virtual framebuffer (default 256×224, SNES resolution), then maps through a 256-entry RGBA palette texture.
2. **Second pass** — scales the low-res texture up to the full canvas, optionally applying CRT/scanline/barrel-distortion shader effects.

The palette is a `Uint8Array` of size `PALETTE_SIZE = 256`; palette-cycling effects are achieved by mutating it per frame.

### High-Performance 4K Demos

The `*_4K` variants ([games/conway_life_4K.js](games/conway_life_4K.js), [games/plasma_ripples_4K.js](games/plasma_ripples_4K.js)) bypass the CPU framebuffer entirely and run purely in GLSL shaders. Conway's Life uses a ping-pong framebuffer pattern: two full-resolution textures alternate between being the source and the render target each frame.

### Pre-K World

A separately-compiled Godot game (WebAssembly export) at [games/pre-k-world/](games/pre-k-world/). Its source lives at `https://github.com/treytomes/pre-k-world`. To update it, export a new web build from Godot and replace the files.

## Style Conventions

- **Aesthetic**: retro terminal / CGA. Global styles in [style.css](style.css) define the 16-color CGA palette as CSS custom properties and set the IBM VGA (`OEM437`) bitmap font.
- **Fonts**: `ibm_vga8.woff2` and `Web437_IBM_VGA_9x16-2x.woff` are served as local assets.
- **No TypeScript, no transpilation** — plain ES modules throughout.
