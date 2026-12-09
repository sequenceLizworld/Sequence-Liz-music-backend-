type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /(secret|password|passwd|token|authorization|cookie|key|credential|claimsecret|jwt|apikey)/i;

function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 5) {
    return '[TRUNCATED]';
  }

  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    if (value.startsWith('Bearer ')) {
      return 'Bearer [REDACTED]';
    }
    if (value.startsWith('sb_secret_') || value.startsWith('eyJ')) {
      return '[REDACTED_TOKEN]';
    }
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }

  if (typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [key, rawVal] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = redactValue(rawVal, depth + 1);
      }
    }
    return sanitized;
  }

  return value;
}

function getConfiguredLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL ?? 'info').toLowerCase();
  if (raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error') {
    return raw;
  }
  return 'info';
}

function writeLog(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  const minWeight = LEVEL_WEIGHT[getConfiguredLevel()];
  if (LEVEL_WEIGHT[level] < minWeight) {
    return;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const safeMeta = meta ? (redactValue(meta) as Record<string, unknown>) : undefined;

  if (isProd) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service: 'sequence-liz-music-backend',
      message,
      ...(safeMeta && Object.keys(safeMeta).length > 0 ? { meta: safeMeta } : {}),
    };
    const serialized = JSON.stringify(entry);
    if (level === 'error') {
      console.error(serialized);
    } else if (level === 'warn') {
      console.warn(serialized);
    } else {
      console.log(serialized);
    }
    return;
  }

  const prefix = `[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`;
  if (safeMeta && Object.keys(safeMeta).length > 0) {
    if (level === 'error') {
      console.error(prefix, safeMeta);
    } else if (level === 'warn') {
      console.warn(prefix, safeMeta);
    } else {
      console.log(prefix, safeMeta);
    }
  } else if (level === 'error') {
    console.error(prefix);
  } else if (level === 'warn') {
    console.warn(prefix);
  } else {
    console.log(prefix);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => writeLog('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => writeLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => writeLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => writeLog('error', message, meta),
};
