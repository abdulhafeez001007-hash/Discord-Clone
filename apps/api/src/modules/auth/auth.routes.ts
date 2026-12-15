import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  type ApiSuccessResponse,
  type AuthResponsePayload,
  type UserProfile,
} from '@aether/shared';
import { env } from '../../config/env.js';
import { requireAuth } from '../../middleware/auth.js';
import { AppError } from '../../middleware/error-handler.js';
import { imageUpload, uploadPublicImage } from '../../lib/storage.js';
import {
  loginUser,
  logoutUser,
  refreshUserSession,
  registerUser,
  resetUserPassword,
  sendPasswordResetEmail,
  updateUserProfile,
} from './auth.service.js';

export const authRouter = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  skip: () => env.NODE_ENV !== 'production',
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts. Please wait a few minutes and try again.',
    },
  },
});

authRouter.post('/register', authLimiter, async (req, res, next) => {
  try {
    const input = registerSchema.parse(req.body);
    const data = await registerUser(input);
    const payload: ApiSuccessResponse<AuthResponsePayload> = { success: true, data };
    res.status(201).json(payload);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authLimiter, async (req, res, next) => {
  try {
    const input = loginSchema.parse(req.body);
    const data = await loginUser(input);
    const payload: ApiSuccessResponse<AuthResponsePayload> = { success: true, data };
    res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/refresh', authLimiter, async (req, res, next) => {
  try {
    const input = refreshTokenSchema.parse(req.body);
    const data = await refreshUserSession(input.refreshToken);
    const payload: ApiSuccessResponse<AuthResponsePayload> = { success: true, data };
    res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/forgot-password', authLimiter, async (req, res, next) => {
  try {
    const input = forgotPasswordSchema.parse(req.body);
    const data = await sendPasswordResetEmail(input);
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/reset-password', authLimiter, requireAuth, async (req, res, next) => {
  try {
    const input = resetPasswordSchema.parse(req.body);
    await resetUserPassword(req.authUser!.id, input);
    res.status(200).json({
      success: true,
      data: { message: 'Password updated successfully.' },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', requireAuth, async (req, res, next) => {
  try {
    await logoutUser(req.authUser!.id);
    res.status(200).json({
      success: true,
      data: { message: 'Logged out successfully.' },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, (req, res) => {
  const payload: ApiSuccessResponse<{
    user: UserProfile;
    emailConfirmed: boolean;
  }> = {
    success: true,
    data: {
      user: req.authUser!.profile,
      emailConfirmed: req.authUser!.emailConfirmed,
    },
  };
  res.status(200).json(payload);
});

authRouter.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const input = updateProfileSchema.parse(req.body);
    const updated = await updateUserProfile(req.authUser!.id, input);
    const payload: ApiSuccessResponse<UserProfile> = {
      success: true,
      data: updated,
    };
    res.status(200).json(payload);
  } catch (err) {
    next(err);
  }
});

authRouter.post(
  '/avatar',
  requireAuth,
  imageUpload.single('avatar'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError('Please attach an image file in the "avatar" field', 400, 'NO_FILE');
      }

      const uploaded = await uploadPublicImage({
        bucket: 'avatars',
        folder: req.authUser!.id,
        buffer: req.file.buffer,
        declaredMimeType: req.file.mimetype,
      });

      const updated = await updateUserProfile(req.authUser!.id, {
        avatarUrl: uploaded.publicUrl,
      });

      const payload: ApiSuccessResponse<UserProfile> = {
        success: true,
        data: updated,
      };
      res.status(200).json(payload);
    } catch (err) {
      next(err);
    }
  },
);
