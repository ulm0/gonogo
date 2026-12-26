import { settingById } from './settingsIndex.js';
import type { GroupId, SettingId } from './settingsIndex.js';
import { showRules } from './store.js';

/** The rows of Settings that a key elsewhere opens, by their id in the table (settingsIndex.ts): the linked-servers chip, Get started and the Jump panel, the line in Features. */
export const DOCKING_ROW: SettingId = 'docking';
export const BUDGET_ROW: SettingId = 'budget';
export const ROOM_VIEW_ROW: SettingId = 'room-view';

/** The row a key asked for, with its group. Taken once by Settings when `showRules` asks for it. */
let target: SettingId | null = null;

/** Opens Settings on one row: its group (from the table) is shown, and Settings opens the row when it takes the target. */
export function openRules(row: SettingId): void {
  target = row;
  showRules(settingById(row).group);
}

export function takeRulesTarget(): { group: GroupId; row: SettingId } | null {
  const found = target;
  target = null;
  return found === null ? null : { group: settingById(found).group, row: found };
}
