# ascii-studio

[![CI](https://github.com/0xink/ascii-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/0xink/ascii-studio/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/0xink/ascii-studio?color=555)](LICENSE)
[![Live demo](https://img.shields.io/badge/live_demo-try_it-555)](https://0xink.github.io/ascii-studio/)

![ascii-studio](docs/demo.gif)

Turns video, images or your webcam into ASCII, in the browser. Nothing gets uploaded.

**[Try it live](https://0xink.github.io/ascii-studio/)**

![The studio](docs/studio.png)

## What it does
- **10 ways to draw:** classic ramp, shape-matched glyphs, edges, braille, blocks, halftone, hatching, matrix rain and more
- **Colour:** mono, 24-bit, palettes, duotone. Glow, CRT curve, scanlines and grain on the GPU
- **Export:** PNG, GIF, video, or copy as text, ANSI or HTML
- **`Ctrl+K`:** every control from the keyboard. Type `glow 2` to set a value

## How it works
The fun part is **shape matching**: instead of picking a character by brightness alone, it compares where the
ink sits inside each character with where the light sits inside each cell. So a diagonal edge gets a `/`, not
just "something medium grey".

No framework, no build step. Plain ES modules and a few Web Components.

## Run it
```sh
python3 tools/serve.py   # http://localhost:8000
node --test              # unit tests
```
Tested in Firefox. Needs WebGL2.

## About the name
There are surely other ASCII studios out there. If you want this one renamed, message me and I gladly will.

## Credits
[mediabunny](https://github.com/Vanilagy/mediabunny) (MPL-2.0), [gifenc](https://github.com/mattdesl/gifenc) (MIT),
[JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) (OFL). Everything else is [MIT](LICENSE).
