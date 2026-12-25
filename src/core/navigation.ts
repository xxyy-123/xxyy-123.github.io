export type RevealState = 'hidden' | 'entering' | 'visible';
export type RevealEvent = 'enter' | 'leave' | 'settled' | 'fallback' | 'reduce-motion';
export function normalizePath(path: string): string {
  const clean = (path.split(/[?#]/, 1)[0] ?? '').replace(/\/+/g, '/').replace(/\/$/, '');
  return !clean ? '/' : clean.startsWith('/') ? clean : `/${clean}`;
}
export function isActiveNav(currentPath: string, navHref: string): boolean {
  const current = normalizePath(currentPath), target = normalizePath(navHref);
  return target === '/' ? current === '/' : current === target || current.startsWith(`${target}/`);
}
export function buildCleanReturnUrl(pathname: string): string {
  const [rawPath = '', rawHash = ''] = pathname.split('#', 2);
  const norm = normalizePath(rawPath), base = norm === '/' ? '/' : `${norm}/`;
  const fragment = rawHash.replace(/#/g, '').trim();
  return fragment ? `${base}#${fragment}` : base;
}
export const nextRevealState = (current: RevealState, event: RevealEvent): RevealState =>
  current === 'visible' || event === 'settled' || event === 'fallback' || event === 'reduce-motion'
    ? 'visible'
    : event === 'enter' ? 'entering' : current;
