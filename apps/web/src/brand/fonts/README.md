# `noto-serif-iast-500.woff2`

A cut-down copy of Noto Serif (weight 500) holding only the 32 letters IAST needs for Sanskrit names: ā ī ū ṛ ṝ ḷ ḹ ṅ ṭ ḍ ṇ ś ṣ ḥ ṁ ṃ, in both cases. It's about 3 KB. Fontsource's full `latin-ext` file, which also covers these letters, is 66 KB. See ADR 0014.

- **Licence:** Noto Serif is under the SIL Open Font License 1.1, which allows subsetting and redistribution. Noto has no Reserved Font Name, so the family name stays "Noto Serif".
- **Source:** `@fontsource/noto-serif`, file `noto-serif-latin-ext-500-normal.woff2`.

## Regenerate it (for example after upgrading `@fontsource/noto-serif`)

`pyftsubset` comes from [fonttools](https://fonttools.readthedocs.io/en/latest/subset/). It's a one-off tool, not a project dependency. Run this from the repo root:

```bash
python3 -m venv /tmp/ft && /tmp/ft/bin/pip install fonttools brotli
/tmp/ft/bin/pyftsubset \
  apps/web/node_modules/@fontsource/noto-serif/files/noto-serif-latin-ext-500-normal.woff2 \
  --unicodes="U+0100-0101,U+012A-012B,U+015A-015B,U+016A-016B,U+1E0C-1E0D,U+1E24-1E25,U+1E36-1E39,U+1E40-1E47,U+1E5A-1E5D,U+1E62-1E63,U+1E6C-1E6D" \
  --layout-features='*' --flavor=woff2 \
  --output-file=apps/web/src/brand/fonts/noto-serif-iast-500.woff2
```

If you change the `--unicodes` list, change `unicode-range` in `../fonts.css` to match.
