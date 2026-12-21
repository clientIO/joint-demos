/** A key may only travel over TLS, or to a local development server. */
export function isSafeBaseURL(value: string): boolean {
    try {
        const url = new URL(value);
        if (url.protocol === 'https:') return true;
        return url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    } catch {
        return false;
    }
}
