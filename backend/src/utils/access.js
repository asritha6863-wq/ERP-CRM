/**
 * Per-user module and page access. `user.permissions` is either null (role defaults) or an array of page ids
 * chosen in User Management. Ids match the frontend menu (frontend/src/utils/accessMenu.js).
 *   ADMIN              → everything
 *   permissions = null → CRM pages and the Catalog only (Finance, Inventory and Masters need an explicit grant)
 *   permissions = [..] → only the listed pages
 */
const DEFAULT_IDS = new Set(['catalog']); // the only backend-guarded page open by default

export function can(user, ids) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  const list = Array.isArray(ids) ? ids : [ids];
  if (!Array.isArray(user.permissions)) return list.some((id) => DEFAULT_IDS.has(id));
  return list.some((id) => user.permissions.includes(id));
}
/** Any page whose id starts with one of the prefixes (e.g. 'fin-' = any Finance page) */
export function canModule(user, prefixes) {
  if (!user) return false;
  if (user.role === 'ADMIN') return true;
  if (!Array.isArray(user.permissions)) return false;
  return user.permissions.some((id) => prefixes.some((p) => id.startsWith(p)));
}

const deny = (res) => res.status(403).json({ error: 'You do not have access to this section' });

/** Middleware: the user needs at least one of these page ids. A function gets (req) and returns the ids. */
export const allow = (...ids) => async (req, res, next) => {
  try {
    const need = typeof ids[0] === 'function' ? await ids[0](req) : ids;
    return can(req.user, need) ? next() : deny(res);
  } catch (e) { return next(e); }
};
/** Middleware: any page of the module(s) */
export const allowModule = (...prefixes) => (req, res, next) => (canModule(req.user, prefixes) ? next() : deny(res));

export const FIN = (group, page) => `fin-${group}-${page}`;
// Inventory page id: the menu group decides the prefix (see frontend inventoryMenu.js)
const INV_TOOLS = new Set(['stock-verification', 'stock-verification-history', 'sku-enquiry', 'sku-price-check', 'sku-activity', 'sku-generation', 'sku-reverse', 'sku-alteration', 'tag-weight-settings']);
const INV_HALLMARK = new Set(['hallmark-issue', 'hallmark-receipt', 'hallmark-register']);
const INV_REPAIRS = new Set(['repair-inward', 'repair-tracking', 'repair-outward', 'repair-register']);
const INV_OWN_REPAIRS = new Set(['own-repair-dashboard', 'own-repair-inward', 'own-repair-tracking', 'own-repair-outward', 'own-repair-register']);
export const INV = (page) => `inv-${INV_TOOLS.has(page) ? 'tools' : INV_HALLMARK.has(page) ? 'hallmarking' : INV_REPAIRS.has(page) ? 'customer-repairs' : INV_OWN_REPAIRS.has(page) ? 'own-repairs' : 'transactions'}-${page}`;
