/**
 * A full page reload once a save on the client page has succeeded.
 *
 * The in-place refresh of the client page (server action + revalidatePath)
 * sometimes never finishes: the save is stored, but the button stays pending
 * ("Approving…") or the page keeps showing the old state. Seen on main too.
 * The report and dashboard editors (Phase C) and summary approval use the
 * same remedy. Client components only.
 */
export function reloadAfterSave(): void {
  window.location.reload();
}

/** Wraps a useActionState action: reloads when it returns without an error. */
export function withReloadOnSuccess<S extends { error?: string } | undefined, P>(fn: (prev: S, payload: P) => Promise<S>): (prev: S, payload: P) => Promise<S> {
  return async (prev, payload) => {
    const result = await fn(prev, payload);
    if (!result?.error) reloadAfterSave();
    return result;
  };
}
