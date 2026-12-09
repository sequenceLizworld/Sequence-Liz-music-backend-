import type { NextFunction, Request, Response } from 'express';
import { authService, type AuthService } from '../services/auth.service';
import type { AuthenticatedRequest } from '../types/api.types';
import { AppError } from '../utils/appError';

export class AuthController {
  constructor(private readonly service: AuthService = authService) {}

  me = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw AppError.unauthorized();
      }

      const data = await this.service.getCurrentSessionProfile(req.auth.profile);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { email, password } = req.body as { email: string; password: string };
      const data = await this.service.loginWithPassword({
        email,
        password,
        ipAddress: req.ip ?? null,
      });

      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  };

  logout = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.auth) {
        throw AppError.unauthorized();
      }

      const data = await this.service.logout(req.auth.userId, req.ip ?? null);
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  };
}

export const authController = new AuthController();
