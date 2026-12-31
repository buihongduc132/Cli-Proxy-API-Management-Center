import type { TFunction } from 'i18next';
import type { QuotaCardState } from '@/features/quota/providers';
import type { QuotaProviderType } from '@/features/quota/providers/types';
import type {
  AntigravityQuotaBucket,
  AntigravityQuotaState,
  AuthFileItem,
  ClaudeQuotaState,
  ClaudeQuotaWindow,
  CodexQuotaState,
  CodexQuotaWindow,
  CopilotQuotaState,
  DevinQuotaState,
  DevinQuotaWindow,
  KimiQuotaRow,
  KimiQuotaState,
  MetaQuotaState,
  MetaQuotaWindow,
  PluginQuotaState,
  XaiBillingSummary,
  XaiQuotaState,
} from '@/types';
import { normalizeAuthIndex } from '@/utils/authIndex';
import { apiClient } from './client';

export interface HomeQuotaWindow {
  id: string;
  label?: string;
  remainingPercent?: number | null;
  usedPercent?: number | null;
  resetAt?: string | null;
  periodHours?: number | null;
}

export interface HomeQuotaCredentialSnapshot {
  auth_index?: string;
  credential_id?: string;
  provider?: string;
  status: string;
  plan_type?: string | null;
  observed_at?: string | null;
  earliest_reset_at?: string | null;
  primary_windows?: HomeQuotaWindow[];
  error?: string | null;
}

interface HomeQuotaCredentialsResponse {
  credentials?: HomeQuotaCredentialSnapshot[];
}

const HOME_QUOTA_CREDENTIALS_ENDPOINT = '/quota/credentials?limit=200';

export async function fetchHomeQuotaSnapshotMap(
  signal?: AbortSignal
): Promise<Map<string, HomeQuotaCredentialSnapshot>> {
  const response = signal
    ? await apiClient.get<HomeQuotaCredentialsResponse>(HOME_QUOTA_CREDENTIALS_ENDPOINT, { signal })
    : await apiClient.get<HomeQuotaCredentialsResponse>(HOME_QUOTA_CREDENTIALS_ENDPOINT);

  const map = new Map<string, HomeQuotaCredentialSnapshot>();
  const credentials = Array.isArray(response?.credentials) ? response.credentials : [];

  for (const snapshot of credentials) {
    if (!snapshot || typeof snapshot !== 'object') continue;
    const authIndex = normalizeAuthIndex(snapshot.auth_index);
    if (authIndex) {
      map.set(authIndex, snapshot);
    }
    const credentialId =
      typeof snapshot.credential_id === 'string' ? snapshot.credential_id.trim() : '';
    if (credentialId) {
      map.set(credentialId, snapshot);
    }
  }

  return map;
}

export function findHomeQuotaSnapshot(
  map: Map<string, HomeQuotaCredentialSnapshot>,
  file: AuthFileItem
): HomeQuotaCredentialSnapshot | undefined {
  const authIndex = normalizeAuthIndex(file.authIndex ?? file.auth_index);
  if (authIndex) {
    const byAuthIndex = map.get(authIndex);
    if (byAuthIndex) return byAuthIndex;
  }
  const fileId = typeof file.id === 'string' ? file.id.trim() : '';
  if (fileId) {
    const byId = map.get(fileId);
    if (byId) return byId;
  }
  const fileName = typeof file.name === 'string' ? file.name.trim() : '';
  if (fileName) {
    const byName = map.get(fileName);
    if (byName) return byName;
  }
  return undefined;
}

const clampPercent = (value: number): number => Math.min(100, Math.max(0, value));

const parseResetAtMs = (value?: string | null): number | null => {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

const formatResetLabel = (resetAt?: string | null, resetAtMs?: number | null): string => {
  const trimmed = typeof resetAt === 'string' ? resetAt.trim() : '';
  if (trimmed) return trimmed;
  if (typeof resetAtMs === 'number' && Number.isFinite(resetAtMs)) {
    return new Date(resetAtMs).toISOString();
  }
  return '-';
};

const resolveUsedPercent = (window: HomeQuotaWindow): number | null => {
  if (typeof window.usedPercent === 'number' && Number.isFinite(window.usedPercent)) {
    return clampPercent(window.usedPercent);
  }
  if (typeof window.remainingPercent === 'number' && Number.isFinite(window.remainingPercent)) {
    return clampPercent(100 - window.remainingPercent);
  }
  return null;
};

const resolveRemainingPercent = (window: HomeQuotaWindow): number | null => {
  if (typeof window.remainingPercent === 'number' && Number.isFinite(window.remainingPercent)) {
    return clampPercent(window.remainingPercent);
  }
  if (typeof window.usedPercent === 'number' && Number.isFinite(window.usedPercent)) {
    return clampPercent(100 - window.usedPercent);
  }
  return null;
};

const buildErrorStateForProvider = (
  providerType: QuotaProviderType,
  error: string
): QuotaCardState => {
  switch (providerType) {
    case 'claude': {
      const state: ClaudeQuotaState = { status: 'error', windows: [], error };
      return state;
    }
    case 'codex': {
      const state: CodexQuotaState = {
        status: 'error',
        windows: [],
        rateLimitResetCredits: [],
        rateLimitResetCreditsError: '',
        error,
      };
      return state;
    }
    case 'antigravity':
    case 'google-ultra': {
      const state: AntigravityQuotaState = {
        status: 'error',
        groups: [],
        subscription: null,
        serverTimeOffsetMs: null,
        error,
      };
      return state;
    }
    case 'plugin': {
      const state: PluginQuotaState = {
        status: 'error',
        groups: [],
        subscription: null,
        summary: [],
        serverTimeOffsetMs: null,
        error,
      };
      return state;
    }
    case 'xai': {
      const state: XaiQuotaState = { status: 'error', billing: null, error };
      return state;
    }
    case 'devin': {
      const state: DevinQuotaState = {
        status: 'error',
        windows: [],
        observedAtMs: null,
        plan: null,
        planStartMs: null,
        planEndMs: null,
        error,
      };
      return state;
    }
    case 'kimi': {
      const state: KimiQuotaState = { status: 'error', rows: [], error };
      return state;
    }
    case 'copilot': {
      const state: CopilotQuotaState = { status: 'error', error };
      return state;
    }
    case 'meta': {
      const state: MetaQuotaState = { status: 'error', error };
      return state;
    }
  }
};

export function mapSnapshotToQuotaState(
  snapshot: HomeQuotaCredentialSnapshot,
  providerType: QuotaProviderType,
  t: TFunction
): QuotaCardState {
  if (snapshot.status !== 'ok') {
    const errorMessage =
      (typeof snapshot.error === 'string' && snapshot.error.trim()) ||
      t('common.unknown_error', { defaultValue: `Quota ${snapshot.status || 'unknown'}` });
    return buildErrorStateForProvider(providerType, errorMessage);
  }

  const rawWindows = Array.isArray(snapshot.primary_windows) ? snapshot.primary_windows : [];

  switch (providerType) {
    case 'claude': {
      const windows: ClaudeQuotaWindow[] = rawWindows.map((w) => {
        const resetAt = w.resetAt ?? snapshot.earliest_reset_at ?? null;
        const resetAtMs = parseResetAtMs(resetAt);
        return {
          id: w.id,
          label: w.label || w.id,
          usedPercent: resolveUsedPercent(w),
          resetLabel: formatResetLabel(resetAt, resetAtMs),
          resetAtMs,
          periodHours: w.periodHours ?? null,
        };
      });
      const state: ClaudeQuotaState = {
        status: 'success',
        windows,
        extraUsage: null,
        dollarWindows: [],
        observedAt: snapshot.observed_at ?? null,
        stale: false,
        planType: snapshot.plan_type ?? null,
      };
      return state;
    }

    case 'codex': {
      const windows: CodexQuotaWindow[] = rawWindows.map((w) => {
        const resetAt = w.resetAt ?? snapshot.earliest_reset_at ?? null;
        const resetAtMs = parseResetAtMs(resetAt);
        return {
          id: w.id,
          label: w.label || w.id,
          usedPercent: resolveUsedPercent(w),
          resetLabel: formatResetLabel(resetAt, resetAtMs),
          resetAtMs,
          periodHours: w.periodHours ?? null,
        };
      });
      const state: CodexQuotaState = {
        status: 'success',
        windows,
        planType: snapshot.plan_type ?? null,
        rateLimitResetCredits: [],
        rateLimitResetCreditsError: '',
      };
      return state;
    }

    case 'antigravity':
    case 'google-ultra':
    case 'plugin': {
      const buckets: AntigravityQuotaBucket[] = rawWindows.map((w) => {
        const resetAt = w.resetAt ?? snapshot.earliest_reset_at ?? undefined;
        const resetAtMs = parseResetAtMs(resetAt);
        const remaining = resolveRemainingPercent(w);
        return {
          id: w.id,
          label: w.label || w.id,
          remainingFraction: remaining !== null ? remaining / 100 : 0,
          ...(resetAt ? { resetTime: resetAt } : {}),
          resetAtMs,
          periodHours: w.periodHours ?? null,
        };
      });
      const groups =
        buckets.length > 0
          ? [
              {
                id: 'default',
                label: providerType === 'google-ultra' ? 'Google AI Ultra' : 'Default',
                buckets,
              },
            ]
          : [];
      const subscription = snapshot.plan_type
        ? { plan: snapshot.plan_type, tierName: snapshot.plan_type, tierId: null }
        : null;

      if (providerType === 'plugin') {
        const state: PluginQuotaState = {
          status: 'success',
          groups,
          subscription,
          summary: [],
          serverTimeOffsetMs: null,
        };
        return state;
      }

      const state: AntigravityQuotaState = {
        status: 'success',
        groups,
        subscription,
        serverTimeOffsetMs: null,
      };
      return state;
    }

    case 'xai': {
      const primary = rawWindows[0];
      const resetAt = primary?.resetAt ?? snapshot.earliest_reset_at ?? null;
      const resetAtMs = parseResetAtMs(resetAt);
      const periodHours = primary?.periodHours ?? (resetAtMs !== null ? 168 : null);
      const usagePercent = primary ? resolveUsedPercent(primary) : null;
      const billing: XaiBillingSummary | null =
        primary || resetAtMs !== null
          ? {
              mode: 'billing',
              periodType: periodHours === 168 ? 'weekly' : 'monthly',
              usagePercent,
              usedPercent: usagePercent,
              periodEnd: resetAt ?? undefined,
              productUsage: [],
              monthlyLimitCents: null,
              usedCents: null,
              includedUsedCents: null,
              onDemandCapCents: null,
              onDemandUsedCents: null,
              onDemandUsedPercent: null,
              planLabel: snapshot.plan_type ?? undefined,
              resetAtMs,
              periodHours,
            }
          : null;

      const state: XaiQuotaState = {
        status: 'success',
        billing,
      };
      return state;
    }

    case 'devin': {
      const windows: DevinQuotaWindow[] = rawWindows.map((w) => {
        const resetAt = w.resetAt ?? snapshot.earliest_reset_at ?? null;
        return {
          id: w.id === 'daily' ? 'daily' : 'weekly',
          label: w.label || w.id,
          remainingPercent: resolveRemainingPercent(w),
          resetAtMs: parseResetAtMs(resetAt),
          periodHours: w.periodHours ?? (w.id === 'daily' ? 24 : 168),
        };
      });
      const state: DevinQuotaState = {
        status: 'success',
        windows,
        observedAtMs: parseResetAtMs(snapshot.observed_at),
        plan: snapshot.plan_type ?? null,
        planStartMs: null,
        planEndMs: null,
      };
      return state;
    }

    case 'kimi': {
      const rows: KimiQuotaRow[] = rawWindows.map((w) => {
        const resetAt = w.resetAt ?? snapshot.earliest_reset_at ?? null;
        const usedPercent = resolveUsedPercent(w);
        return {
          id: w.id,
          label: w.label || w.id,
          used: usedPercent !== null ? Math.round(usedPercent) : 0,
          limit: 100,
          resetAtMs: parseResetAtMs(resetAt),
          periodHours: w.periodHours ?? null,
        };
      });
      const state: KimiQuotaState = {
        status: 'success',
        rows,
        planName: snapshot.plan_type ?? null,
      };
      return state;
    }

    case 'copilot': {
      const primary = rawWindows[0];
      const remaining = primary ? resolveRemainingPercent(primary) : null;
      const state: CopilotQuotaState = {
        status: 'success',
        ...(remaining !== null
          ? {
              data: {
                percentRemaining: remaining,
                remaining: null,
                entitlement: null,
              },
            }
          : {}),
      };
      return state;
    }

    case 'meta': {
      const windows: MetaQuotaWindow[] = rawWindows.map((w) => {
        const resetAt = w.resetAt ?? snapshot.earliest_reset_at ?? null;
        const resetAtMs = parseResetAtMs(resetAt);
        return {
          id: w.id === 'weekly' ? 'weekly' : 'window',
          usedPercent: resolveUsedPercent(w),
          ...(resetAtMs !== null ? { resetAt: Math.floor(resetAtMs / 1000) } : {}),
          ...(typeof w.periodHours === 'number' && w.periodHours > 0
            ? { durationMinutes: Math.round(w.periodHours * 60) }
            : {}),
        };
      });
      const state: MetaQuotaState = {
        status: 'success',
        data: {
          planName: snapshot.plan_type ?? undefined,
          windows,
        },
      };
      return state;
    }
  }
}
