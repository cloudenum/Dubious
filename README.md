# Dubious

Local-first desktop software for manipulating PDFs on macOS, Windows, and Linux.

## Stack

- Tauri 2 and Rust for the desktop shell and native integrations
- TypeScript and Vite for the UI
- MuPDF.js/WebAssembly behind a `PdfEngine` adapter, with Hyper Compress WebAssembly behind a separate `PdfOptimizer` adapter for PDF optimization.

## Current MVP workflows

- Combine and reorganize PDFs: reorder, duplicate, delete, rotate, crop margins, stamp text/image, then save as.
- Keep independent PDFs open in organizer tabs; opening a PDF creates a new tab, while Add PDF appends to the active tab.
- Split by page ranges, fixed intervals, selected pages, or one output per page.
- Compress with Hyper Compress presets (`low`, `medium`, `high`, `lossless`) and a measured output-size preview.
- Export PDF pages as PNG/JPG at 72, 150, or 300 DPI; create PDFs from PNG/JPG/WebP images.
- Open encrypted PDFs with an in-memory password prompt; inspect document metadata; undo/redo page-model edits.

This is not full SRS acceptance yet. Multi-tab sessions, workers/cancellation, image downsampling compression, full keyboard workflow, 600-page latency, startup/network measurements, and non-Windows desktop validation remain open.

PDF contracts live in `src/pdf/domain`; the MuPDF implementation lives in `src/pdf/infrastructure/mupdf`. The page-edit model is in `src/organizer` and is kept separate from the DOM controller. Tests mirror that structure under `tests`.

File access stays narrow: Tauri native file/folder picks grant runtime access to picked paths; the capability file enables only dialog open/save/confirm and needed file read/write commands. Output names are collision-checked; range and image exports require confirmation before replacing existing files.

## Prerequisites

Install Node.js, Rust stable, and the platform dependencies listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) guide.

## Development

```sh
npm install
npm run tauri dev
```

Run the unit tests with `npm test`. Build the frontend with `npm run build`; build the desktop application with `npm run tauri build`.

Rust checks, from `src-tauri`:

```sh
cargo fmt -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-targets
```

## License

Dubious is licensed under AGPL-3.0-or-later. See [LICENSE](LICENSE).
