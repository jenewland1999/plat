# Plat

**A visual map of your folders, for tidying them up.**

Plat draws a folder as a map you can explore. You can see where things are, preview files without opening them, and flag anything that needs attention. Everything runs on your computer. Nothing is uploaded.

![Plat showing a Documents folder as a map, with the details of one folder in a side panel](docs/screenshot.png)

## What you can do

- **See a folder at a glance.** Every folder is a box. Each box shows how many files it holds and how big they are. Open and close folders to explore.
- **Preview files in place.** Plat shows PDFs, images, video, audio, Word, Excel, PowerPoint, Markdown, code, CSV, emails (`.eml`), zip files and Excalidraw drawings.
- **Flag things to fix.** Mark a file or folder with a tag, such as "Wrong place" or "Duplicate", and add a note. The flags panel lists everything you flagged.
- **Spot new items.** Items marked as new glow on the map, and the count rolls up to their parent folders. This is useful when a script or an AI agent moves files for you.
- **Describe your folders.** Group top-level folders into areas, give them colors, and write a short description of what belongs where.
- **Search.** Press `/` to find any folder or file by name.

## Install

Download the file for your computer from the [latest release](https://github.com/jenewland1999/plat/releases/latest):

| Computer                             | File                       |
| ------------------------------------ | -------------------------- |
| Mac with Apple silicon (M1 or later) | `plat-darwin-arm64.tar.gz` |
| Mac with an Intel processor          | `plat-darwin-x64.tar.gz`   |
| Windows                              | `plat-windows-x64.zip`     |
| Linux (x64)                          | `plat-linux-x64.tar.gz`    |
| Linux (Arm)                          | `plat-linux-arm64.tar.gz`  |

Then extract it. Plat is one file, with nothing else to install.

### macOS

1. Open Terminal in the folder that holds the download.
2. Extract the file and remove the download warning:

   ```sh
   tar -xzf plat-darwin-arm64.tar.gz
   xattr -d com.apple.quarantine plat
   ```

3. Move it somewhere on your path:

   ```sh
   sudo mv plat /usr/local/bin/
   ```

Plat isn't notarized by Apple. Without the `xattr` step, macOS says the app "can't be opened".

### Windows

1. Extract `plat-windows-x64.zip`.
2. Run `plat.exe` from PowerShell or Command Prompt.

If Windows SmartScreen shows a warning, select **More info**, then **Run anyway**.

### Linux

```sh
tar -xzf plat-linux-x64.tar.gz
sudo mv plat /usr/local/bin/
```

## Use

Map a folder:

```sh
plat ~/Documents
```

Plat opens the map in your browser. Keep the terminal open while you use it, and press `Ctrl+C` to stop.

Other ways to start it:

| Command            | What it does                                                                    |
| ------------------ | ------------------------------------------------------------------------------- |
| `plat`             | Opens your most recent map. With no maps yet, the browser shows how to add one. |
| `plat <folder>`    | Maps the folder and opens it.                                                   |
| `plat <map-id>`    | Opens a saved map, such as `plat documents`.                                    |
| `plat --port 6000` | Uses a different port. The default is 5179, or the next free one.               |
| `plat --no-open`   | Starts without opening the browser.                                             |
| `plat --help`      | Shows all options.                                                              |

Press `?` in the app to see every keyboard shortcut.

## Optional: video previews

Most videos play straight away. Formats that browsers can't play, such as `.mkv` and `.avi`, need [ffmpeg](https://ffmpeg.org/download.html):

- **macOS:** `brew install ffmpeg`
- **Windows:** `winget install ffmpeg`
- **Linux:** install `ffmpeg` with your package manager.

## Works on

| Feature                                                      | macOS | Windows | Linux |
| ------------------------------------------------------------ | :---: | :-----: | :---: |
| Map, search, flags and descriptions                          |   ✓   |    ✓    |   ✓   |
| Previews of common file types                                |   ✓   |    ✓    |   ✓   |
| Office previews with your installed fonts                    |   ✓   |    ✓    |   ✓   |
| Previews of other file types through Quick Look              |   ✓   |    –    |   –   |
| Detecting online-only cloud files, so they aren't downloaded |   ✓   |    –    |   –   |

## Your data and privacy

- Plat only listens on `127.0.0.1`. Other computers on your network can't reach it.
- A scan reads only names, sizes and dates. A file's contents are read only when you preview it.
- Plat never changes, moves or deletes your files. It only opens them, or shows them in your file manager, when you ask.

Plat keeps its own settings in one folder:

| System  | Settings         | Cache (safe to delete)      |
| ------- | ---------------- | --------------------------- |
| macOS   | `~/.config/plat` | `~/Library/Caches/plat`     |
| Windows | `%APPDATA%\plat` | `%LOCALAPPDATA%\plat\Cache` |
| Linux   | `~/.config/plat` | `~/.cache/plat`             |

Set the `PLAT_HOME` environment variable to keep settings somewhere else.

### For scripts and AI agents

Each map's flags and new-item markers are plain JSON files in the settings folder, under `flags/` and `new/`. A script or agent can read your flags to see what needs doing, and mark the files it moved as new. Plat picks up the changes when you return to the browser tab.

## Build from source

You need [Node.js](https://nodejs.org) 26 or later and [pnpm](https://pnpm.io). To build the single executable, you also need [Bun](https://bun.sh).

```sh
git clone https://github.com/jenewland1999/plat.git
cd plat
pnpm install
```

| Command                                  | What it does                                                   |
| ---------------------------------------- | -------------------------------------------------------------- |
| `pnpm dev`                               | Starts the app with live reload, for development               |
| `pnpm build`, then `pnpm start <folder>` | Builds the app and runs it with Node                           |
| `pnpm binary`                            | Builds the single executable for this computer into `release/` |
| `pnpm check`                             | Formats, lints and type-checks the code                        |

`pnpm binary --target bun-windows-x64` builds for another system. The targets are `bun-darwin-arm64`, `bun-darwin-x64`, `bun-linux-x64`, `bun-linux-arm64` and `bun-windows-x64`. Add `--aot` to compile the code to machine code. This makes the executable about 5 MB smaller, but it only builds for the computer you run it on.

## Credits

Plat uses [BetterOffice](https://www.npmjs.com/org/betteroffice) for Office previews, [Shiki](https://shiki.style) for code highlighting, [Mermaid](https://mermaid.js.org) for diagrams, and a copy of [excalidraw-export](https://github.com/moona3k/excalidraw-export) for Excalidraw drawings.

## License

[MIT](LICENSE)
