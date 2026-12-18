# Dubious

Local-first desktop software for manipulating PDFs on macOS, Windows, and Linux.

## Stack

- Tauri 2 and Rust for the desktop shell and native operations
- TypeScript and Vite for the UI
- MuPDF is the selected PDF engine; integration is not implemented yet

## Prerequisites

Install Node.js, Rust stable, and the platform dependencies listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) guide.

## Development

```sh
npm install
npm run tauri dev
```

Build the frontend with `npm run build`. Build the desktop application with `npm run tauri build`.

Rust checks, from `src-tauri`:

```sh
cargo fmt -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-targets
```

## License

Dubious is licensed under AGPL-3.0-or-later. See [LICENSE](LICENSE).
