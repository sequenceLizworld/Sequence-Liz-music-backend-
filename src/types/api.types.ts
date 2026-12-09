import type { Request } from 'express';
import type { AuthenticatedUserDTO, UserProfileRecord } from './domain.types';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export interface AuthenticatedContext {
  userId: string;
  email: string;
  accessToken: string;
  profile: UserProfileRecord;
  userDto: AuthenticatedUserDTO;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthenticatedContext;
  requestId?: string;
}
