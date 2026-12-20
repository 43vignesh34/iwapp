# 0014. ISKCON Whitefield look and feel, and swappable brand assets

- **Status:** Accepted
- **Date:** 2026-12-19
- **Deciders:** developer (b-suresh)

## Context

- The web app showed "IWApp" in a generic saffron theme. Spec §7 asks for "a calm devotional palette with saffron accents" and adds that "the temple can supply its logo and colours".
- For staging, the developer wants the app to match the temple's own site, iskconwhitefield.org: its lotus logo, colours, a Hare Kṛṣṇa mantra strip, a Kṛṣṇa darśana photo and the Founder-Ācārya line. The temple will supply original files for production.
- Constraints:
  - It must stay light. The spec caps the initial JS at 250 KB gzipped, and leaders mostly use phones.
  - Sanskrit names need IAST diacritics (ā ī ṛ ṣ ṇ ś …) to display correctly.
  - The repository is public (ADR 0005).

## Decision

1. **Colours.** The temple's maroon `#78192C` replaces saffron as the primary colour. Its coral `#F56748` is an accent for **decoration only**: white text on it is about 3:1, below WCAG AA. The page background is a warm cream (`--iw-page-bg`), and cards stay white. This follows the temple's colours as §7 allows, rather than the "saffron accents" baseline.
2. **Fonts.** Headings use **Noto Serif 500** and body text keeps the device's system font.
   - Forum (the temple site's heading font) and EB Garamond were tried in a mockup. Forum drops IAST letters, and EB Garamond's ī reads as î at heading size.
   - Noto Serif comes from `@fontsource/noto-serif` (OFL-1.1), `latin` subset only (15 KB).
   - Fontsource's `latin-ext` file would add 66 KB just for the diacritics. Instead we commit a **2.8 KB subset with only the 32 IAST letters** (`apps/web/src/brand/fonts/`), made with fonttools. Vite inlines it into the CSS.
3. **One place for the brand.** The swap contract:
   - Images live in `apps/web/public/brand/` under fixed names.
   - Names, wording, alt text and image sizes live in `apps/web/src/brand/brand.ts`.
   - Components never hard-code a brand name or an image path.
   - Production swaps the files (and sizes, if they differ) with no code change. See `public/brand/README.md`.
4. **Images in git.** The temple's logo and darśana photo, taken from iskconwhitefield.org and optimised (WebP, about 60 KB in total), are **committed to this public repository** with the temple's OK.
   - Rejected: a private brand repo copied in at deploy time. It keeps the images out of public history, but needs a token and a deploy step.
   - Rejected: placeholders only. Staging would have no photo.
5. **Where decoration goes.** The darśana photo appears only on the sign-in page, at the side on desktop or the top on phones, never next to data or at the bottom of a page. The mantra strip and footer appear on every page. They're plain text and CSS, with no animation.

## Consequences

- **Good:**
  - It looks like ISKCON Whitefield.
  - About 25 KB extra on app pages (font + logo) and about 55 KB on sign-in on phones. No extra JavaScript, and nothing blocks rendering (`font-display: swap`, explicit image sizes).
  - The production swap is a file copy.
- **Bad:**
  - The temple's images are now in public git history for good. Deleting them later won't remove them.
  - The hand-made font subset must be regenerated if `@fontsource/noto-serif` changes (command in `src/brand/fonts/README.md`).
  - The logo file has a white, not transparent, background, so it only sits on white surfaces.
- **Follow-ups:**
  - Ask the temple for an SVG logo with a transparent background and an original darśana photo for production.
  - Commit only images the temple agrees to publish.
