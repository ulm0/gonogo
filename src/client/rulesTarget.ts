/** The name of the Linked servers row of Settings and its group: the row names the key that opens it. */
export const DOCKING_ROW = { group: 'auto', row: 'Linked servers' } as const;
/** The same for the login, which the ⋯ menu opens, and for the budget, which Get started and the Jump panel open. */
export const LOGIN_ROW = { group: 'security', row: 'Login, sessions, API keys, second factor' } as const;
export const BUDGET_ROW = { group: 'budget', row: 'Budget: tokens and dollars' } as const;

/** Simple or Full: the Features row leads there. */
export const ROOM_VIEW_ROW = { group: 'room', row: 'Room view' } as const;

/** A key elsewhere in the room that leads to one row of Flight Rules: the group to open and the row to open in it. Taken once by Settings when `showRules` asks for it. */
let target: { group: string; row: string } | null = null;

export function openRules(group: string, row: string): void {
  target = { group, row };
}

export function takeRulesTarget(): { group: string; row: string } | null {
  const found = target;
  target = null;
  return found;
}
