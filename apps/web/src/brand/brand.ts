/**
 * Everything brand-specific in one place: names, wording and image metadata (ADR 0014).
 *
 * The image files live in `public/brand/` under FIXED names. To swap them (for example the
 * temple's originals for production), replace the files and keep the names; change only the
 * width/height below if the new file's size differs. See `public/brand/README.md`.
 * No component hard-codes a brand name or an image path: import from here.
 */

export interface BrandImage {
  /** Served from `public/`, so it never enters the JS bundle. */
  readonly src: string;
  readonly alt: string;
  /** Intrinsic size: lets the browser reserve space before the file arrives (no layout jump). */
  readonly width: number;
  readonly height: number;
}

export const brand = {
  orgName: 'ISKCON Whitefield',
  orgFullName: 'International Society for Krishna Consciousness',
  appName: 'Congregation Portal',
  founderLine: 'Founder-Ācārya: His Divine Grace A.C. Bhaktivedanta Swami Prabhupāda',
  founderLineShort: 'Founder-Ācārya: Śrīla Prabhupāda',
  address: 'Ajagondanahalli, Whitefield, Bengaluru 560087',
  mantra:
    'Hare Kṛṣṇa Hare Kṛṣṇa · Kṛṣṇa Kṛṣṇa Hare Hare · Hare Rāma Hare Rāma · Rāma Rāma Hare Hare',
  greeting: 'Hare Kṛṣṇa',

  images: {
    logo: {
      src: '/brand/logo.webp',
      alt: 'ISKCON Whitefield',
      width: 182,
      height: 191,
    },
    /** Desktop crop of the darśana photo (portrait), shown beside the sign-in card. */
    darshanTall: {
      src: '/brand/darshan-tall.webp',
      alt: 'Lord Kṛṣṇa playing the flute, ISKCON Whitefield temple',
      width: 340,
      height: 480,
    },
    /** Phone crop of the same photo (landscape), shown above the sign-in card. */
    darshanWide: {
      src: '/brand/darshan-wide.webp',
      alt: 'Lord Kṛṣṇa playing the flute, ISKCON Whitefield temple',
      width: 640,
      height: 285,
    },
    /** Decorative only (CSS background on the sign-in page), so it has no alt text. */
    lotusWatermark: '/brand/lotus.webp',
  },
} as const satisfies Record<string, unknown> & {
  images: {
    logo: BrandImage;
    darshanTall: BrandImage;
    darshanWide: BrandImage;
    lotusWatermark: string;
  };
};
