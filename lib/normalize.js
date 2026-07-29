/**
 * normalize.js
 * ---------------------------------------------------------------------------
 * Incoming `description` values are unpredictable: sometimes a clean sentence,
 * sometimes a raw JSON string, sometimes a hybrid like
 *   "[STAGE 6] PREVIEW: {"Subjective": {...}, "Objective": {...}}"
 * sometimes a log line still carrying emoji/box-drawing noise from a Python
 * logger. This module tries progressively looser strategies to turn whatever
 * arrives into something readable, and always keeps the original untouched.
 */

/**
 * Find the first balanced {...} or [...] substring inside a string,
 * accounting for nested brackets and quoted strings so we don't stop early
 * on a brace that appears inside a JSON string value.
 */
function extractBalanced(str, openCh, closeCh) {
  const start = str.indexOf(openCh);
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let stringChar = null;
  let escaped = false;

  for (let i = start; i < str.length; i++) {
    const ch = str[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === stringChar) {
        inString = false;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = true;
      stringChar = ch;
      continue;
    }

    if (ch === openCh) depth++;
    else if (ch === closeCh) {
      depth--;
      if (depth === 0) {
        return { text: str.slice(start, i + 1), start, end: i + 1 };
      }
    }
  }
  return null;
}

/** Collapse repeated whitespace, strip control chars, trim. */
function tidyPlainText(str) {
  return str
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '') // control chars, keep \n \t
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}

/**
 * Normalize a description value into a consistent shape:
 * {
 *   raw: original value untouched,
 *   kind: 'json' | 'mixed' | 'text' | 'empty',
 *   prefixText: any plain-text lead-in before an embedded JSON blob,
 *   json: parsed object/array if one was found, else null,
 *   pretty: nicely formatted string safe to render,
 *   summary: short one-line preview for collapsed table rows
 * }
 */
function normalizeDescription(desc) {
  if (desc === null || desc === undefined || desc === '') {
    return { raw: desc, kind: 'empty', prefixText: '', json: null, pretty: '', summary: '(empty)' };
  }

  // Already a real object (client posted JSON body with description as object)
  if (typeof desc === 'object') {
    const pretty = JSON.stringify(desc, null, 2);
    return {
      raw: desc,
      kind: 'json',
      prefixText: '',
      json: desc,
      pretty,
      summary: summarize(pretty)
    };
  }

  const str = String(desc).trim();

  // Strategy 1: the whole string is valid JSON
  try {
    const parsed = JSON.parse(str);
    if (parsed !== null && typeof parsed === 'object') {
      const pretty = JSON.stringify(parsed, null, 2);
      return { raw: desc, kind: 'json', prefixText: '', json: parsed, pretty, summary: summarize(pretty) };
    }
  } catch (_) {
    /* fall through */
  }

  // Strategy 2: text with an embedded JSON object/array somewhere inside it
  const objMatch = extractBalanced(str, '{', '}');
  const arrMatch = extractBalanced(str, '[', ']');
  const candidates = [objMatch, arrMatch].filter(Boolean).sort((a, b) => a.start - b.start);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate.text);
      if (parsed !== null && typeof parsed === 'object') {
        const prefixText = tidyPlainText(str.slice(0, candidate.start));
        const pretty = JSON.stringify(parsed, null, 2);
        return {
          raw: desc,
          kind: 'mixed',
          prefixText,
          json: parsed,
          pretty: (prefixText ? prefixText + '\n' : '') + pretty,
          summary: summarize(prefixText || pretty)
        };
      }
    } catch (_) {
      /* try next candidate */
    }
  }

  // Strategy 3: plain text tidy-up
  const tidy = tidyPlainText(str);
  return { raw: desc, kind: 'text', prefixText: '', json: null, pretty: tidy, summary: summarize(tidy) };
}

function summarize(str, maxLen = 140) {
  if (!str) return '';
  const oneLine = str.replace(/\s+/g, ' ').trim();
  return oneLine.length > maxLen ? oneLine.slice(0, maxLen - 1) + '…' : oneLine;
}

/** Normalizes whatever comes in for `type` into one of a known set of levels. */
const KNOWN_LEVELS = ['debug', 'info', 'success', 'warning', 'error', 'critical'];
const LEVEL_ALIASES = {
  warn: 'warning',
  err: 'error',
  fatal: 'critical',
  crit: 'critical',
  ok: 'success',
  notice: 'info',
  trace: 'debug'
};

function normalizeLevel(type) {
  if (!type) return 'info';
  const lower = String(type).trim().toLowerCase();
  if (KNOWN_LEVELS.includes(lower)) return lower;
  if (LEVEL_ALIASES[lower]) return LEVEL_ALIASES[lower];
  return 'info';
}

/** Normalizes the outcome status of an AI request into a known set. */
const KNOWN_STATUSES = ['success', 'error', 'timeout', 'pending', 'cancelled'];
const STATUS_ALIASES = {
  ok: 'success',
  done: 'success',
  completed: 'success',
  fail: 'error',
  failed: 'error',
  err: 'error',
  'timed_out': 'timeout',
  'timed-out': 'timeout',
  running: 'pending',
  in_progress: 'pending',
  processing: 'pending',
  canceled: 'cancelled',
  aborted: 'cancelled'
};

function normalizeStatus(status) {
  if (!status) return 'success';
  const lower = String(status).trim().toLowerCase();
  if (KNOWN_STATUSES.includes(lower)) return lower;
  return STATUS_ALIASES[lower] || 'success';
}

/** Guesses a coarse file category from a saved file path's extension. */
const EXT_TO_FILE_TYPE = {
  mp3: 'audio', wav: 'audio', webm: 'audio', m4a: 'audio', ogg: 'audio', flac: 'audio',
  pdf: 'pdf',
  png: 'image', jpg: 'image', jpeg: 'image', gif: 'image', webp: 'image',
  txt: 'text', json: 'text', csv: 'text', md: 'text'
};

function deriveFileType(filePath) {
  if (!filePath) return null;
  const clean = String(filePath).split('?')[0].split('#')[0];
  const ext = clean.includes('.') ? clean.split('.').pop().toLowerCase() : '';
  return EXT_TO_FILE_TYPE[ext] || 'other';
}

module.exports = {
  normalizeDescription,
  normalizeLevel,
  normalizeStatus,
  deriveFileType,
  KNOWN_LEVELS,
  KNOWN_STATUSES
};
