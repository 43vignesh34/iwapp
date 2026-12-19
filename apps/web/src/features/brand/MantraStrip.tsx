import { brand } from '../../brand/brand';
import classes from './brand.module.css';

/** The Hare Kṛṣṇa mahā-mantra across the top of every page, like iskconwhitefield.org. */
export function MantraStrip() {
  // lang: Sanskrit in Latin script, so screen readers don't try to read it as English.
  return (
    <p className={classes.mantra} lang="sa-Latn">
      {brand.mantra}
    </p>
  );
}
