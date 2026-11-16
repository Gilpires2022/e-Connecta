import { moduleColors } from './tokens.js';

export interface ModuleBadgeProps {
  module: keyof typeof moduleColors;
  label: string;
}

export function ModuleBadge({ module, label }: ModuleBadgeProps) {
  return (
    <span
      style={{
        background: moduleColors[module],
        color: '#fff',
        borderRadius: 999,
        padding: '2px 10px',
        fontSize: 12,
        fontWeight: 600,
      }}
    >
      {label}
    </span>
  );
}
