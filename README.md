# Pandoc GUI

A small, dependency-light graphical interface for [pandoc](https://pandoc.org). Convert between **all 47 input formats and 64 output formats** that pandoc supports.

## Why this exists

Pandoc is the universal document converter, but its 200+ command-line flags make casual use frustrating. This GUI covers the most common options through a clean form, and lets you drop down to the raw CLI for anything more exotic via the **Extra arguments** field.

## Features

- **All pandoc formats** — input and output selectors are populated live from `pandoc --list-input/output-formats`.
- **Auto-detection** — pick the input file, the input format is filled in from the file extension.
- **Smart output suggestion** — the output path auto-fills with the correct extension for the chosen format (`.html` for HTML, `.pdf` for PDF, `.tex` for LaTeX, etc.).
- **Metadata** — title, author, date, language.
- **Document options** — standalone, TOC, numbered sections, bibliography, citations, strict mode.
- **Bibliography & CSL pickers** — toggle citation processing and point at a `.bib`/`.yaml`/`.json` and a `.csl` file.
- **PDF engine selection** — `pdflatex`, `xelatex`, `lualatex`, `wkhtmltopdf`, `weasyprint`, `context`, `tectonic`. Only shown when the output format is `pdf`.
- **Live log** — pandoc's stdout and stderr stream into a panel in real time. Cancel a running conversion mid-flight.
- **Recent files** — last 10 input files are remembered.
- **Drag-and-drop** — drop a file onto the input field to load it.
- **Quoted argv parsing** — the *Extra arguments* field supports `--css="my style.css"` style values.

## Requirements

- [pandoc 2.x or 3.x](https://pandoc.org/installing.html) on `PATH`.
- [Node.js](https://nodejs.org/) 18+ (only required at runtime if you want to run from source).

## Run from source

```bash
cd pandoc-gui
npm install
npm start
```

## Project layout

```
pandoc-gui/
├── main.js              # Electron main process: IPC, dialogs, pandoc spawning
├── preload.js           # Context-isolated bridge → window.api
├── package.json
└── renderer/
    ├── index.html       # UI markup
    ├── styles.css       # Catppuccin Mocha theme
    └── renderer.js      # UI logic, arg building, log streaming
```

## Security

The renderer runs with `nodeIntegration: false` and `contextIsolation: true`. It can only call the small set of methods exposed on `window.api` by `preload.js`. A strict Content-Security-Policy header is set in `index.html`.

## Notes

- On Windows, *Cancel* sends `SIGKILL` directly to pandoc — `SIGTERM` is often ignored.
- Shell metacharacters in the *Extra arguments* field are passed **literally** to pandoc. Quote paths that contain spaces (`--css="C:\Users\Me\my style.css"`).
# pandoc-gui
