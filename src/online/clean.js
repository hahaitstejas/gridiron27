// Anything another player wrote: some screens build HTML from names, so no markup gets through. Changes `v` in place.
// Image data URLs keep their meaning with the three characters escaped (they end up inside src="...").
export function clean(v) {
  if (typeof v === 'string') return v.startsWith('data:image/') ? v.replace(/[<>"]/g, (c) => encodeURIComponent(c)) : v.replace(/[<>]/g, '');
  if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) for (const k of Object.keys(v)) v[k] = clean(v[k]);
  return v;
}
