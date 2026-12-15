import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEMBER_PERMISSIONS,
  PERMISSIONS,
  hasPermission,
} from './constants/permissions.js';

describe('permissions bitmask helpers', () => {
  it('grants administrator all permissions', () => {
    expect(hasPermission(PERMISSIONS.ADMINISTRATOR, PERMISSIONS.BAN_MEMBERS)).toBe(true);
    expect(hasPermission(PERMISSIONS.ADMINISTRATOR, PERMISSIONS.MANAGE_SERVER)).toBe(true);
  });

  it('checks individual permissions accurately for default members', () => {
    expect(hasPermission(DEFAULT_MEMBER_PERMISSIONS, PERMISSIONS.SEND_MESSAGES)).toBe(true);
    expect(hasPermission(DEFAULT_MEMBER_PERMISSIONS, PERMISSIONS.MANAGE_SERVER)).toBe(false);
  });
});
