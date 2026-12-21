/** "1 source", "3 sources": the word in the right number (pass the plural when adding "s" is wrong). */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
    return `${count} ${count === 1 ? singular : pluralForm}`;
}
