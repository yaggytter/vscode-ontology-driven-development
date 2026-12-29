import type { Checks } from "../guards.ts";

/**
 * Checks for the validations of delivery-ops.oont.yaml that have no `expr`, keyed by
 * their `description`. There are none now. One would look like this:
 *
 *   "The vehicle's driver must be on shift.": (c) => c.linkedObjects("vehicle", "driver")[0]?.onShift === true,
 */
export const checks: Checks = {};
