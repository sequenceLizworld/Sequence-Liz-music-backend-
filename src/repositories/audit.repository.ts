import type { SupabaseClient } from '@supabase/supabase-js';
import { supabaseAdmin } from '../db/supabase';
import type { AuditStatus } from '../types/domain.types';
import { logger } from '../utils/logger';

export interface CreateAuditLogInput {
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  status?: AuditStatus;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}

const FORBIDDEN_METADATA_KEYS =
  /(password|passwd|secret|token|authorization|claimsecret|apikey|service_role|sb_secret)/i;

function sanitizeAuditMetadata(
  metadata?: Record<string, unknown>
): Record<string, unknown> {
  if (!metadata) {
    return {};
  }

  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (FORBIDDEN_METADATA_KEYS.test(key)) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

export class AuditRepository {
  constructor(private readonly adminClient: SupabaseClient = supabaseAdmin) {}

  async record(entry: CreateAuditLogInput): Promise<void> {
    const safeMetadata = sanitizeAuditMetadata(entry.metadata);

    const { error } = await this.adminClient.from('audit_logs').insert({
      actor_id: entry.actorId ?? null,
      action: entry.action,
      resource_type: entry.resourceType,
      resource_id: entry.resourceId ?? null,
      status: entry.status ?? 'SUCCESS',
      ip_address: entry.ipAddress ?? null,
      metadata: safeMetadata,
    });

    if (error) {
      logger.error('Failed to write immutable security audit log', {
        action: entry.action,
        resourceType: entry.resourceType,
        dbError: error.message,
      });
    }
  }
}

export const auditRepository = new AuditRepository();
