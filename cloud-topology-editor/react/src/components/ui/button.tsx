import type { ButtonHTMLAttributes } from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
    'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--ct-radius-sm)] text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-150 active:translate-y-[0.5px] disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none',
    {
        variants: {
            variant: {
                primary:
          'bg-[var(--ct-accent)] text-[var(--ct-accent-ink)] hover:bg-[var(--ct-accent-hover)] border border-transparent',
                secondary:
          'bg-[var(--ct-surface-subtle)] text-[var(--ct-ink)] hover:bg-[var(--ct-surface-hover)] border border-[var(--ct-border)]',
                ghost:
          'bg-transparent text-[var(--ct-ink-secondary)] hover:bg-[var(--ct-surface-subtle)] hover:text-[var(--ct-ink)] border border-transparent',
                danger:
          'bg-[var(--ct-danger-soft)] text-[var(--ct-danger)] hover:brightness-95 border border-transparent',
            },
            size: {
                sm: 'h-7 px-2.5 text-[12px]',
                md: 'h-8 px-3',
                icon: 'h-8 w-8 p-0',
            },
        },
        defaultVariants: {
            variant: 'secondary',
            size: 'md',
        },
    }
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  readonly asChild?: boolean;
}

export function Button({
    className,
    variant,
    size,
    asChild = false,
    type = 'button',
    ...props
}: ButtonProps) {
    const Comp = asChild ? Slot : 'button';
    return <Comp type={asChild ? undefined : type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
