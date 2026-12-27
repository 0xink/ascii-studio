// Text exports: the `.frames` text-animation format, plain text, ANSI and HTML.
import { HATCH_BASE } from '../atlas.js';

const HATCH_TEXT = ' .-/+x#%';

/** Codepoint of a grid cell as text (procedural-only glyphs mapped to printable stand-ins). */
function cellChar(atlas, g) {
  const cp = atlas.cps[g] ?? 32;
  if (cp >= HATCH_BASE && cp < HATCH_BASE + 16) return HATCH_TEXT[cp - HATCH_BASE] || ' ';
  if (cp === 12 || cp === 10 || cp === 13) return ' ';
  return String.fromCodePoint(cp);
}

/**
 * One frame as text. ansi: 24-bit SGR codes, emitted only when the colour changes. They include
 * the background where it is part of the picture, or everywhere with `paper`.
 */
export function gridToText(grid, atlas, { ansi = false, paper = false } = {}) {
  const { cols, rows, glyph, fg, bg } = grid;
  const withBg = paper || grid.cellBg;
  const lines = [];
  for (let y = 0; y < rows; y++) {
    let line = '';
    let last = '';
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const ch = cellChar(atlas, glyph[i]);
      if (ansi) {
        let code = `38;2;${fg[i * 4]};${fg[i * 4 + 1]};${fg[i * 4 + 2]}`;
        if (withBg && bg[i * 4 + 3]) code += `;48;2;${bg[i * 4]};${bg[i * 4 + 1]};${bg[i * 4 + 2]}`;
        if (code !== last && (ch !== ' ' || withBg)) {
          line += `\x1b[${code}m`;
          last = code;
        }
      }
      line += ch;
    }
    if (ansi && last) line += '\x1b[0m';
    lines.push(line);
  }
  return lines.join('\n');
}

export function gridToHTML(grid, atlas, s) {
  const { cols, rows, glyph, fg, bg, cellBg } = grid;
  const entities = { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' };
  const escape = (c) => entities[c] ?? c;
  const font = `font-family:${s.font},monospace;line-height:1;font-size:12px`;
  // font and background come from settings files, so they must not end the attribute
  const style = Array.from(`background:${s.bg};${font}`, escape).join('');
  let html = `<pre style="${style}">`;
  for (let y = 0; y < rows; y++) {
    let last = null;
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const rgb = (from) => `rgb(${from[i * 4]},${from[i * 4 + 1]},${from[i * 4 + 2]})`;
      let colours = `color:${rgb(fg)}`;
      if (cellBg && bg[i * 4 + 3]) colours += `;background:${rgb(bg)}`;
      if (colours !== last) {
        if (last) html += '</span>';
        html += `<span style="${colours}">`;
        last = colours;
      }
      html += escape(cellChar(atlas, glyph[i]));
    }
    html += '</span>\n';
  }
  return html + '</pre>';
}

/** Builds a `.frames` file: "ASCIIWALL <fps>", then frames separated by a \f line. */
export class FramesWriter {
  constructor(fps) {
    this.parts = [`ASCIIWALL ${Math.round(fps)}\n`];
    this.count = 0;
  }
  /** `slots` is how many frame times the picture stays up. */
  add(text, slots = 1) {
    for (let i = 0; i < slots; i++) {
      this.parts.push((this.count ? '\n\f\n' : '') + text);
      this.count++;
    }
  }
  blob() {
    return new Blob([...this.parts, '\n'], { type: 'text/plain' });
  }
}
