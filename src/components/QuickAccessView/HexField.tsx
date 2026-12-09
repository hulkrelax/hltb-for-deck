import { TextField } from 'decky-frontend-lib';
import { useEffect, useState } from 'react';
import { normalizeHex } from '../../services/appearance';

type HexFieldProps = {
    label: string;
    description?: string;
    /** '' means "inherit"; otherwise '#RRGGBB'. */
    value: string;
    onCommit: (value: string) => void;
};

/**
 * Hex colour entry. This lib version has no colour picker, so the field has to
 * parse text.
 *
 * The draft is kept locally and only committed once it parses, because a
 * half-typed code is not a colour: committing on every keystroke would store
 * '#0D7' as a valid three-digit shorthand on the way to typing '#0D73A0', and
 * the swatch would jump around while typing. Clearing the field commits '' and
 * means "inherit".
 */
export const HexField = ({
    label,
    description,
    value,
    onCommit,
}: HexFieldProps) => {
    const [draft, setDraft] = useState(value);

    // Re-sync when the stored value changes elsewhere, e.g. the reset button.
    useEffect(() => {
        setDraft(value);
    }, [value]);

    const trimmed = draft.trim();
    const parsed = normalizeHex(trimmed);
    const isEmpty = trimmed === '';

    const commit = (next: string) => {
        if (next !== value) onCommit(next);
    };

    const onChange = (event: { target: { value: string } }) => {
        const raw = String(event?.target?.value ?? '');
        setDraft(raw);
        const candidate = raw.trim();
        if (candidate === '') {
            commit('');
            return;
        }
        // Only a full six digits commits while typing; the three-digit
        // shorthand waits for blur for the reason in the doc comment.
        const hex = normalizeHex(candidate);
        if (hex && candidate.replace(/^#/, '').length === 6) commit(hex);
    };

    const onBlur = () => {
        if (isEmpty) {
            commit('');
            return;
        }
        if (parsed) {
            commit(parsed);
            setDraft(parsed);
            return;
        }
        // Unparseable: drop it and show what is actually stored.
        setDraft(value);
    };

    const hint = isEmpty
        ? description ?? ''
        : parsed
        ? description ?? ''
        : 'Enter a hex code such as #1A9FFF, or clear the field.';

    return (
        <div
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                width: '100%',
            }}
        >
            <div
                style={{
                    flex: '0 0 auto',
                    width: 24,
                    height: 24,
                    borderRadius: 4,
                    border: '1px solid rgba(255,255,255,0.3)',
                    background: parsed ?? 'transparent',
                }}
            />
            <div style={{ flex: '1 1 auto', minWidth: 0 }}>
                <TextField
                    label={label}
                    description={hint}
                    value={draft}
                    placeholder="#RRGGBB"
                    bShowClearAction={true}
                    onChange={onChange}
                    onBlur={onBlur}
                />
            </div>
        </div>
    );
};
