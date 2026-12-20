/**
 * The designs the demo can be seen in, in the order the "Demo design" bar lists them, each by its
 * name there and its path under the store's own. Every page in a design is written from this one
 * list as the build draws its first screen, so a design added here is a link on all of them. Only
 * the build reads it, and no page's script carries the name of a design it does not draw.
 */
export const DESIGNS: readonly { readonly name: string; readonly path: string }[] = [
    { name: 'Default', path: '' },
    { name: 'Jasonby', path: 'jasonby/' },
];
