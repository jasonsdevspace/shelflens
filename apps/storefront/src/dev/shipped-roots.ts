import { generateCatalog } from '@shelflens/catalog';

/**
 * The names of the root categories in the catalog the build ships, from the generator call that
 * writes it, for the store's page to keep the room of while its categories are on their way. The
 * store's page always serves that catalog, so its masthead fills in with these. They reach the page
 * as a constant the build writes in, rather than with the generator, which the page has no use for.
 */
const shippedRoots = (): string[] =>
    generateCatalog()
        .categories.filter((category) => category.path.length === 1)
        .map((category) => category.name);

/** The constant each build of the page, and its tests, write the names in as. */
export const shippedRootsDefine = (): Record<string, string> => ({
    __SHIPPED_ROOTS__: JSON.stringify(shippedRoots()),
});
