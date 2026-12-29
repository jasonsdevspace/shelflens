/**
 * What a record holds under a name, or nothing. Only a name of its own counts, since every object
 * answers to a few more, such as `constructor`, that no caller put there.
 */
export const named = <T>(
    record: Readonly<Record<string, T>> | undefined,
    name: string
): T | undefined => (record && Object.hasOwn(record, name) ? record[name] : undefined);
