# Dubious

Local-first desktop software for manipulating PDFs on macOS, Windows, and Linux.

## Stack

- Tauri 2 and Rust for the desktop shell and native integrations
- TypeScript and Vite for the UI
- MuPDF.js/WebAssembly behind a `PdfEngine` adapter; the organizer UI is not connected yet

PDF contracts live in `src/pdf/domain`; the MuPDF implementation lives in `src/pdf/infrastructure/mupdf`. Adapter tests mirror that structure under `tests/pdf`.

## Prerequisites

Install Node.js, Rust stable, and the platform dependencies listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) guide.

## Development

```sh
npm install
npm run tauri dev
```

Run the PDF adapter tests with `npm test`. Build the frontend with `npm run build`; build the desktop application with `npm run tauri build`.

Rust checks, from `src-tauri`:

```sh
cargo fmt -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-targets
```

## License

Dubious is licensed under AGPL-3.0-or-later. See [LICENSE](LICENSE).
