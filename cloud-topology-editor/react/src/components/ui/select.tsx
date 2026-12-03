import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;

export function SelectTrigger({
    className,
    children,
    ...props
}: SelectPrimitive.SelectTriggerProps) {
    return (
        <SelectPrimitive.Trigger
            className={cn(
                'inline-flex h-8 min-w-0 items-center justify-between gap-1.5 overflow-hidden rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-surface)] px-2.5 text-[13px] font-medium text-[var(--ct-ink)] transition-[border-color,background-color] duration-150 hover:border-[var(--ct-border-strong)] hover:bg-[var(--ct-surface-subtle)] cursor-pointer select-none',
                className
            )}
            {...props}
        >
            {children}
            <SelectPrimitive.Icon asChild>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--ct-ink-muted)]" />
            </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>
    );
}

export function SelectContent({
    className,
    children,
    position = 'popper',
    ...props
}: SelectPrimitive.SelectContentProps) {
    return (
        <SelectPrimitive.Portal>
            <SelectPrimitive.Content
                position={position}
                sideOffset={4}
                className={cn(
                    'z-50 min-w-[10rem] overflow-hidden rounded-[var(--ct-radius-md)] border border-[var(--ct-border)] bg-[var(--ct-surface)] p-1 text-[var(--ct-ink)] shadow-[var(--ct-shadow-md)]',
                    className
                )}
                {...props}
            >
                <SelectPrimitive.Viewport>{children}</SelectPrimitive.Viewport>
            </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
    );
}

export function SelectItem({
    className,
    children,
    ...props
}: SelectPrimitive.SelectItemProps) {
    return (
        <SelectPrimitive.Item
            className={cn(
                'relative flex w-full cursor-pointer select-none items-center rounded-[var(--ct-radius-sm)] py-1.5 pl-7 pr-2.5 text-[13px] text-[var(--ct-ink)] outline-none data-[highlighted]:bg-[var(--ct-surface-subtle)] data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
                className
            )}
            {...props}
        >
            <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center text-[var(--ct-accent)]">
                <SelectPrimitive.ItemIndicator>
                    <Check className="h-3.5 w-3.5" />
                </SelectPrimitive.ItemIndicator>
            </span>
            <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
        </SelectPrimitive.Item>
    );
}
