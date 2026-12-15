import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_IMAGE_UPLOAD_BYTES,
} from '@aether/shared';
import { getSupabaseAdmin } from './supabase.js';
import { AppError } from '../middleware/error-handler.js';

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    if (
      !ALLOWED_IMAGE_MIME_TYPES.includes(
        file.mimetype as (typeof ALLOWED_IMAGE_MIME_TYPES)[number],
      )
    ) {
      cb(
        new AppError(
          'Only PNG, JPEG, WEBP, and GIF images are allowed',
          400,
          'UNSUPPORTED_IMAGE_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

export const attachmentUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_ATTACHMENT_BYTES,
    files: 1,
  },
  fileFilter(_req, file, cb) {
    if (
      !ALLOWED_ATTACHMENT_MIME_TYPES.includes(
        file.mimetype as (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number],
      )
    ) {
      cb(
        new AppError(
          `File type "${file.mimetype}" is not permitted`,
          400,
          'UNSUPPORTED_ATTACHMENT_TYPE',
        ),
      );
      return;
    }
    cb(null, true);
  },
});

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function detectImageMimeFromMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;

  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  const header6 = buf.subarray(0, 6).toString('ascii');
  if (header6 === 'GIF87a' || header6 === 'GIF89a') {
    return 'image/gif';
  }
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export async function uploadPublicImage(options: {
  bucket: 'avatars' | 'server-icons';
  folder: string;
  buffer: Buffer;
  declaredMimeType: string;
}): Promise<{ publicUrl: string; storagePath: string }> {
  const detectedMime = detectImageMimeFromMagicBytes(options.buffer);
  if (!detectedMime || !MIME_TO_EXT[detectedMime]) {
    throw new AppError(
      'Uploaded file is not a valid PNG, JPEG, WEBP, or GIF image',
      400,
      'INVALID_IMAGE_FILE',
    );
  }

  const ext = MIME_TO_EXT[detectedMime];
  const fileName = `${crypto.randomUUID()}.${ext}`;
  const storagePath = `${options.folder}/${fileName}`;

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.storage.from(options.bucket).upload(storagePath, options.buffer, {
    contentType: detectedMime,
    upsert: false,
  });

  if (error) {
    throw new AppError(`Storage upload failed: ${error.message}`, 500, 'STORAGE_UPLOAD_FAILED');
  }

  const { data } = supabase.storage.from(options.bucket).getPublicUrl(storagePath);

  return {
    publicUrl: data.publicUrl,
    storagePath,
  };
}

export async function uploadAttachmentFile(options: {
  userId: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<{
  fileName: string;
  fileUrl: string;
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
}> {
  // If declared as an image, still verify magic bytes
  if (options.mimeType.startsWith('image/')) {
    const detected = detectImageMimeFromMagicBytes(options.buffer);
    if (!detected) {
      throw new AppError('Uploaded image failed content verification', 400, 'INVALID_IMAGE_FILE');
    }
  }

  const sanitizedBase = path
    .basename(options.originalName)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 120);
  const safeName = sanitizedBase || 'attachment';
  const storagePath = `${options.userId}/${crypto.randomUUID()}-${safeName}`;

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.storage
    .from('attachments')
    .upload(storagePath, options.buffer, {
      contentType: options.mimeType,
      upsert: false,
    });

  if (error) {
    throw new AppError(`Attachment upload failed: ${error.message}`, 500, 'STORAGE_UPLOAD_FAILED');
  }

  const { data: signed, error: signErr } = await supabase.storage
    .from('attachments')
    .createSignedUrl(storagePath, 60 * 60 * 24 * 7); // 7-day signed URL

  if (signErr || !signed?.signedUrl) {
    throw new AppError('Failed to generate attachment URL', 500, 'SIGNED_URL_FAILED');
  }

  return {
    fileName: safeName,
    fileUrl: signed.signedUrl,
    storagePath,
    mimeType: options.mimeType,
    sizeBytes: options.buffer.length,
  };
}

export async function createSignedAttachmentUrl(storagePath: string): Promise<string> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage
    .from('attachments')
    .createSignedUrl(storagePath, 60 * 60);

  if (error || !data?.signedUrl) {
    throw new AppError('Unable to access attachment', 404, 'ATTACHMENT_NOT_FOUND');
  }
  return data.signedUrl;
}
