/** Normalised page identifier: the path without `index.html` and without a trailing slash (except `/`). */
export function pageId(pathname: string): string {
  let p = pathname.replace(/\/index\.html?$/i, '/');
  try {
    p = decodeURI(p);
  } catch {
    // keep as is
  }
  p = p.replace(/[\s?#]/g, '');
  if (p.length > 1) p = p.replace(/\/+$/, '');
  return (p.startsWith('/') ? p : `/${p}`).slice(0, 512);
}
