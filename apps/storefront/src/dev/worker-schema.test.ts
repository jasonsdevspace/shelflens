// @vitest-environment node
import { buildSchema, introspectionFromSchema, printSchema } from 'graphql';
import { describe, expect, it } from 'vitest';

import { SCHEMA_SOURCE } from '../../../../packages/api/src/generated/schema-source.js';
import { schemaCutter, withoutDescriptions } from './worker-schema.js';

describe('the schema the worker carries', () => {
    const whole = buildSchema(SCHEMA_SOURCE);
    const cut = buildSchema(withoutDescriptions(SCHEMA_SOURCE));

    it('is the API’s own in everything but its descriptions', () => {
        const options = { descriptions: false };
        expect(introspectionFromSchema(cut, options)).toEqual(
            introspectionFromSchema(whole, options)
        );
    });

    it('has no description left', () => {
        expect(printSchema(whole)).toContain('"""');
        expect(printSchema(cut)).not.toContain('"""');
    });

    it('keeps a field named description, and a default that is text', () => {
        expect(
            withoutDescriptions('"Gone" type Query { "Gone" description(like: String = "a"): Int }')
        ).toBe('type Query{description(like:String="a"):Int}');
    });
});

describe('the schema of one build', () => {
    it('fails the build when its module was never asked for', () => {
        const cutter = schemaCutter();
        expect(cutter.finish).toThrow('its module was not found');
        cutter.module();
        expect(cutter.finish).not.toThrow();
    });
});
