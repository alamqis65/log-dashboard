export const STATUSES = [
  { key: 'success', label: 'Success', color: 'var(--lvl-success)' },
  { key: 'pending', label: 'Pending', color: 'var(--lvl-info)' },
  { key: 'timeout', label: 'Timeout', color: 'var(--lvl-warning)' },
  { key: 'error', label: 'Error', color: 'var(--lvl-error)' },
  { key: 'cancelled', label: 'Cancelled', color: 'var(--lvl-debug)' }
];

export const STATUS_COLOR = STATUSES.reduce((acc, s) => {
  acc[s.key] = s.color;
  return acc;
}, {});

export function statusColor(status) {
  return STATUS_COLOR[status] || 'var(--text-tertiary)';
}

// Recharts renders `fill` as a plain SVG attribute rather than inline CSS, so
// CSS custom properties don't resolve there - charts need literal hex values
// that mirror the --lvl-* tokens in globals.css.
const STATUS_HEX = {
  success: '#34d399',
  pending: '#4da3ff',
  timeout: '#ffb300',
  error: '#ff5c5c',
  cancelled: '#6b7688'
};

export function statusColorHex(status) {
  return STATUS_HEX[status] || '#57617a';
}
