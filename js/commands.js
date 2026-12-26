// What Ctrl+K offers: the menu actions, the presets and every setting.
import { $ } from './dom.js';

export function initCommands({ app, ui, src, togglePanel }) {
  const palette = document.querySelector('command-palette');
  $('commands').onclick = () => palette.open();
  // a range input clamps and rounds for us, then its own listener applies the value
  const setControl = (input, value) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
  };
  function focusControl(input) {
    document.body.classList.remove('no-panel');
    if (input.closest('#advanced')) $('advanced').open = true;
    const group = input.closest('.group');
    if (group) group.open = true;
    input.scrollIntoView({ block: 'center' });
    input.focus();
  }
  palette.commands = () => {
    if (app.exporting) return []; // nothing may change the picture halfway through
    const list = [];
    const add = (group, title, run, number) => list.push({ group, title, run, number });
    const click = (group, title, id) => add(group, title, () => $(id).click());
    click('Import', 'Open file', 'file');
    click('Import', src.kind === 'webcam' ? 'Stop webcam' : 'Use webcam', 'webcam');
    click('Import', 'Load settings', 'importJson');
    for (const [title, id] of [
      ['PNG', 'exportPng'],
      ['GIF', 'exportGif'],
      ['Video', 'exportVideo'],
      ['.frames', 'exportFrames'],
      ['Settings', 'exportJson'],
    ])
      click('Export', `Export ${title}`, id);
    click('Export', 'Copy as text', 'copyText');
    click('Export', 'Copy as ANSI', 'copyAnsi');
    click('Export', 'Copy as HTML', 'copyHtml');
    click('Look', 'Randomize', 'randomize');
    click('Look', 'Reset to default', 'reset');
    click('Look', 'Save preset', 'savePreset');
    click('Look', 'Delete preset', 'delPreset');
    click('Look', 'Extract palette from the picture', 'extractPalette');
    if (src.kind === 'video') {
      click('View', 'Play or pause', 'play');
      click('View', 'Step back one frame', 'stepBack');
      click('View', 'Step forward one frame', 'stepFwd');
      click('View', 'Mute or unmute', 'mute');
    }
    click('View', 'Compare with the original (A/B)', 'split');
    click('View', 'Show or hide the HUD', 'hudToggle');
    for (const option of $('splitView').options)
      add('View', `Compare against: ${option.text}`, () =>
        setControl($('splitView'), option.value),
      );
    add('View', 'Toggle light / dark', () =>
      document.querySelector('#topbar theme-toggle').toggle(),
    );
    add('View', 'Show or hide panel', togglePanel);
    for (const o of $('preset').querySelectorAll('option'))
      if (o.value)
        add('Preset', o.value, () => {
          $('preset').value = o.value;
          $('preset').onchange();
        });
    for (const [, { input, c, row }] of ui.rows) {
      if (row.hidden) continue;
      const label = row.querySelector('.name').textContent; // as the panel shows it
      if (c.type === 'select')
        for (const [k, v] of Object.entries(c.options))
          add(label, `${label}: ${v}`, () => setControl(input, k));
      else if (c.type === 'check') add('Toggle', label, () => input.click());
      else if (c.type === 'range')
        add(
          'Set',
          label,
          (n) => (n === undefined ? focusControl(input) : setControl(input, n)),
          true,
        );
      else add('Edit', label, () => focusControl(input)); // colours and text fields
    }
    return list;
  };
}
