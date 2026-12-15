'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Save, Shield } from 'lucide-react';
import type { RoleSummary, ServerMemberItem } from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';

interface MemberRolesModalProps {
  open: boolean;
  serverId: string;
  member: ServerMemberItem | null;
  roles: RoleSummary[];
  accessToken: string;
  onClose: () => void;
  onSaved: (userId: string, updatedRoles: RoleSummary[]) => void;
}

export function MemberRolesModal({
  open,
  serverId,
  member,
  roles,
  accessToken,
  onClose,
  onSaved,
}: MemberRolesModalProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && member) {
      setSelectedIds(member.roles.filter((r) => !r.isDefault).map((r) => r.id));
      setError(null);
    }
  }, [open, member]);

  if (!member) return null;

  const assignableRoles = roles.filter((r) => !r.isDefault);

  function toggleRole(roleId: string) {
    setSelectedIds((prev) =>
      prev.includes(roleId) ? prev.filter((id) => id !== roleId) : [...prev, roleId],
    );
  }

  async function handleSave() {
    if (!member) return;
    setSaving(true);
    setError(null);
    try {
      const updatedRoles = await apiRequest<RoleSummary[]>(
        `/api/v1/servers/${serverId}/members/${member.userId}/roles`,
        {
          method: 'PUT',
          accessToken,
          body: { roleIds: selectedIds },
        },
      );
      onSaved(member.userId, updatedRoles);
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to update member roles.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Roles for ${member.nickname || member.user.displayName}`}
      description={`@${member.user.username}`}
      maxWidthClass="max-w-md"
    >
      <div className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {assignableRoles.length === 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-[#111216] p-4 text-center text-xs text-zinc-400">
            No custom roles yet. Create roles in Server Settings -&gt; Roles.
          </div>
        ) : (
          <div className="space-y-2">
            {assignableRoles.map((role) => (
              <label
                key={role.id}
                className="flex cursor-pointer items-center justify-between rounded-lg border border-zinc-800 bg-[#111216] px-3 py-2.5 text-xs hover:border-zinc-700"
              >
                <div className="flex items-center gap-2.5">
                  <Shield className="size-3.5" style={{ color: role.color }} />
                  <span className="font-medium text-zinc-100">{role.name}</span>
                </div>
                <input
                  type="checkbox"
                  checked={selectedIds.includes(role.id)}
                  onChange={() => toggleRole(role.id)}
                  className="size-4 accent-indigo-600"
                />
              </label>
            ))}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void handleSave()} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save Roles
          </Button>
        </div>
      </div>
    </Modal>
  );
}
