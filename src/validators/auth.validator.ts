import { z } from 'zod';

export const PERMITTED_ARTIST_ACCOUNT_TYPES = [
  'SOLO_ARTIST',
  'BAND_GROUP',
  'PRODUCER_BEATMAKER',
  'RECORD_LABEL',
  'CREATOR',
] as const;

export type PermittedArtistAccountType = (typeof PERMITTED_ARTIST_ACCOUNT_TYPES)[number];

const emailSchema = z
  .string({ required_error: 'Email address is required.' })
  .trim()
  .toLowerCase()
  .email('Please provide a valid email address.')
  .max(254, 'Email address is too long.');

const registrationPasswordSchema = z
  .string({ required_error: 'Password is required.' })
  .min(10, 'Password must be at least 10 characters long.')
  .max(128, 'Password must not exceed 128 characters.')
  .refine((val) => /[A-Z]/.test(val), {
    message: 'Password must contain at least one uppercase letter.',
  })
  .refine((val) => /[a-z]/.test(val), {
    message: 'Password must contain at least one lowercase letter.',
  })
  .refine((val) => /[0-9]/.test(val), {
    message: 'Password must contain at least one number.',
  });

const displayNameSchema = z
  .string({ required_error: 'Display name is required.' })
  .trim()
  .min(2, 'Display name must be at least 2 characters long.')
  .max(80, 'Display name must not exceed 80 characters.');

const acceptedTermsSchema = z.literal(true, {
  errorMap: () => ({
    message: 'You must explicitly accept the Terms and Conditions to create an account.',
  }),
});

export const listenerRegisterSchema = z.object({
  displayName: displayNameSchema,
  email: emailSchema,
  password: registrationPasswordSchema,
  accountType: z.literal('LISTENER').optional().default('LISTENER'),
  acceptedTerms: acceptedTermsSchema,
});

export const artistRegisterSchema = z.object({
  artistDisplayName: displayNameSchema.optional(),
  displayName: displayNameSchema.optional(),
  email: emailSchema,
  password: registrationPasswordSchema,
  accountType: z.enum(PERMITTED_ARTIST_ACCOUNT_TYPES, {
    errorMap: () => ({
      message: `Artist accountType must be one of: ${PERMITTED_ARTIST_ACCOUNT_TYPES.join(', ')}.`,
    }),
  }),
  bio: z.string().trim().max(2000).optional().default(''),
  genres: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
  location: z.string().trim().max(120).optional().default(''),
  acceptedTerms: acceptedTermsSchema,
}).superRefine((val, ctx) => {
  const resolvedName = val.artistDisplayName ?? val.displayName;
  if (!resolvedName || resolvedName.trim().length < 2) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['artistDisplayName'],
      message: 'Artist display name is required and must be at least 2 characters.',
    });
  }
});

/**
 * Unified registration schema supporting both Listener and Artist/Creator payloads
 * while strictly rejecting SUPER_ADMIN or unknown account types.
 */
export const unifiedRegisterSchema = z
  .object({
    displayName: displayNameSchema.optional(),
    artistDisplayName: displayNameSchema.optional(),
    email: emailSchema,
    password: registrationPasswordSchema,
    role: z.enum(['LISTENER', 'ARTIST']).optional(),
    accountType: z.enum(['LISTENER', ...PERMITTED_ARTIST_ACCOUNT_TYPES], {
      errorMap: () => ({
        message: 'Invalid accountType. Permitted types are LISTENER or an approved Artist/Creator type.',
      }),
    }).optional(),
    bio: z.string().trim().max(2000).optional().default(''),
    genres: z.array(z.string().trim().min(1).max(40)).max(10).optional().default([]),
    location: z.string().trim().max(120).optional().default(''),
    acceptedTerms: acceptedTermsSchema,
  })
  .superRefine((val, ctx) => {
    const resolvedType = val.accountType ?? (val.role === 'ARTIST' ? 'SOLO_ARTIST' : 'LISTENER');

    if (val.role === 'LISTENER' && resolvedType !== 'LISTENER') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['accountType'],
        message: 'Listener registration cannot specify an artist accountType.',
      });
    }

    if (val.role === 'ARTIST' && resolvedType === 'LISTENER') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['accountType'],
        message: 'Artist registration must specify a valid artist accountType.',
      });
    }

    const name = resolvedType === 'LISTENER' ? val.displayName : (val.artistDisplayName ?? val.displayName);
    if (!name || name.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [resolvedType === 'LISTENER' ? 'displayName' : 'artistDisplayName'],
        message: 'Display name is required and must be at least 2 characters.',
      });
    }
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string({ required_error: 'Password is required.' })
    .min(1, 'Password is required.')
    .max(128, 'Password is too long.'),
});

export type ListenerRegisterInput = z.infer<typeof listenerRegisterSchema>;
export type ArtistRegisterInput = z.infer<typeof artistRegisterSchema>;
export type UnifiedRegisterInput = z.infer<typeof unifiedRegisterSchema>;
