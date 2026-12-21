import { KIND_COLOR, initialsOf, type EntityKind } from '@/features/model';

interface AgentAvatarProps {
    readonly name: string;
    readonly kind: EntityKind;
    readonly size?: 'sm' | 'md';
}

/** The entity's monogram in its kind colour: the same mark as its node on the canvas. */
export function AgentAvatar({ name, kind, size = 'md' }: AgentAvatarProps) {
    const color = KIND_COLOR[kind];
    return (
        <span
            className={`grid shrink-0 place-items-center rounded-full font-semibold ${size === 'sm' ? 'size-6 text-[9.5px]' : 'size-8 text-[11px]'}`}
            style={{ color, background: `color-mix(in oklch, ${color} 14%, var(--color-surface))`, boxShadow: `inset 0 0 0 1.5px color-mix(in oklch, ${color} 55%, transparent)` }}
            aria-hidden="true"
        >
            {initialsOf(name)}
        </span>
    );
}
