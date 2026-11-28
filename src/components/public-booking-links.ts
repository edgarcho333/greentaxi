export type SavedPublicBookingLink = { id: number; token: string };
export const PUBLIC_BOOKING_LINKS_KEY = 'greentaxi_public_bookings_v1';
const maximumLinks = 20;
const validToken = (value: unknown): value is string => typeof value === 'string' && /^gtbooking_[A-Za-z0-9_-]{43}$/.test(value);
function validLink(value: unknown): value is SavedPublicBookingLink {
  return !!value && typeof value === 'object' && Number.isSafeInteger((value as SavedPublicBookingLink).id)
    && (value as SavedPublicBookingLink).id > 0 && validToken((value as SavedPublicBookingLink).token);
}
export function parsePublicBookingLink(value: string, expectedId?: number, origin = window.location.origin): SavedPublicBookingLink | null {
  try {
    const base = new URL(origin), url = new URL(value, base.origin);
    if (!/^https?:$/.test(base.protocol) || base.username || base.password || url.origin !== base.origin || url.username || url.password || url.search) return null;
    const match = url.pathname.match(/^\/booking\/([1-9]\d*)$/);
    const id = match ? Number(match[1]) : NaN, token = url.hash.slice(1);
    const link = { id, token };
    return validLink(link) && (expectedId === undefined || id === expectedId) ? link : null;
  } catch { return null; }
}
export function publicBookingUrl(link: SavedPublicBookingLink, origin = window.location.origin): string {
  if (!validLink(link)) return '';
  try {
    const base = new URL(origin);
    if (!/^https?:$/.test(base.protocol) || base.username || base.password) return '';
    return `${base.origin}/booking/${link.id}#${link.token}`;
  } catch { return ''; }
}
type LinkStorage = Pick<Storage, 'getItem' | 'setItem'>;
export function readPublicBookingLinks(storage?: Pick<Storage, 'getItem'>): SavedPublicBookingLink[] {
  try {
    const raw = (storage ?? window.localStorage).getItem(PUBLIC_BOOKING_LINKS_KEY);
    if (!raw || raw.length > 16_000) return [];
    const values: unknown = JSON.parse(raw); if (!Array.isArray(values)) return [];
    const result: SavedPublicBookingLink[] = [], seen = new Set<number>();
    for (const value of values) if (validLink(value) && !seen.has(value.id)) {
      result.push({ id: value.id, token: value.token }); seen.add(value.id);
      if (result.length === maximumLinks) break;
    }
    return result;
  } catch { return []; }
}
export function rememberPublicBookingLink(link: SavedPublicBookingLink, storage?: LinkStorage): boolean {
  if (!validLink(link)) return false;
  try {
    const target = storage ?? window.localStorage;
    target.setItem(PUBLIC_BOOKING_LINKS_KEY, JSON.stringify([link, ...readPublicBookingLinks(target).filter(item => item.id !== link.id)].slice(0, maximumLinks).map(item => ({ id: item.id, token: item.token }))));
    return true;
  } catch { return false; }
}
