import { Moon, Sun } from 'lucide-react';
import type { Theme } from '@/hooks/use-theme';

interface ThemeToggleProps {
    readonly theme: Theme;
    readonly onToggle: () => void;
}

/** Switches between the light and the dark theme. */
export function ThemeToggle({ theme, onToggle }: ThemeToggleProps) {
    const isDark = theme === 'dark';
    return (
        <button
            type="button"
            className="pressable grid size-9 place-items-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink"
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={onToggle}
        >
            {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </button>
    );
}
