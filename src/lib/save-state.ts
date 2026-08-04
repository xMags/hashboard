/**
 * The editor's save state, lifted out of the editor component.
 *
 * The design puts this indicator in the DOCUMENT TOOLBAR, next to the title —
 * not next to the prose. The editor is the only thing that knows the state, and
 * the toolbar is the only thing that knows where it goes, so the editor
 * publishes it and the page renders it. Keeping the type here (rather than
 * exported from a `.svelte` file) means both can import it without importing
 * each other.
 */
/**
 * `unsaved` is distinct from `saving` on purpose: between a keystroke and the
 * request actually going out there is a deliberate pause (see the autosave
 * pacing in DocEditor), and showing "saving…" during it claims something that
 * is not happening. The two states also mean different things to the reader —
 * "your work is in flight" versus "your work is still only in this tab".
 */
export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'conflict' | 'error';

export type SaveStateValue = {
	status: SaveStatus;
	/** The version the editor is currently based on. */
	version: number;
	/** Clock time of the last successful save, e.g. `14:32`. */
	at: string | null;
	/** The version someone else wrote, when we are in conflict. */
	conflictVersion: number | null;
};

export function initialSaveState(version: number): SaveStateValue {
	return { status: 'saved', version, at: null, conflictVersion: null };
}
