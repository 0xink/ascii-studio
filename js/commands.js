// What Ctrl+K offers: the menu actions, the presets and every setting.
import { $ } from './dom.js';

export function initCommands({ ui, src, layoutFrame }) {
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
    add('View', 'Toggle light / dark', () =>
      document.querySelector('#topbar theme-toggle').toggle(),
    );
    add('View', 'Show or hide panel', () => {
      document.body.classList.toggle('no-panel');
      setTimeout(layoutFrame, 0);
    });
    for (const o of $('preset').querySelectorAll('option'))
      if (o.value)
        add('Preset', o.value, () => {
          $('preset').value = o.value;
          $('preset').onchange();
        });
    for (const [, { input, c, row }] of ui.rows) {
      if (row.hidden) continue;
      if (c.type === 'select')
        for (const [k, v] of Object.entries(c.options))
          add(c.label, `${c.label}: ${v}`, () => setControl(input, k));
      else if (c.type === 'check') add('Toggle', c.label, () => input.click());
      else if (c.type === 'range')
        add(
          'Set',
          c.label,
          (n) => (n === undefined ? focusControl(input) : setControl(input, n)),
          true,
        );
      else add('Edit', c.label, () => focusControl(input)); // colours and text fields
    }
    return list;
  };
}
