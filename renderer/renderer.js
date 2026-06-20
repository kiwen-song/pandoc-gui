// Renderer: pure DOM, talks to the main process via `window.api`.
// Visual layer: Bootstrap 5 + a small patch in styles.css.

const $ = (id) => document.getElementById(id);

// ---------- state ----------

const state = {
  bin: null,
  version: null,
  formats: { inputs: [], outputs: [] },
  settings: { recent: [], lastInputDir: '', lastOutputDir: '', extraArgs: '' },
  isRunning: false,
  lastOutput: null, // path of the last successful output, for "Reveal"
};

// Map common file extensions to default input formats.
const EXT_TO_FORMAT = {
  '.md': 'markdown', '.markdown': 'markdown', '.mdown': 'markdown', '.mkd': 'markdown', '.mkdn': 'markdown',
  '.html': 'html', '.htm': 'html', '.xhtml': 'html',
  '.tex': 'latex', '.latex': 'latex', '.ltx': 'latex',
  '.rst': 'rst', '.docx': 'docx', '.odt': 'odt', '.epub': 'epub',
  '.json': 'json', '.ipynb': 'ipynb',
  '.csv': 'csv', '.tsv': 'tsv',
  '.rtf': 'rtf', '.org': 'org', '.adoc': 'asciidoc', '.asciidoc': 'asciidoc',
  '.bib': 'bibtex', '.bibtex': 'bibtex',
  '.xml': 'docbook', '.dbk': 'docbook',
  '.txt': 'markdown', '.wiki': 'mediawiki', '.man': 'man', '.typ': 'typst',
  '.typst': 'typst', '.tei': 'tei', '.pod': 'pod',
  '.ris': 'ris', '.dj': 'djot', '.t2t': 't2t',
  '.fb2': 'fb2', '.jats': 'jats', '.opml': 'opml',
  '.pptx': 'pptx', '.xlsx': 'xlsx',
};

// Map output formats to the file extension we should default to.
const FORMAT_TO_EXT = {
  html: '.html', html4: '.html', html5: '.html', chunkedhtml: '.zip',
  docx: '.docx', odt: '.odt', epub: '.epub', epub2: '.epub', epub3: '.epub',
  pdf: '.pdf', docbook: '.xml', docbook4: '.xml', docbook5: '.xml',
  pptx: '.pptx', xlsx: '.xlsx',
  rst: '.rst', rtf: '.rtf', org: '.org',
  latex: '.tex', beamer: '.tex',
  asciidoc: '.adoc', asciidoctor: '.adoc',
  gfm: '.md', markdown: '.md', commonmark: '.md', commonmark_x: '.md',
  markdown_strict: '.md', markdown_phpextra: '.md', markdown_mmd: '.md', markdown_github: '.md',
  json: '.json', typst: '.typ', man: '.1', tei: '.xml',
  plain: '.txt', ms: '.txt',
};

// ---------- shell-style argv splitter (handles "double" and 'single' quotes) ----------

function splitArgs(input) {
  if (!input || !input.trim()) return [];
  const out = [];
  let cur = '';
  let quote = null;
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quote) {
      if (c === quote) { quote = null; }
      else if (c === '\\' && quote === '"' && i + 1 < input.length) { cur += input[++i]; }
      else { cur += c; }
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (/\s/.test(c)) {
      if (cur) { out.push(cur); cur = ''; }
    } else if (c === '\\' && i + 1 < input.length && /\s/.test(input[i + 1])) {
      cur += input[++i];
    } else {
      cur += c;
    }
  }
  if (cur) out.push(cur);
  return out;
}

// ---------- path helpers ----------

function basename(p) { return p ? p.split(/[\\/]/).pop() : ''; }
function dirname(p) {
  if (!p) return '';
  const idx = Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'));
  return idx < 0 ? '' : p.slice(0, idx);
}
function extname(p) {
  const base = basename(p);
  const i = base.lastIndexOf('.');
  return i <= 0 ? '' : base.slice(i).toLowerCase();
}
function withoutExt(p) { const e = extname(p); return e ? p.slice(0, -e.length) : p; }
function joinPath(dir, name) {
  if (!dir) return name;
  const sep = dir.includes('\\') ? '\\' : '/';
  if (dir.endsWith('/') || dir.endsWith('\\')) return dir + name;
  return dir + sep + name;
}

// ---------- format list rendering ----------

function fillSelect(sel, items) {
  sel.innerHTML = '';
  for (const f of items) {
    const o = document.createElement('option');
    o.value = f; o.textContent = f;
    sel.appendChild(o);
  }
}

function setFormatOptions() {
  fillSelect($('from-format'), state.formats.inputs);
  fillSelect($('to-format'), state.formats.outputs);
  $('to-format').value = 'html';
  // Trigger the PDF engine visibility logic.
  $('to-format').dispatchEvent(new Event('change'));
}

// ---------- recent files ----------

function renderRecent() {
  const wrap = $('input-recent');
  const list = wrap.querySelector('.recent-list');
  list.innerHTML = '';
  const recents = state.settings.recent || [];
  if (!recents.length) { wrap.classList.add('d-none'); return; }
  wrap.classList.remove('d-none');
  for (const p of recents.slice(0, 8)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-outline-secondary btn-sm';
    b.textContent = basename(p);
    b.title = p;
    b.onclick = () => applyInputFile(p);
    list.appendChild(b);
  }
}

// ---------- input picker ----------

async function pickInput() {
  const file = await window.api.openInput(state.settings.lastInputDir || '');
  if (!file) return;
  applyInputFile(file);
  state.settings.lastInputDir = dirname(file);
  state.settings.recent = [file, ...state.settings.recent.filter((x) => x !== file)].slice(0, 10);
  window.api.settings.set(state.settings);
  renderRecent();
  suggestOutput();
}

function applyInputFile(file) {
  $('input-path').value = file;
  const e = extname(file);
  const fmt = EXT_TO_FORMAT[e];
  if (fmt && state.formats.inputs.includes(fmt)) {
    $('from-format').value = fmt;
  } else {
    $('from-format').value = '';
  }
}

function suggestOutput() {
  const inPath = $('input-path').value;
  if (!inPath) return;
  const outFmt = $('to-format').value || 'html';
  const ext = FORMAT_TO_EXT[outFmt] || '.out';
  const base = withoutExt(basename(inPath));
  const dir = state.settings.lastOutputDir || dirname(inPath);
  $('output-path').value = joinPath(dir, base + ext);
}

async function pickOutput() {
  const suggested = $('output-path').value || 'output';
  const outDir = dirname(suggested) || state.settings.lastOutputDir || '';
  const suggestedName = basename(suggested);
  const file = await window.api.openOutput(outDir, suggestedName);
  if (!file) return;
  $('output-path').value = file;
  state.settings.lastOutputDir = dirname(file);
  window.api.settings.set(state.settings);
}

async function pickBib() {
  const v = await window.api.openInput('');
  if (v) $('opt-bib-file').value = v;
}
async function pickCsl() {
  const v = await window.api.openInput('');
  if (v) $('opt-csl-file').value = v;
}

// ---------- log ----------

function appendLog(level, text) {
  const log = $('log');
  const span = document.createElement('span');
  span.className = level; // 'info' | 'stdout' | 'stderr' | 'error' | 'success'
  span.textContent = text;
  log.appendChild(span);
  log.scrollTop = log.scrollHeight;
}

function clearLog() {
  $('log').textContent = '';
  $('log-summary').textContent = 'No output yet.';
  $('btn-reveal').disabled = true;
  state.lastOutput = null;
}

function setStatus(text, variant) {
  // variant: 'idle' (default secondary) | 'running' | 'success' | 'failed'
  const s = $('status');
  s.textContent = text;
  s.className = 'badge ms-auto';
  if (variant === 'running') s.classList.add('status-running');
  else if (variant === 'success') s.classList.add('status-success');
  else if (variant === 'failed') s.classList.add('status-failed');
  else s.classList.add('bg-secondary');
}

// ---------- build argv ----------

function buildArgs() {
  const args = [];
  const from = $('from-format').value;
  const to = $('to-format').value;
  const inPath = $('input-path').value.trim();
  const outPath = $('output-path').value.trim();

  if (!inPath) throw new Error('Please pick an input file.');
  if (!to) throw new Error('Please pick an output format.');
  if (!outPath) throw new Error('Please pick an output file path.');

  if (from) args.push('-f', from);
  if (to) args.push('-t', to);
  if ($('opt-standalone').checked) args.push('-s');
  if ($('opt-toc').checked) args.push('--toc');
  if ($('opt-numbers').checked) args.push('--number-sections');
  if ($('opt-strict').checked) args.push('--strict');

  for (const [id, flag] of [
    ['meta-title', 'title'],
    ['meta-author', 'author'],
    ['meta-date', 'date'],
    ['meta-lang', 'lang'],
  ]) {
    const v = $(id).value.trim();
    if (v) args.push(`--metadata=${flag}:${v}`);
  }

  if ($('opt-bibliography').checked) {
    const bib = $('opt-bib-file').value.trim();
    if (bib) args.push(`--bibliography=${bib}`);
  }
  if ($('opt-cites').checked) args.push('--citeproc');
  const csl = $('opt-csl-file').value.trim();
  if (csl) args.push(`--csl=${csl}`);

  if (to === 'pdf') {
    const engine = $('pdf-engine').value;
    if (engine) args.push(`--pdf-engine=${engine}`);
  }

  args.push(...splitArgs($('extra-args').value));
  args.push('-o', outPath, inPath);
  return args;
}

// ---------- run ----------

async function run() {
  if (state.isRunning) return;
  let args;
  try {
    args = buildArgs();
  } catch (e) {
    appendLog('error', `✗ ${e.message}\n`);
    setStatus(e.message, 'failed');
    return;
  }
  if (!state.bin) {
    appendLog('error', '✗ pandoc binary not found on PATH.\n');
    setStatus('pandoc not found', 'failed');
    return;
  }

  state.isRunning = true;
  $('btn-run').disabled = true;
  $('btn-cancel').disabled = false;
  setStatus('Running…', 'running');

  const start = Date.now();
  try {
    const res = await window.api.runPandoc(state.bin, args);
    const ms = Date.now() - start;
    if (res.code === 0) {
      const out = $('output-path').value;
      appendLog('success', `✓ Success — wrote ${out} (${ms} ms)\n`);
      setStatus('Success', 'success');
      state.lastOutput = out;
      $('log-summary').textContent = `Wrote ${out} in ${ms} ms.`;
      $('btn-reveal').disabled = false;
    } else if (res.signal) {
      appendLog('error', `✗ Cancelled (${res.signal}).\n`);
      setStatus('Cancelled', 'failed');
      $('log-summary').textContent = `Cancelled after ${ms} ms.`;
    } else {
      appendLog('error', `✗ pandoc exited with code ${res.code}.\n`);
      setStatus(`Failed (exit ${res.code})`, 'failed');
      $('log-summary').textContent = `Failed after ${ms} ms.`;
    }
  } catch (e) {
    appendLog('error', `✗ ${e.message}\n`);
    setStatus('Error', 'failed');
  } finally {
    state.isRunning = false;
    $('btn-run').disabled = false;
    $('btn-cancel').disabled = true;
  }
}

async function cancel() {
  if (!state.isRunning) return;
  await window.api.cancelPandoc();
  setStatus('Cancelling…', 'running');
}

async function reveal() {
  if (state.lastOutput) window.api.showInFolder(state.lastOutput);
}

// ---------- bootstrap ----------

window.addEventListener('DOMContentLoaded', async () => {
  state.settings = await window.api.settings.get();

  $('btn-pick-input').onclick = pickInput;
  $('btn-pick-output').onclick = pickOutput;
  $('btn-pick-bib').onclick = pickBib;
  $('btn-pick-csl').onclick = pickCsl;
  $('btn-run').onclick = run;
  $('btn-cancel').onclick = cancel;
  $('btn-clear-log').onclick = clearLog;
  $('btn-reveal').onclick = reveal;

  $('to-format').addEventListener('change', () => {
    $('pdf-engine-field').classList.toggle('d-none', $('to-format').value !== 'pdf');
    suggestOutput();
  });
  $('opt-bibliography').addEventListener('change', (e) => {
    $('bib-field').classList.toggle('d-none', !e.target.checked);
  });
  $('opt-cites').addEventListener('change', (e) => {
    $('csl-field').classList.toggle('d-none', !e.target.checked);
  });

  // Drag-and-drop an input file onto the input field.
  const ip = $('input-path');
  const wrap = ip.closest('.input-group');
  ['dragenter', 'dragover'].forEach((ev) =>
    wrap.addEventListener(ev, (e) => { e.preventDefault(); wrap.classList.add('is-drag'); }));
  ['dragleave', 'drop'].forEach((ev) =>
    wrap.addEventListener(ev, (e) => { e.preventDefault(); wrap.classList.remove('is-drag'); }));
  wrap.addEventListener('drop', (e) => {
    const f = e.dataTransfer.files[0];
    if (!f) return;
    const p = window.api.getPathForFile(f) || f.name;
    applyInputFile(p);
    state.settings.lastInputDir = dirname(p);
    state.settings.recent = [p, ...state.settings.recent.filter((x) => x !== p)].slice(0, 10);
    window.api.settings.set(state.settings);
    renderRecent();
    suggestOutput();
  });

  // Receive streamed output from main.
  window.api.onLog((p) => appendLog(p.level, p.text));
  window.api.onReady((p) => {
    state.bin = p.bin;
    state.version = p.version;
    state.formats = p.formats || state.formats;
    const v = $('pandoc-version');
    if (p.found) {
      v.textContent = p.version || 'pandoc detected';
      v.classList.remove('bg-danger');
      v.classList.add('bg-secondary');
      setFormatOptions();
      appendLog('info', `Discovered pandoc at "${p.bin}" — ${p.version}\n`);
    } else {
      v.textContent = 'pandoc not found';
      v.classList.remove('bg-secondary');
      v.classList.add('bg-danger');
      appendLog('error', '✗ Could not locate pandoc on PATH. Install it from https://pandoc.org/installing.html\n');
      $('btn-run').disabled = true;
    }
  });

  setStatus('Ready', 'idle');
  renderRecent();
});
