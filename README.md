# VeDav

**Sketch ideas. Animate connections. Bring data onto the canvas.**

![VeDav main screen demo](public/readme/MainScreenDemo.gif)

[Open VeDav](https://vedav.davidgc.com/) · [About VeDav](https://vedav.davidgc.com/about.html) · [GitHub repository](https://github.com/davidgcorr/vedav) · [GitHub Pages](https://davidgcorr.github.io/vedav/) · [Download desktop apps](https://github.com/davidgcorr/vedav/releases) · [Report an issue](https://github.com/davidgcorr/vedav/issues) · [Privacy policy](https://vedav.davidgc.com/privacy.html) · [Terms of service](https://vedav.davidgc.com/terms.html)

VeDav brings freehand diagrams, animations, notes, math, charts, and editable tables into one sketch-style whiteboard. Use it in your browser or install the desktop app for macOS, Windows, or Linux.

VeDav is a fork of [Excalidraw](https://github.com/excalidraw/excalidraw). The editor is open source under the MIT license, with upstream promotions hidden by default and no separate VeDav Plus edition.

## What you can do

| Feature | On the canvas |
| --- | --- |
| **Draw and connect** | Sketch shapes, arrows, freehand strokes, and text. Customize colors, fills, line widths, arrowheads, and roughness. |
| **Animate** | Add moving dots, flowing dashes, or flowing arrows along connectors and shape outlines. Adjust speed, direction, color, marker amount, and size, or use shape effects such as bounce, shake, and spin. |
| **Add paper notes** | Drag white notes onto the canvas. Customize their border and text colors, stroke width, and shadow strength, distance, and diffusion. Double-click the bottom-right footer to edit or clear its text. |
| **Map ideas** | Build two-sided mind maps, add child and sibling topics, style branches, and arrange the tree. |
| **Build loops** | Insert a cycle with editable shapes and labels. Set **2–40 elements** using plus/minus, direct entry, a slider, or count presets. Items arrange automatically with room between them; customize spacing, item size and shape, starting angle, and direction. |
| **Write math** | Insert LaTeX or handwritten formulas with a live preview. Double-click a formula to edit its source. |
| **Build arrays and vectors** | Choose square cells, parentheses, or custom delimiters. Edit values live, switch horizontal/vertical layout, show indices, and customize the separator between horizontal values. |
| **Work with data** | Import charts from CSV/JSON and tables from CSV, Excel, or JSON. Edit chart settings, table headers, and cells directly in the editor. |
| **Present** | Hide the controls and use the laser pointer. Press **Esc** or click the faint **×** in the top-right corner to exit. |
| **Organize drawings** | Use Storage in the right sidebar to keep multiple drawings in nested folders, import whole folders, and download files or ZIP folders. Opened drawings autosave in this browser, including their images. |
| **Export and embed** | Download PNG, SVG, animated GIF, or standalone HTML. Copy a self-contained iframe to embed animated diagrams in another page. |

Charts and tables share the editor's color palettes, fill patterns, stroke controls, and roughness presets. Caveat and Patrick Hand are also available in the text font selector.

Choose **Insert loop** in the toolbar or command palette, then use the **Loop** properties to change the number of items. Existing labels and colors stay when the count changes. Double-click a label to rename it; click any shape or arrow to move, resize, animate, or style it individually. Use **Select entire loop** for the whole diagram. Keep loops grouped to continue using their count and layout controls.

Choose **Ungroup loop** in the Loop properties to release the diagram into ordinary shapes, labels, and arrows without automatic layout or count settings. Their appearance and text bindings stay intact. Undo restores the editable loop.

Choose **Library → AI** to draw agent systems with editable nodes and connections, tune prompts and model settings, and start from LangGraph, Pi, or OpenCode templates. See [Agent workflows](docs/agent-workflows.md) for the visual builder and workflow JSON export.

Enable **Engineering mode** with the toolbar wrench switch to create Pi/OpenCode agent loops, attach policies, edit supported source in both directions, and export a runtime project. See [Engineering mode](docs/engineering-mode.md).

## Measurements

Choose **Measurement** (the ruler) from **More tools**. Choose a measurement type, then click the relevant side, ellipse, or corner. Select a dimension's line or label with either the ruler or selection tool. Drag it independently, use arrow keys to move it by one canvas unit (Shift moves by ten), or press Delete to remove only that dimension.

The dimension panel edits the main value, start/end markers, stroke color and width, font, font size, text direction, and rotation. **Linked dimension** resizes the associated geometry; **Sketch dimension** accepts any illustrative label without changing the shape. Changes, repositioning, and deletion support undo. Dimensions remain attached to their shapes and are saved and exported, including their styling.

**Drawing scale** sets the millimetres represented by one canvas unit. **Radius** measures an ellipse at the clicked position and resizes it proportionally. **Corner angle** measures polygons; triangle and diamond angles can change the shape, while rectangular angles remain fixed at 90° (use sketch mode for an illustrative angle). **Rounded corner radius** measures and edits rectangle rounding, up to the editor's limit of one quarter of the shorter side. Side lengths support shapes and straight two-point lines/arrows; freehand strokes, standalone text, frames, elbow arrows, and other multi-point paths are not measured.

## Get started

1. **Create:** choose a tool from the toolbar. Drag the note tool onto the canvas, or use the chart, table, formula, and mind-map tools to add richer content.
2. **Customize:** select an element to open its properties. Use **Animate** to configure motion; double-click formulas, charts, or table elements to reopen their editors.
3. **Save your drawing:** open **Storage** from the main menu or the folder tab in the right sidebar. The current canvas is saved automatically in **Drawings**, and edits autosave even with the sidebar closed. Use the icon toolbar to create drawings or folders, save a copy, and import `.excalidraw` files or folders. Use **Download** or **Download folder** for a portable backup; browser storage is local to this browser and site.
4. **Share:** use the adjacent **Export** button to choose an image, animation, or embeddable page. Use **Present** for a clean canvas with the laser pointer selected.

### Choose an export format

| Format | Best for |
| --- | --- |
| **`.excalidraw`** | Keeping the original drawing, data, and animation settings editable. |
| **PNG** | Sharing a raster image, with optional embedded scene data. |
| **SVG** | Sharing vector graphics, with optional embedded scene data. |
| **GIF** | Downloading a looping animation at the selected export scale. Choose a 1–10 second clip and **5, 10, or 20 fps**. |
| **HTML / iframe** | Sharing a standalone animated page or embedding it in another website. |

GIF exports have no app-imposed 2-million-pixel limit. Lower frame rates and shorter clips reduce file size and encoding work; browser memory and GIF format limits still apply. GIF files do not contain editable scene data, so save a separate `.excalidraw` copy when you need to keep editing.

## Install the desktop app

Choose an installer from [GitHub Releases](https://github.com/davidgcorr/vedav/releases):

| Platform | Download | Install |
| --- | --- | --- |
| **macOS** | `.dmg` | Open the disk image and drag the app into **Applications**. |
| **Windows** | `windows-x64-setup.exe` | Run the setup wizard. |
| **Linux** | `.AppImage` or `.deb` | Make the AppImage executable and launch it, or install the Debian package. |

Packaged apps include the editor and fonts; Node.js is not required. Drawing, local saving, and exports work offline. Online collaboration and fetching remote data require an internet connection.

Quit the running app before installing an update. Keep `.excalidraw` backups of important drawings, and check the installed version and build revision under **☰ → Preferences / Preferencias**.

See the [desktop guide](desktop/README.md) for platform-specific instructions, troubleshooting, signing, and update support.

## Guides

- [Charts and data import](desktop/ROUGHVIZ.md)
- [Editable tables](desktop/DATA-TABLES.md)
- [LaTeX and mind maps](desktop/KNOWLEDGE-TOOLS.md)
- [Animated HTML and iframe exports](desktop/HTML-EXPORT.md)
- [Desktop installation and builds](desktop/README.md)
- [Google Drive and Dropbox sync setup](desktop/CLOUD-SYNC.md)
- [Cloudflare deployment](desktop/CLOUDFLARE.md)
- [Reusable editor package](packages/excalidraw/README.md)

## Run from source

Use **Node.js 22.12 or newer**. From the repository root:

```sh
corepack yarn install --frozen-lockfile
corepack yarn start
```

Build the web app:

```sh
corepack yarn cloudflare:build
```

The production output is written to `excalidraw-app/build`.

Build a desktop installer for your current platform:

```sh
corepack yarn desktop:install
corepack yarn desktop:dist
```

Installers are written to `desktop/dist`. See the [desktop build guide](desktop/README.md) for cross-platform builds and release details.

## Deploy

The main site is hosted at [vedav.davidgc.com](https://vedav.davidgc.com/), with a [GitHub Pages mirror](https://davidgcorr.github.io/vedav/). Pushes to `main` or `master` publish only these two sites through the [deployment workflow](.github/workflows/cloudflare-deploy.yml). Both builds share one dependency install; the different URL base paths require separate bundles. New pushes cancel outdated deployments. Tests run separately on pull requests.

For credentials, first-time setup, custom domains, and manual publishing, follow the [Cloudflare deployment guide](desktop/CLOUDFLARE.md). Standalone app releases and optional deployments use [manual release scripts](desktop/DEPLOYMENTS.md).

Live collaboration and the active-drawing MCP connection run on two separate Cloudflare Workers. See the [Workers guide](workers/README.md) for setup, limits, authentication, and manual deployments.

## Contribute and credits

Bug reports, feature requests, and contributions are welcome at [davidgcorr/vedav](https://github.com/davidgcorr/vedav). See [CONTRIBUTING.md](CONTRIBUTING.md) and the [feature milestones](desktop/MILESTONES.md).

VeDav builds on [Excalidraw](https://github.com/excalidraw/excalidraw), with charts powered by [roughViz](https://github.com/davidgcorr/roughViz). Licensed under [MIT](LICENSE); original copyright and dependency license notices are retained.

### AI drawing through MCP

VeDav exposes native drawing tools to connected AI assistants. See the [complete MCP guide](docs/mcp/README.md) for all tool schemas, supported clients, examples and privacy details, or the [public integration page](https://vedav.davidgc.com/mcp.html). Discovery files include `llms.txt`, `mcp.json`, `.well-known/mcp.json` and a registry-format `server.json`. A drawing must be explicitly connected in VeDav; metadata does not install or authorize a client.
