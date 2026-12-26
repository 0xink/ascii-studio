// Builds the settings sidebar from SCHEMA and keeps it in sync with the settings object.
import { SCHEMA } from './state.js';

export class SettingsUI {
  constructor(root, settings, onChange) {
    this.root = root;
    this.s = settings;
    this.onChange = onChange;
    this.rows = new Map(); // key -> { row, input, out, control }
    this.build();
  }

  build() {
    const open = new Set(['Output mode']);
    for (const g of SCHEMA) {
      const det = document.createElement('details');
      det.className = 'group';
      det.open = open.has(g.group);
      det.dataset.group = g.group;
      const sum = document.createElement('summary');
      sum.textContent = g.group;
      det.append(sum);
      for (const c of g.controls) det.append(this.control(c));
      this.root.append(det);
    }
    this.refresh();
  }

  control(c) {
    const row = document.createElement('label');
    row.className = `ctl ctl-${c.type}`;
    row.title = c.key;
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = c.label;
    row.append(name);
    let input;
    let out;
    const emit = (v) => {
      this.s[c.key] = v;
      if (out) out.value = fmt(c, v);
      this.onChange(c.key, v);
      this.updateVisibility();
    };
    if (c.type === 'range') {
      input = document.createElement('input');
      Object.assign(input, { type: 'range', min: c.min, max: c.max, step: c.step });
      out = document.createElement('output');
      input.addEventListener('input', () => emit(parseFloat(input.value)));
      input.addEventListener('dblclick', () => {
        input.value = c.default;
        emit(c.default);
      });
      row.append(input, out);
    } else if (c.type === 'select') {
      input = document.createElement('select');
      for (const [k, v] of Object.entries(c.options)) input.append(new Option(v, k));
      input.addEventListener('change', () => emit(input.value));
      row.append(input);
    } else if (c.type === 'check') {
      input = document.createElement('input');
      input.type = 'checkbox';
      input.addEventListener('change', () => emit(input.checked));
      row.prepend(input);
    } else if (c.type === 'color') {
      input = document.createElement('input');
      input.type = 'color';
      input.addEventListener('input', () => emit(input.value));
      row.append(input);
    } else {
      input = document.createElement('input');
      input.type = 'text';
      input.spellcheck = false;
      if (c.list) {
        const dl = document.createElement('datalist');
        dl.id = 'dl-' + c.key;
        for (const f of c.list) dl.append(new Option(f));
        row.append(dl);
        input.setAttribute('list', dl.id);
      }
      input.addEventListener('change', () => emit(input.value));
      input.addEventListener('keydown', (e) => e.stopPropagation());
      row.append(input);
    }
    this.rows.set(c.key, { row, input, out, c });
    return row;
  }

  /** Push settings values into the inputs. */
  refresh() {
    for (const [key, { input, out, c }] of this.rows) {
      const v = this.s[key];
      if (c.type === 'check') input.checked = !!v;
      else input.value = v;
      if (out) out.value = fmt(c, v);
    }
    this.updateVisibility();
  }

  updateVisibility() {
    for (const { row, c } of this.rows.values()) row.hidden = c.show ? !c.show(this.s) : false;
  }
}

function fmt(c, v) {
  if (c.step >= 1) return String(Math.round(v));
  return Number(v).toFixed(c.step < 0.01 ? 3 : 2);
}
