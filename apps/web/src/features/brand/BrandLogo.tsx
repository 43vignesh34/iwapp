import { brand } from '../../brand/brand';

/** The temple logo at a given height; the width follows the file's own proportions. */
export function BrandLogo({ height }: { height: number }) {
  const logo = brand.images.logo;
  return (
    <img
      src={logo.src}
      alt={logo.alt}
      height={height}
      width={Math.round((logo.width * height) / logo.height)}
      style={{ display: 'block' }}
    />
  );
}
