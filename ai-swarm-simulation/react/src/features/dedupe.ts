/** The first item of each id, in order: models and rounds may propose the same entity or tie twice. */
export function dedupeById<T extends { readonly id: string }>(items: readonly T[]): T[] {
    const seen = new Set<string>();
    return items.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
}
