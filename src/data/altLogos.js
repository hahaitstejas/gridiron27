// Alternate logos (UPDATE 6.1): some teams wear a different mark on the helmet, or paint a different one at midfield, than
// the logo on the scorebug and in the menus. Each is optional and image-only: `team.helmetLogo` / `team.fieldLogo` =
// { image } (a web link or a file name in public/local/logos/, from the teams sheet) or { dataUrl } (uploaded in the team
// editor); the loaded picture rides on it as `_img` (never saved). Missing = the team logo. Pure logic (no DOM).

/** Team field -> [CSV column, other accepted column names]. */
export const ALT_LOGOS = {
  helmetLogo: ['helmet_logo', 'helmet_logo_image', 'helmet'],
  fieldLogo: ['field_logo', 'midfield_logo', 'field_logo_image', 'midfield'],
};
export const ALT_LOGO_NAMES = { helmetLogo: 'Helmet logo', fieldLogo: 'Midfield logo' };

/** The logo to draw for `which` ('helmetLogo' | 'fieldLogo'): the alternate when its picture is loaded, else the team logo. */
export function logoFor(t, which) {
  const a = t?.[which];
  if (!a?._img) return t.logo;
  return { ...t.logo, image: a.image, dataUrl: a.dataUrl, _img: a._img, alt: which };
}

/** Copy of an alternate logo without its loaded picture (saves, share packs). */
export function altLogoJSON(a) {
  if (!a || (!a.image && !a.dataUrl)) return undefined;
  return a.dataUrl ? { dataUrl: a.dataUrl } : { image: a.image };
}

/** The cell value from a CSV row for `which`: undefined = the column isn't there, '' = clear it. */
export function altLogoCell(r, which) {
  for (const k of ALT_LOGOS[which]) if (r[k] !== undefined) return String(r[k]).trim();
  return undefined;
}
