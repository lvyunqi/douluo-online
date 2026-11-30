# Repository Guidance

## Rust build and test policy

- Rust builds, checks, tests, Clippy, and executable Rust benchmarks must run only in GitHub Actions workflows.
- Do not run `cargo build`, `cargo check`, `cargo test`, `cargo clippy`, `rustc`, or equivalent local commands that compile or execute Rust project code.
- Run Rust formatting checks in the CI workflow as well. Make Rust changes locally, push them to a branch or pull request, and inspect the GitHub Actions result before considering them verified.
- Do not commit local Rust build artifacts. `/target/` is ignored.

## Project documentation

- Keep architecture and gameplay decisions in `docs/` and link new design documents from `README.md`.
- Treat numeric values marked as proposals as unbalanced until simulation and playtesting validate them.

## Image generation

- For image generation requests in this project, use `npm run generate:image -- generate --prompt "..." --out artifacts/image.png` from the repository root. The command reads the local NewAPI channel settings. See [image generation](docs/image-generation.md).

## WorldForge

Use the released WorldForge SDK and pinned Rust dependency. For changes to assets, materials, rigs or effects, register the game factory in the existing asset lab and verify it through its inspection API. Follow the matching [WorldForge skill](https://github.com/lvyunqi/WorldForge/blob/v0.1.0/skills/worldforge/SKILL.md).
