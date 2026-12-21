/** A page or answer handed to a model is cut here: enough for facts, small enough for a free model's context. */
const MAX_TOOL_TEXT = 6000;

/** Cuts a tool answer to `MAX_TOOL_TEXT`, saying so, so the model knows it saw part of it. */
export function truncate(text: string, limit = MAX_TOOL_TEXT): string {
    return text.length <= limit ? text : `${text.slice(0, limit)}\n[…cut at ${limit} characters]`;
}
