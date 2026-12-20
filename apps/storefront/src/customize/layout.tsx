import type { Layout } from '../app/parts.js';

export const layout: Layout = {
    product: ({ back, summary, description, sizes, rail }) => (
        <>
            {back}
            {summary}
            {sizes}
            {description}
            {rail}
        </>
    ),
};
