import type { Part } from '../app/parts.js';
import type { Suggestion } from '../search/useSuggestions.js';

export const suggestion: Part<Suggestion> = (shown, content) => {
    // Leave a past search as the store draws it.
    if (shown.kind === 'recent') return content;

    // Replace a suggested phrase with words of your own.
    if (shown.kind === 'query') return <span>Search for {shown.phrase}</span>;

    // Add a label to a product with many ratings.
    const { rating } = shown.product;
    if (!rating || rating.count < 1000) return content;
    return (
        <>
            {content} <span className="dk-badge">Popular</span>
        </>
    );
};
