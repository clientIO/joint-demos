import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';

function getSystemTheme(): Theme {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/**
 * Light/dark theme: follows the OS until the user toggles, then holds that
 * choice for the session. Drives the `.dark` class on <html> (Tailwind `dark:`
 * variant + the tokens in index.css). index.html applies the OS scheme before
 * first paint so there is no flash.
 */
export function useTheme(): { readonly theme: Theme; readonly toggle: () => void } {
    const [theme, setTheme] = useState<Theme>(getSystemTheme);
    const [isOverridden, setIsOverridden] = useState(false);

    useEffect(() => {
        document.documentElement.classList.toggle('dark', theme === 'dark');
    }, [theme]);

    useEffect(() => {
        if (isOverridden) return;
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = (event: MediaQueryListEvent) => setTheme(event.matches ? 'dark' : 'light');
        media.addEventListener('change', onChange);
        return () => media.removeEventListener('change', onChange);
    }, [isOverridden]);

    const toggle = () => {
        setIsOverridden(true);
        setTheme((current) => (current === 'dark' ? 'light' : 'dark'));
    };
    return { theme, toggle };
}
