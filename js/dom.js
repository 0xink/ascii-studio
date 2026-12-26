// Small helpers for the page itself.
export const $ = (id) => document.getElementById(id);

let hiding;
export function toast(message, isError = false, ms = 3500) {
  const t = $('toast');
  t.textContent = message;
  t.className = isError ? 'error' : '';
  t.hidden = false;
  clearTimeout(hiding);
  hiding = setTimeout(() => (t.hidden = true), ms);
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

/** Shows an error to the user and keeps it in the console. */
export function showError(e) {
  console.error(e);
  toast(String(e.message || e), true, 10000);
}
