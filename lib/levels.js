export const LEVELS = [
  { key: 'debug', label: 'Debug', color: 'var(--lvl-debug)' },
  { key: 'info', label: 'Info', color: 'var(--lvl-info)' },
  { key: 'success', label: 'Success', color: 'var(--lvl-success)' },
  { key: 'warning', label: 'Warning', color: 'var(--lvl-warning)' },
  { key: 'error', label: 'Error', color: 'var(--lvl-error)' },
  { key: 'critical', label: 'Critical', color: 'var(--lvl-critical)' }
];

export const LEVEL_COLOR = LEVELS.reduce((acc, l) => {
  acc[l.key] = l.color;
  return acc;
}, {});

export function levelColor(type) {
  return LEVEL_COLOR[type] || 'var(--text-tertiary)';
}
