# Pandoc GUI

## Pandoc GUI — 通用文档格式转换器

Pandoc 是万能的文档格式转换工具，但 200+ 命令行参数让日常使用门槛很高。**Pandoc GUI** 为 Pandoc 提供了一个简洁的图形界面，覆盖最常用的选项，同时保留了原始命令行参数入口，满足高级需求。

### 核心功能

- 📦 **支持全部 Pandoc 格式** — 47 种输入格式、64 种输出格式，动态加载
- 🔍 **自动识别输入格式** — 选择文件后自动从扩展名推断格式
- 🎯 **智能输出路径** — 切换输出格式时自动填充正确的文件扩展名
- 📝 **元数据管理** — 标题、作者、日期、语言
- 📑 **文档选项** — 独立文档、目录、编号章节、参考文献、引用
- 📚 **参考文献 & CSL** — 支持 `.bib` / `.yaml` / `.json` 引用文件和 `.csl` 样式文件
- 🖨️ **PDF 引擎选择** — `pdflatex`、`xelatex`、`lualatex`、`wkhtmltopdf`、`weasyprint` 等
- 📋 **实时日志** — Pandoc 的 stdout/stderr 实时输出，支持中途取消转换
- 🕐 **最近文件** — 自动记住最近打开的 10 个文件
- 🖱️ **拖拽支持** — 直接拖拽文件到输入框即可加载
- ⚙️ **自定义参数** — Extra arguments 字段支持所有 Pandoc 命令行选项

### 运行方式

#### 方式一：直接运行（推荐）

从 [Releases](../../releases) 下载 `pandoc-gui.zip`，解压后运行 `Pandoc GUI.exe`。内置了 Pandoc，无需额外安装。

#### 方式二：从源码运行

```bash
# 克隆仓库
git clone https://github.com/kiwen-song/pandoc-gui.git
cd pandoc-gui

# 安装依赖
npm install

# 启动
npm start
```

#### 方式三：打包构建

```bash
npm run build
```

构建产物输出到 `dist/` 目录。

### 系统要求

- **Windows 10 或更高版本**
- 若从源码运行，需要 [Node.js](https://nodejs.org/) 18+
- 若自行替换 Pandoc 版本，请将 `pandoc.exe` 放入 `bin/` 目录

### 项目结构

```
pandoc-gui/
├── main.js              # Electron 主进程：IPC、对话框、Pandoc 进程管理
├── preload.js           # 上下文隔离桥接 → window.api
├── package.json         # 项目配置与构建脚本
├── bin/                 # Pandoc 二进制文件（已加入 .gitignore）
└── renderer/
    ├── index.html       # 界面结构
    ├── styles.css       # Catppuccin Mocha 主题
    └── renderer.js      # 界面逻辑、参数构建、日志流式输出
```

### 安全设计

- 渲染进程 `nodeIntegration: false` + `contextIsolation: true`
- 仅能通过 `preload.js` 暴露的 `window.api` 调用受限功能
- `index.html` 设置了严格的 Content-Security-Policy

### 已知问题

- Windows 下点击「取消」会直接向 Pandoc 发送 `SIGKILL`，因为 `SIGTERM` 通常被忽略
- 「Extra arguments」字段中的 shell 元字符会**原样**传递给 Pandoc，路径含空格时需加引号：`--css="C:\Users\Me\my style.css"`

### 许可证

[MIT](../LICENSE)

---

## Pandoc GUI — A GUI Wrapper for Pandoc

Pandoc is the universal document converter, but its 200+ command-line flags make casual use frustrating. **Pandoc GUI** wraps pandoc in a clean graphical interface that covers the most common options, while keeping the raw CLI accessible via the **Extra arguments** field for anything more exotic.

### Features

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

### Run

Download `pandoc-gui.zip` from [Releases](../../releases), unzip, and run `Pandoc GUI.exe`. Pandoc is bundled — no installation required.

### Development

```bash
git clone https://github.com/kiwen-song/pandoc-gui.git
cd pandoc-gui
npm install
npm start
```

Build with `npm run build`. Output goes to `dist/`.

### Requirements

- Windows 10+
- Node.js 18+ (dev only; runtime uses bundled Electron + Pandoc)

### Project Layout

```
pandoc-gui/
├── main.js              # Electron main process: IPC, dialogs, pandoc spawning
├── preload.js           # Context-isolated bridge → window.api
├── package.json         # Project config & build scripts
├── bin/                 # Pandoc binary (gitignored)
└── renderer/
    ├── index.html       # UI markup
    ├── styles.css       # Catppuccin Mocha theme
    └── renderer.js      # UI logic, arg building, log streaming
```

### Security

The renderer runs with `nodeIntegration: false` and `contextIsolation: true`. It can only call the small set of methods exposed on `window.api` by `preload.js`. A strict Content-Security-Policy header is set in `index.html`.

### Notes

- On Windows, *Cancel* sends `SIGKILL` directly to pandoc — `SIGTERM` is often ignored.
- Shell metacharacters in the *Extra arguments* field are passed **literally** to pandoc. Quote paths that contain spaces (`--css="C:\Users\Me\my style.css"`).

### License

[MIT](../LICENSE)
