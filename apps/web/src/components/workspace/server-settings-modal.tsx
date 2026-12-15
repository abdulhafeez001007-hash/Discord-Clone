'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Plus,
  Save,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  PERMISSION_CATALOG,
  PERMISSIONS,
  hasPermission,
  updateServerSchema,
  type RoleSummary,
  type ServerBanItem,
  type ServerDetail,
} from '@aether/shared';
import { apiRequest, apiUpload, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';

interface ServerSettingsModalProps {
  open: boolean;
  server: ServerDetail;
  accessToken: string;
  onClose: () => void;
  onUpdated: (server: ServerDetail) => void;
  onDeleted: (serverId: string) => void;
}

export function ServerSettingsModal({
  open,
  server,
  accessToken,
  onClose,
  onUpdated,
  onDeleted,
}: ServerSettingsModalProps) {
  const perms = BigInt(server.myPermissions);
  const canManageServer = hasPermission(perms, PERMISSIONS.MANAGE_SERVER);
  const canManageRoles = hasPermission(perms, PERMISSIONS.MANAGE_ROLES);
  const canManageBans = hasPermission(perms, PERMISSIONS.BAN_MEMBERS);

  const defaultTab: 'overview' | 'roles' | 'bans' = canManageServer
    ? 'overview'
    : canManageRoles
      ? 'roles'
      : 'bans';

  const [tab, setTab] = useState<'overview' | 'roles' | 'bans'>(defaultTab);
  const [name, setName] = useState(server.name);
  const [description, setDescription] = useState(server.description ?? '');
  const [isPublic, setIsPublic] = useState(server.isPublic);
  const [saving, setSaving] = useState(false);
  const [uploadingIcon, setUploadingIcon] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);

  // Roles state
  const [rolesList, setRolesList] = useState<RoleSummary[]>(server.roles);
  const [selectedRoleId, setSelectedRoleId] = useState<string>(server.roles[0]?.id ?? '');
  const [newRoleName, setNewRoleName] = useState('');
  const [roleName, setRoleName] = useState('');
  const [roleColor, setRoleColor] = useState('#94a3b8');
  const [roleHoisted, setRoleHoisted] = useState(false);
  const [roleMentionable, setRoleMentionable] = useState(false);
  const [rolePermMask, setRolePermMask] = useState<bigint>(BigInt(0));
  const [roleBusy, setRoleBusy] = useState(false);

  // Bans state
  const [bans, setBans] = useState<ServerBanItem[]>([]);
  const [bansLoading, setBansLoading] = useState(false);

  const selectedRole = rolesList.find((r) => r.id === selectedRoleId) ?? null;

  useEffect(() => {
    if (open) {
      setName(server.name);
      setDescription(server.description ?? '');
      setIsPublic(server.isPublic);
      setRolesList(server.roles);
      setSelectedRoleId(server.roles[0]?.id ?? '');
      setDeleteConfirm('');
      setError(null);
      setMessage(null);
      setTab(defaultTab);
    }
  }, [open, server, defaultTab]);

  useEffect(() => {
    if (!selectedRole) return;
    setRoleName(selectedRole.name);
    setRoleColor(selectedRole.color);
    setRoleHoisted(selectedRole.isHoisted);
    setRoleMentionable(selectedRole.isMentionable);
    setRolePermMask(BigInt(selectedRole.permissions));
  }, [selectedRole]);

  const loadBans = useCallback(async () => {
    if (!open || !canManageBans || tab !== 'bans') return;
    setBansLoading(true);
    setError(null);
    try {
      const list = await apiRequest<ServerBanItem[]>(`/api/v1/servers/${server.id}/bans`, {
        accessToken,
      });
      setBans(list);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to load bans.');
    } finally {
      setBansLoading(false);
    }
  }, [open, canManageBans, tab, server.id, accessToken]);

  useEffect(() => {
    void loadBans();
  }, [loadBans]);

  async function refreshServerDetail() {
    const fresh = await apiRequest<ServerDetail>(`/api/v1/servers/${server.id}`, { accessToken });
    setRolesList(fresh.roles);
    onUpdated(fresh);
  }

  async function handleIconUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingIcon(true);
    setError(null);
    setMessage(null);
    try {
      const fd = new FormData();
      fd.append('icon', file);
      const updated = await apiUpload<ServerDetail>(
        `/api/v1/servers/${server.id}/icon`,
        fd,
        accessToken,
      );
      onUpdated(updated);
      setMessage('Server icon updated.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Icon upload failed.');
    } finally {
      setUploadingIcon(false);
    }
  }

  async function handleSaveOverview(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const parsed = updateServerSchema.safeParse({
      name,
      description: description.trim() || null,
      isPublic,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid server settings.');
      return;
    }

    setSaving(true);
    try {
      const updated = await apiRequest<ServerDetail>(`/api/v1/servers/${server.id}`, {
        method: 'PATCH',
        accessToken,
        body: parsed.data,
      });
      onUpdated(updated);
      setMessage('Server settings saved.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Failed to update server.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateRole(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setRoleBusy(true);
    setError(null);
    setMessage(null);
    try {
      const created = await apiRequest<RoleSummary>(`/api/v1/servers/${server.id}/roles`, {
        method: 'POST',
        accessToken,
        body: { name: newRoleName.trim(), color: '#8b5cf6' },
      });
      setNewRoleName('');
      await refreshServerDetail();
      setSelectedRoleId(created.id);
      setMessage(`Role "${created.name}" created.`);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to create role.');
    } finally {
      setRoleBusy(false);
    }
  }

  async function handleSaveRole() {
    if (!selectedRole) return;
    setRoleBusy(true);
    setError(null);
    setMessage(null);
    try {
      await apiRequest<RoleSummary>(
        `/api/v1/servers/${server.id}/roles/${selectedRole.id}`,
        {
          method: 'PATCH',
          accessToken,
          body: {
            ...(selectedRole.isDefault ? {} : { name: roleName.trim() }),
            color: roleColor,
            isHoisted: roleHoisted,
            isMentionable: roleMentionable,
            permissions: rolePermMask.toString(),
          },
        },
      );
      await refreshServerDetail();
      setMessage('Role permissions saved.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to save role.');
    } finally {
      setRoleBusy(false);
    }
  }

  async function handleDeleteRole() {
    if (!selectedRole || selectedRole.isDefault) return;
    setRoleBusy(true);
    setError(null);
    setMessage(null);
    try {
      await apiRequest(`/api/v1/servers/${server.id}/roles/${selectedRole.id}`, {
        method: 'DELETE',
        accessToken,
      });
      await refreshServerDetail();
      setSelectedRoleId(rolesList.find((r) => r.id !== selectedRole.id)?.id ?? '');
      setMessage('Role deleted.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to delete role.');
    } finally {
      setRoleBusy(false);
    }
  }

  function toggleRolePerm(flag: bigint) {
    setRolePermMask((prev) => ((prev & flag) === flag ? prev & ~flag : prev | flag));
  }

  async function handleDeleteServer() {
    if (deleteConfirm !== server.name) {
      setError(`Type "${server.name}" to confirm deletion.`);
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/servers/${server.id}`, {
        method: 'DELETE',
        accessToken,
      });
      onDeleted(server.id);
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to delete server.');
    } finally {
      setDeleting(false);
    }
  }

  async function handleUnban(userId: string) {
    setError(null);
    try {
      await apiRequest(`/api/v1/servers/${server.id}/bans/${userId}`, {
        method: 'DELETE',
        accessToken,
      });
      setBans((prev) => prev.filter((b) => b.userId !== userId));
      setMessage('Member unbanned.');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to unban user.');
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${server.name} — Settings`}
      description="Manage community appearance, roles, permissions, and moderation."
      maxWidthClass="max-w-3xl"
    >
      <div className="mb-5 flex flex-wrap gap-2 border-b border-zinc-800 pb-3">
        {canManageServer && (
          <Button
            size="sm"
            variant={tab === 'overview' ? 'default' : 'ghost'}
            onClick={() => setTab('overview')}
          >
            Overview
          </Button>
        )}
        {canManageRoles && (
          <Button
            size="sm"
            variant={tab === 'roles' ? 'default' : 'ghost'}
            onClick={() => setTab('roles')}
          >
            <Shield className="size-3.5" />
            Roles
          </Button>
        )}
        {canManageBans && (
          <Button
            size="sm"
            variant={tab === 'bans' ? 'default' : 'ghost'}
            onClick={() => setTab('bans')}
          >
            <Ban className="size-3.5" />
            Bans
          </Button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
          <CheckCircle2 className="size-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {tab === 'overview' && canManageServer && (
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-indigo-600 text-lg font-bold text-white">
              {server.iconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={server.iconUrl} alt={server.name} className="size-full object-cover" />
              ) : (
                server.name.slice(0, 2).toUpperCase()
              )}
            </div>
            <div>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-700">
                {uploadingIcon ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <ImagePlus className="size-3.5" />
                )}
                {uploadingIcon ? 'Uploading...' : 'Upload Server Icon'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleIconUpload(e)}
                  className="hidden"
                  disabled={uploadingIcon}
                />
              </label>
              <p className="mt-1 text-xs text-zinc-400">PNG, JPEG, WEBP, or GIF up to 5 MB.</p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveOverview(e)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-server-name">Server Name</Label>
              <Input
                id="edit-server-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={saving}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-server-desc">Description</Label>
              <textarea
                id="edit-server-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={saving}
                maxLength={300}
                className="w-full rounded-md border border-zinc-700/80 bg-[#111216] px-3 py-2 text-sm text-zinc-100 focus-visible:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/30"
              />
            </div>

            <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-[#111216] px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-medium text-zinc-200">Discoverable Public Server</p>
                <p className="text-zinc-400">List in the public community directory.</p>
              </div>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                disabled={saving}
                className="size-4 accent-indigo-600"
              />
            </label>

            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                Save Changes
              </Button>
            </div>
          </form>

          {server.isOwner && (
            <div className="space-y-3 rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-rose-400">
                  Danger Zone
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Permanently deletes <strong className="text-zinc-200">{server.name}</strong> and
                  all its channels, roles, and messages. Type{' '}
                  <code className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">
                    {server.name}
                  </code>{' '}
                  below to confirm.
                </p>
              </div>
              <div className="flex gap-2">
                <Input
                  placeholder={server.name}
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  disabled={deleting}
                />
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deleting || deleteConfirm !== server.name}
                  onClick={() => void handleDeleteServer()}
                >
                  {deleting ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  Delete
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'roles' && canManageRoles && (
        <div className="grid gap-4 md:grid-cols-[210px_1fr]">
          {/* Left Roles List */}
          <div className="space-y-3 border-b border-zinc-800 pb-4 md:border-b-0 md:border-r md:pb-0 md:pr-4">
            <form onSubmit={(e) => void handleCreateRole(e)} className="flex gap-1.5">
              <Input
                placeholder="New role..."
                value={newRoleName}
                onChange={(e) => setNewRoleName(e.target.value)}
                disabled={roleBusy}
                className="h-8 text-xs"
              />
              <Button type="submit" size="icon" className="size-8 shrink-0" disabled={roleBusy}>
                <Plus className="size-3.5" />
              </Button>
            </form>

            <div className="space-y-1">
              {rolesList.map((role) => (
                <button
                  key={role.id}
                  type="button"
                  onClick={() => setSelectedRoleId(role.id)}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                    role.id === selectedRoleId
                      ? 'bg-indigo-500/20 font-semibold text-zinc-50'
                      : 'text-zinc-300 hover:bg-zinc-800/70'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: role.color }}
                    />
                    <span className="truncate">{role.name}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Right Role Editor */}
          {selectedRole ? (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
                <div className="space-y-1">
                  <Label htmlFor="role-name">Role Name</Label>
                  <Input
                    id="role-name"
                    value={roleName}
                    onChange={(e) => setRoleName(e.target.value)}
                    disabled={roleBusy || selectedRole.isDefault}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="role-color">Color</Label>
                  <Input
                    id="role-color"
                    type="color"
                    value={roleColor}
                    onChange={(e) => setRoleColor(e.target.value)}
                    disabled={roleBusy}
                    className="h-10 cursor-pointer p-1"
                  />
                </div>
              </div>

              {!selectedRole.isDefault && (
                <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={roleHoisted}
                      onChange={(e) => setRoleHoisted(e.target.checked)}
                      className="size-3.5 accent-indigo-600"
                    />
                    Display separately in member list
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={roleMentionable}
                      onChange={(e) => setRoleMentionable(e.target.checked)}
                      className="size-3.5 accent-indigo-600"
                    />
                    Allow anyone to mention
                  </label>
                </div>
              )}

              <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-zinc-800 bg-[#111216] p-3">
                {PERMISSION_CATALOG.map((perm) => {
                  const flag = PERMISSIONS[perm.key];
                  const enabled = (rolePermMask & flag) === flag;
                  return (
                    <label
                      key={perm.key}
                      className="flex cursor-pointer items-center justify-between gap-3 border-b border-zinc-800/60 pb-2 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <p className="text-xs font-medium text-zinc-100">{perm.label}</p>
                        <p className="text-[11px] text-zinc-500">{perm.description}</p>
                      </div>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={() => toggleRolePerm(flag)}
                        disabled={roleBusy}
                        className="size-4 shrink-0 accent-indigo-600"
                      />
                    </label>
                  );
                })}
              </div>

              <div className="flex items-center justify-between">
                {!selectedRole.isDefault ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => void handleDeleteRole()}
                    disabled={roleBusy}
                  >
                    <Trash2 className="size-3.5" />
                    Delete Role
                  </Button>
                ) : (
                  <span className="text-xs text-zinc-500">Default @everyone role</span>
                )}

                <Button
                  type="button"
                  onClick={() => void handleSaveRole()}
                  disabled={roleBusy}
                >
                  {roleBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Save className="size-4" />
                  )}
                  Save Role
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      {tab === 'bans' && canManageBans && (
        <div className="space-y-3">
          {bansLoading ? (
            <div className="h-16 animate-pulse rounded-lg bg-zinc-800/60" />
          ) : bans.length === 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-[#111216] p-6 text-center text-xs text-zinc-400">
              No banned users in this server.
            </div>
          ) : (
            bans.map((ban) => (
              <div
                key={ban.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800 bg-[#111216] p-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-zinc-100">
                    {ban.user.displayName}{' '}
                    <span className="text-xs text-zinc-400">@{ban.user.username}</span>
                  </p>
                  <p className="text-xs text-zinc-400">
                    {ban.reason ? `Reason: ${ban.reason}` : 'No reason provided'}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleUnban(ban.userId)}
                >
                  Unban
                </Button>
              </div>
            ))
          )}
        </div>
      )}
    </Modal>
  );
}
