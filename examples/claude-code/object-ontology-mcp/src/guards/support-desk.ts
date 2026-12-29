import type { Checks } from "../guards.ts";

/**
 * Checks for the validations of support-desk.oont.yaml that have no `expr`, keyed by
 * their `description`. There are none now. One would look like this:
 *
 *   "The ticket must have an order.": (c) => c.linked("ticket", "order").length > 0,
 */
export const checks: Checks = {};
