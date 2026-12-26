// Hand a line of text to another app: the phone's share sheet where there is one, else the clipboard.
import { notice } from './dialog.js';
import { TOUCH } from '../input/touch.js';

export const SITE = 'https://gridiron27.pages.dev/';

export async function shareText(text, btn = null) {
  if (TOUCH && navigator.share) { try { await navigator.share({ text }); } catch { /* closed the sheet */ } return; }
  try { await navigator.clipboard.writeText(text); if (btn) btn.textContent = 'Copied'; } catch { notice(text, { title: 'Copy this' }); }
}
