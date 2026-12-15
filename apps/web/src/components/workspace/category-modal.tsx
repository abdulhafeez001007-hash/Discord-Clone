'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Save, Trash2 } from 'lucide-react';
import { createCategorySchema, type ChannelCategoryPreview } from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Modal } from '@/components/ui/modal';

interface CategoryModalProps {
  open: boolean;
  serverId: string;
  category: ChannelCategoryPreview | null;
  accessToken: string;
  onClose: () => void;
  onSaved: () => void;
}

export function CategoryModal({
  open,
  serverId,
  category,
  accessToken,
  onClose,
  onSaved,
}: CategoryModalProps) {
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(category?.name ?? '');
      setError(null);
    }
  }, [open, category]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const parsed = createCategorySchema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid category name.');
      return;
    }

    setSaving(true);
    try {
      if (category) {
        await apiRequest(`/api/v1/servers/${serverId}/categories/${category.id}`, {
          method: 'PATCH',
          accessToken,
          body: { name: parsed.data.name },
        });
      } else {
        await apiRequest(`/api/v1/servers/${serverId}/categories`, {
          method: 'POST',
          accessToken,
          body: { name: parsed.data.name },
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!category) return;
    setDeleting(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/servers/${serverId}/categories/${category.id}`, {
        method: 'DELETE',
        accessToken,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Unable to delete category.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={category ? 'Edit Category' : 'Create Category'}
      description="Organize your channels into clear sections."
      maxWidthClass="max-w-md"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="category-name">Category Name</Label>
          <Input
            id="category-name"
            placeholder="e.g. Projects"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={saving || deleting}
            required
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          {category ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => void handleDelete()}
              disabled={saving || deleting}
            >
              {deleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              Delete
            </Button>
          ) : (
            <span />
          )}

          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={saving || deleting}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || deleting}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              {category ? 'Save' : 'Create'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
