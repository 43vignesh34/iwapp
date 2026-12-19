import { brand } from '../../brand/brand';
import classes from './brand.module.css';

/**
 * The Kṛṣṇa darśana photo on the sign-in page (ADR 0014).
 *
 * Phones (under 48em = 768 px) show `darshanWide`, a landscape strip above the card.
 * From 48em up, `darshanTall` sits beside the card. Each device downloads ONE file only.
 * `classes.darshan` (brand.module.css) sizes the <img> for both layouts.
 */
export function Darshan() {
  const { darshanTall, darshanWide } = brand.images;

  return (
    <picture className={classes.darshan}>
      {/* The browser uses the first <source> whose media matches, so desktop goes here... */}
      <source
        media="(min-width: 48em)"
        srcSet={darshanTall.src}
        width={darshanTall.width}
        height={darshanTall.height}
      />
      {/* ...and the <img> is the fallback: phones (mobile first), and old browsers. */}
      <img
        src={darshanWide.src}
        alt={darshanWide.alt}
        width={darshanWide.width}
        height={darshanWide.height}
        decoding="async"
      />
    </picture>
  );
}
