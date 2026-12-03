import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
    return (
        <input
            className={cn(
                'flex h-8 w-full rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-surface)] px-2.5 text-[13px] text-[var(--ct-ink)] placeholder:text-[var(--ct-ink-muted)] transition-[border-color,background-color] duration-150 hover:border-[var(--ct-border-strong)] focus:border-[var(--ct-accent)] disabled:cursor-not-allowed disabled:opacity-50',
                className
            )}
            {...props}
        />
    );
}
