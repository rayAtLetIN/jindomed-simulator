# Learning site and Algorithm Lab

Both are static pages copied into the Vite build from `public/`:

- `public/learn/index.html` — the learning site (handbook chapters with embedded lab experiments), 繁 / 简 / EN.
- `public/lab/index.html` — the JindoCloud Algorithm Lab. `?embed=1&lang=hans#hung` opens one experiment without the site header (used by the learning site).

After `npm run build` they are served at `<site>/learn/` and `<site>/lab/`.

## Rebuilding

Requires Python 3 with `markdown` and `opencc` (`pip install markdown opencc-python-reimplemented`).

1. Algorithm Lab: edit `tools/algorithm-lab/template.html` or `strings.py` (English + Traditional; Simplified is generated), then
   `cd tools/algorithm-lab && python3 build.py` and copy `index.html` to `public/lab/`.
2. Learning site: the Simplified text comes from the Claude Doc "JindoCloud 核心算法学习手册 v3.1" (export as Markdown to `src/hans_full.md`).
   Traditional is converted automatically; English is `src/en_full.md`.
   `cd tools/learn-site && python3 build.py`, then copy `dist/pages/learn/index.html` to `public/learn/`.

The technical document v3.1 is the reference for every rule; update it first, then the handbook, then rebuild.
