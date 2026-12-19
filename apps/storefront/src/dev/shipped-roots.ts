import { generateCatalog } from '@shelflens/catalog';

/**
 * The names of the root categories in the catalog the build ships, from the generator call that
 * writes it, for the store's page and Tarrowby's to keep the room of while their categories are on
 * their way. Both always serve that catalog, so their mastheads fill in with these. They reach the
 * page as a constant the build writes in, rather than with the generator, which the page has no use
 * for.
 */
const shippedRoots = (): string[] =>
    generateCatalog()
        .categories.filter((category) => category.path.length === 1)
        .map((category) => category.name);

/**
 * The names as the page reads them, one to a line. A string rather than a list, since a bundler
 * writes a string in where it is read and nowhere else, and esbuild, which the bundle test measures
 * with, adds a module of its own for a list to every bundle, whether or not it reads it.
 */
export const shippedRootLines = (): string => shippedRoots().join('\n');

/** The constant each build of the page writes the names in as. */
export const shippedRootsDefine = (): Record<string, string> => ({
    __SHIPPED_ROOTS__: JSON.stringify(shippedRootLines()),
});
