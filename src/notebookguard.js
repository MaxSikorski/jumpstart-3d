import { isSafeMediaSrc } from './safeurl.js';

// Pictures and attached files must be embedded in the notebook.
export function cleanNotebookEntries(entries) {
  return (Array.isArray(entries) ? entries : []).filter((e) => e && typeof e === 'object' && (e.kind !== 'image' || isSafeMediaSrc(e.src, 'image')) && (e.kind !== 'file' || (typeof e.src === 'string' && e.src.startsWith('data:'))));
}
