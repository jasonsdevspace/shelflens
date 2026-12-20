interface Rating {
    readonly average: number;
    readonly count: number;
}

/** Whether a product is called top rated: 4.5 stars or more, from enough ratings to mean it. */
export const topRated = (rating: Rating | null | undefined): boolean =>
    (rating?.average ?? 0) >= 4.5 && (rating?.count ?? 0) >= 100;
