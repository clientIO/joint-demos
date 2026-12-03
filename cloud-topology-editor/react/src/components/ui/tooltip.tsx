import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn } from '@/lib/utils';

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
    className,
    sideOffset = 6,
    ...props
}: TooltipPrimitive.TooltipContentProps) {
    return (
        <TooltipPrimitive.Portal>
            <TooltipPrimitive.Content
                sideOffset={sideOffset}
                className={cn(
                    'z-50 rounded-[var(--ct-radius-sm)] border border-[var(--ct-border)] bg-[var(--ct-ink)] px-2 py-1 text-[11.5px] font-medium text-[var(--ct-surface)] shadow-[var(--ct-shadow-sm)]',
                    className
                )}
                {...props}
            />
        </TooltipPrimitive.Portal>
    );
}
