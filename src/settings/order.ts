// The order of the panel's buttons, one per tab: the services of the catalog, the
// user's own sites and "Other URL", mixed as the user likes.
import { CUSTOM, SERVICES, VARIANTS, type AnyServiceId, type Variant } from "../services.ts";
import type { Settings } from "./schema.ts";

type Ordered = Pick<Settings, "sites" | "order">;

/** Every button of a tab, hidden ones too. One without a place yet (a new site) goes
 * last, but before "Other URL" while that one closes the list. */
export function tabOrder({ sites, order }: Ordered, tab: Variant): AnyServiceId[] {
  const all: AnyServiceId[] = [
    ...SERVICES.filter((service) => service.variant === tab).map((service) => service.id),
    ...sites.filter((site) => site.tab === tab).map((site) => site.id),
    ...(tab === "web" ? [CUSTOM] as const : []),
  ];
  const placed = order.filter((id) => all.includes(id));
  const fresh = all.filter((id) => !placed.includes(id));
  return placed.at(-1) === CUSTOM ? [...placed.slice(0, -1), ...fresh, CUSTOM] : [...placed, ...fresh];
}

/** The saved order once ``id`` is ``step`` places further down its tab, or null at the ends. */
export function moved(settings: Ordered, tab: Variant, id: AnyServiceId, step: number): AnyServiceId[] | null {
  const list = tabOrder(settings, tab);
  const from = list.indexOf(id), to = from + step;
  if (from < 0 || to < 0 || to >= list.length) return null;
  list.splice(to, 0, ...list.splice(from, 1));
  return VARIANTS.flatMap((other) => (other === tab ? list : tabOrder(settings, other)));
}
