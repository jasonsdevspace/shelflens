import { SetApart } from './SetApart.jsx';

/**
 * A problem, said in design-kit's callout for something that went wrong. A live callout mounted
 * with its words shows them at once and gives them to a screen reader a moment later, so it is
 * heard though what it belongs to has just been shown, and one mounted empty is out of the flow
 * while it waits.
 */
export const ProblemAlert = ({ problem }: { readonly problem: string | undefined }) => (
    <SetApart tone="danger" live="alert">
        {problem}
    </SetApart>
);
