import {
    Button,
    Callout,
    ChoiceField,
    InputField,
    SelectField,
} from '@jasonsdevspace/design-kit/react';
import {
    type FormEvent,
    type KeyboardEvent,
    type ReactNode,
    type RefObject,
    useEffect,
    useId,
    useRef,
} from 'react';

import {
    ACTIONS,
    type Form,
    isTarget,
    keptLine,
    type Named,
    namesProducts,
    type Problems,
    startStep,
    stepsOf,
    type Target,
    TARGETS,
} from './rule-form.js';
import { onlyUnderRelevance } from './setAside.js';
import type { RulesEditor } from './useRulesEditor.js';

/** How the form names each target, so a target added to the list needs a name to compile. */
const TARGET_LABELS: Readonly<Record<Target, string>> = { product: 'A product', brand: 'A brand' };

/** Which products a rule may name, said once, above the first product field. */
const SKU_HINT =
    'Choose from the list, which holds products the results have shown. The field fills with the product\u2019s code.';

/*
 * One rule, as a form of the design kit's fields. Every change goes up at
 * once, so the results beside the panel preview the draft while it is
 * typed. A problem is said above its field, after any hint the field has,
 * which stays, and only once the merchandiser has tried to save, so a half
 * typed rule is not told off.
 */

export interface RuleFormProps {
    readonly form: Form;
    readonly problems: Problems;
    /** Whether a save was tried, which is when problems are shown. */
    readonly tried: boolean;
    readonly products: readonly Named[];
    readonly brands: readonly string[];
    /** Whether the rule is one the store already has, which can be removed. */
    readonly existing: boolean;
    readonly fields: RefObject<HTMLFormElement | null>;
    /** What came of the last save or removal, said beside the buttons. */
    readonly message: RulesEditor['message'];
    /** Reads the rules again, where they stopped a change, asked for with this button if not a save. */
    readonly onRetry: (pressed: HTMLElement | undefined) => void;
    readonly onChange: (next: Form) => void;
    readonly onSave: () => void;
    readonly onCancel: () => void;
    readonly onRemove: () => void;
}

/**
 * The name the page or the rule has shown for a SKU, which outlives the product's place on the
 * page.
 */
const nameOf = (named: readonly Named[], sku: string): string =>
    named.find((product) => product.sku === sku.trim())?.name ?? '';

const ProductFields = ({
    id,
    form,
    problems,
    products,
    onChange,
}: Pick<RuleFormProps, 'form' | 'problems' | 'products' | 'onChange'> & {
    readonly id: string;
}) => (
    <>
        {form.skus.map((sku, index) => (
            // The first field's hint says which products a rule may name, and every field after
            // it is described by that hint too. The name of the product a field holds is below
            // it, rather than in a hint above it, so the field never moves as a SKU is typed.
            <div key={index} className="rules-field">
                <InputField
                    id={`${id}-sku-${index}`}
                    label={index === 0 ? 'Product' : 'Another product'}
                    hint={index === 0 ? SKU_HINT : undefined}
                    error={problems.skuAt === index ? problems.skus : undefined}
                    list={`${id}-products`}
                    value={sku}
                    aria-describedby={
                        index === 0
                            ? `${id}-sku-0-line`
                            : `${id}-sku-0-hint ${id}-sku-${index}-line`
                    }
                    onChange={(event) =>
                        onChange({
                            ...form,
                            skus: form.skus.map((kept, i) =>
                                i === index ? event.target.value : kept
                            ),
                        })
                    }
                />
                <span id={`${id}-sku-${index}-line`} className="dk-field-hint">
                    {nameOf([...products, ...form.seen], sku)}
                </span>
            </div>
        ))}
        <datalist id={`${id}-products`}>
            {products.map((product) => (
                <option key={product.sku} value={product.sku}>
                    {product.name}
                </option>
            ))}
        </datalist>
        {(form.action === 'pin' || form.action === 'hide') && (
            <Button text small onClick={() => onChange({ ...form, skus: [...form.skus, ''] })}>
                Add another product
            </Button>
        )}
    </>
);

const BrandField = ({
    id,
    form,
    problems,
    brands,
    onChange,
}: Pick<RuleFormProps, 'form' | 'problems' | 'brands' | 'onChange'> & {
    readonly id: string;
}) => (
    <SelectField
        id={`${id}-brand`}
        label="Brand"
        error={problems.brand}
        value={form.brand}
        onChange={(event) => onChange({ ...form, brand: event.target.value })}
    >
        {/* The rule's own brand stays in the list where the results no longer hold it, as a
            filter can leave it out. */}
        {[...new Set(['', ...brands, form.brand])].map((brand) => (
            <option key={brand} value={brand}>
                {brand || 'Choose a brand'}
            </option>
        ))}
    </SelectField>
);

const WeightField = ({
    id,
    form,
    onChange,
}: Pick<RuleFormProps, 'form' | 'onChange'> & { readonly id: string }) => {
    if (form.action !== 'boost' && form.action !== 'bury') return null;
    return (
        <SelectField
            id={`${id}-step`}
            label="How much"
            hint={onlyUnderRelevance(form.action)}
            value={form.step}
            onChange={(event) => onChange({ ...form, step: Number(event.target.value) })}
        >
            {stepsOf(form.action, form.own).map((step, index) => (
                <option key={step.label} value={index}>
                    {step.label}
                </option>
            ))}
        </SelectField>
    );
};

/** The last press of a button that changes the rules. */
interface Press {
    /** The button, or nothing for a save, which Enter in a field asks for as well. */
    readonly button: HTMLElement | undefined;
    /** What had focus then, which in Safari is not the button. */
    readonly focus: Element | null;
}

/**
 * The form's buttons, under what came of the last press of one. The alert is in the form before
 * anything is saved, and anew for each failure, so the same words a second time are heard again.
 */
const Actions = ({
    message,
    onRetry,
    press,
    children,
}: Pick<RuleFormProps, 'message'> & {
    readonly onRetry: () => void;
    /** What the message answers. A form drawn again, as when a tablet is turned, has none. */
    readonly press: RefObject<Press | undefined>;
    readonly children: ReactNode;
}) => {
    const buttons = useRef<HTMLDivElement>(null);
    const wrong = message?.failed === true ? message : undefined;
    const failure = wrong && `${String(wrong.at)} ${wrong.text}`;
    useEffect(() => {
        const row = buttons.current;
        const from = press.current;
        if (!row || !failure || !from) return;
        // A late answer never pulls the page away from a visitor who went on to something else. A
        // read can fail before focus has gone on from "Try again", which left with the last message.
        const at = document.activeElement;
        const left = at === document.body && from.focus?.isConnected === false;
        if (at !== from.focus && !left && !row.contains(at)) return;
        // The message takes the buttons' place, so they are brought into view and then it is, which
        // wins where there is no room for both.
        row.scrollIntoView({ block: 'nearest' });
        row.previousElementSibling?.scrollIntoView({ block: 'nearest' });
    }, [failure, press]);
    return (
        <>
            {message && !wrong && <Callout live="status">{message.text}</Callout>}
            <Callout
                key={wrong?.at ?? 0}
                tone="danger"
                live="alert"
                actions={wrong?.again === true && <Button onClick={onRetry}>Try again</Button>}
            >
                {wrong?.text}
            </Callout>
            <div className="dk-actions" ref={buttons}>
                {children}
            </div>
        </>
    );
};

export const RuleForm = (props: RuleFormProps) => {
    const { form, problems, tried, existing, fields, onChange, onSave, onCancel, onRemove } = props;
    const id = useId();
    const kept = keptLine(form.kept);
    // The problems the form says, which are none until a save is tried.
    const said = tried ? problems : {};
    const adjusts = form.action === 'boost' || form.action === 'bury';
    const press = useRef<Press>(undefined);
    const pressed = (button?: HTMLElement) => {
        press.current = { button, focus: document.activeElement };
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        pressed();
        onSave();
    };
    // The press that opens a rule moves focus to its name, where the same key held down would go on
    // to save it.
    const hold = (event: KeyboardEvent) => {
        if (event.repeat && event.key === 'Enter') event.preventDefault();
    };
    return (
        <form ref={fields} className="rules-form" onSubmit={submit} onKeyDown={hold}>
            <InputField
                id={`${id}-name`}
                label="Name"
                hint={`Under each card it appears as rule ${form.id}`}
                value={form.name}
                onChange={(event) => onChange({ ...form, name: event.target.value })}
            />
            {/* What else decides when the rule applies is read with its searches. */}
            <div className="rules-field">
                <InputField
                    id={`${id}-words`}
                    label="Search words"
                    hint="Separate alternatives with commas, like jacket, jackets"
                    error={said.words}
                    value={form.words}
                    aria-describedby={kept === undefined ? undefined : `${id}-kept`}
                    onChange={(event) => onChange({ ...form, words: event.target.value })}
                />
                {kept !== undefined && (
                    <span id={`${id}-kept`} className="dk-field-hint">
                        {kept}
                    </span>
                )}
            </div>
            <ChoiceField
                id={`${id}-action`}
                label="What the rule does"
                name={`${id}-action`}
                choices={ACTIONS.map((action) => ({
                    value: action.value,
                    label: action.label,
                    hint: action.gloss,
                    checked: form.action === action.value,
                    onChange: () =>
                        onChange({
                            ...form,
                            action: action.value,
                            step: startStep(action.value, form.opened),
                        }),
                }))}
            />
            {adjusts && (
                <SelectField
                    id={`${id}-target`}
                    label="On"
                    value={form.target}
                    onChange={(event) => {
                        const { value } = event.target;
                        if (!isTarget(value)) return;
                        onChange({ ...form, target: value });
                    }}
                >
                    {TARGETS.map((target) => (
                        <option key={target} value={target}>
                            {TARGET_LABELS[target]}
                        </option>
                    ))}
                </SelectField>
            )}
            {namesProducts(form) ? (
                <ProductFields id={id} {...props} problems={said} />
            ) : (
                <BrandField id={id} {...props} problems={said} />
            )}
            <WeightField id={id} form={form} onChange={onChange} />
            <Actions
                message={props.message}
                press={press}
                onRetry={() => {
                    const button = press.current?.button;
                    pressed(button);
                    props.onRetry(button);
                }}
            >
                <Button type="submit" accent>
                    Save rule
                </Button>
                <Button onClick={onCancel}>Cancel</Button>
                {existing && (
                    <Button
                        text
                        small
                        onClick={(event) => {
                            pressed(event.currentTarget);
                            onRemove();
                        }}
                    >
                        Remove rule
                    </Button>
                )}
            </Actions>
        </form>
    );
};
