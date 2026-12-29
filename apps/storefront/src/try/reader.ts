import { guessMapping } from './mapping.js';
import { readFile } from './read-file.js';
import { Review } from './Review.jsx';
import { toCatalog } from './to-catalog.js';

/**
 * The part of the page that reads a file: what turns one into products, and the review drawn from
 * it. The page asks for it apart from its own script, through load-reader.ts, so a visitor whose
 * products are kept reaches the store without it. The page takes only types from these modules,
 * which `npm run budget` holds.
 */
export const reader = { guessMapping, readFile, Review, toCatalog };

export type Reader = typeof reader;
