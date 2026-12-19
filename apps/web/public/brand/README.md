# Brand images: how to swap them

Every brand image lives in this folder under a **fixed name**. To change one (for example, the temple's original files for production):

1. **Replace the file and keep its name.** No code change is needed.
2. If the new image has a **different width or height**, update its `width`/`height` in `apps/web/src/brand/brand.ts`. The browser uses them to reserve space before the image loads, so the page doesn't jump.
3. Run `pnpm dev` and check `/sign-in` and any signed-in page at 360 px and on desktop.

Brand **text** (names, Founder-Ācārya line, address, mantra) and the images' alt text are also in `brand.ts`. See ADR 0014.

| File                   | Used for                                             | Size now       | Keep it under |
| ---------------------- | ---------------------------------------------------- | -------------- | ------------- |
| `logo.webp`            | Header (every page) and sign-in card                 | 182×191, 6 KB  | 15 KB         |
| `darshan-tall.webp`    | Sign-in photo beside the card (desktop, from 768 px) | 340×480, 29 KB | 40 KB         |
| `darshan-wide.webp`    | Sign-in photo above the card (phones)                | 640×285, 18 KB | 30 KB         |
| `lotus.webp`           | Faint watermark behind the sign-in card (decorative) | 320×320, 10 KB | 15 KB         |
| `favicon-32.png`       | Browser tab icon                                     | 32×32          | 5 KB          |
| `apple-touch-icon.png` | Phone home-screen icon                               | 180×180        | 20 KB         |

An SVG logo would be sharper and smaller. If the temple supplies one, save it as `logo.svg` and change `images.logo.src` in `brand.ts`.

## Making an image small

[`cwebp`](https://developers.google.com/speed/webp/docs/cwebp) (`brew install webp`):

```bash
# Darśana photo: crop (x y width height) from the original, then resize and compress
cwebp -q 68 -crop 280 0 340 480 original.jpg -o darshan-tall.webp
cwebp -q 68 -crop 0 0 720 320 -resize 640 0 original.jpg -o darshan-wide.webp
# Logo
cwebp -q 85 logo.png -o logo.webp
```

## Where the current files came from

They're the temple's own images, taken from iskconwhitefield.org and used with the temple's OK for staging. This repository is **public**, so anything committed here stays in git history for good (ADR 0005, ADR 0014). Commit only images the temple has agreed to publish.
