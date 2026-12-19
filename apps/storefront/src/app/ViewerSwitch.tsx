import type { CustomerGroup } from '../client/graphql.js';

/** Who the reviewer is shopping as. A real store would take this from the session. */
export const ViewerSwitch = ({
    group,
    onChange,
}: {
    readonly group: CustomerGroup;
    readonly onChange: (group: CustomerGroup) => void;
}) => (
    <label className="viewer">
        Shopping as
        <select
            className="dk-select"
            value={group}
            onChange={(event) => onChange(event.target.value === 'member' ? 'member' : 'guest')}
        >
            <option value="guest">Guest</option>
            <option value="member">Member</option>
        </select>
    </label>
);

/** The room the switch takes, drawn as it is, with no state or handlers. */
export const ViewerRoom = () => (
    <label className="viewer">
        Shopping as
        <select className="dk-select" defaultValue="guest">
            <option value="guest">Guest</option>
            <option value="member">Member</option>
        </select>
    </label>
);
