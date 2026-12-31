import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import type { TFunction } from 'i18next';
import { apiClient } from '@/services/api/client';
import {
  fetchHomeQuotaSnapshotMap,
  mapSnapshotToQuotaState,
  type HomeQuotaCredentialSnapshot,
} from '@/services/api/quotaSnapshot';
import type {
  AntigravityQuotaState,
  ClaudeQuotaState,
  CodexQuotaState,
  XaiQuotaState,
} from '@/types';

const t = ((key: string) => key) as TFunction;

const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

describe('fetchHomeQuotaSnapshotMap', () => {
  test('calls GET /quota/credentials?limit=200 (never /requests/api-call) and keys map by auth_index and credential_id', async () => {
    const claudeSnapshot: HomeQuotaCredentialSnapshot = {
      auth_index: 'auth-101',
      credential_id: 'cred-claude-1',
      provider: 'claude',
      status: 'ok',
      primary_windows: [
        {
          id: 'claude-five-hour',
          label: '5-hour window',
          remainingPercent: 80,
          resetAt: '2026-12-31T13:00:00Z',
          periodHours: 5,
        },
        {
          id: 'claude-seven-day',
          label: '7-day window',
          remainingPercent: 65,
          resetAt: '2027-01-05T00:00:00Z',
          periodHours: 168,
        },
      ],
    };

    const codexSnapshot: HomeQuotaCredentialSnapshot = {
      credential_id: 'cred-codex-2',
      provider: 'codex',
      status: 'ok',
      primary_windows: [
        {
          id: 'five-hour',
          label: '5-hour window',
          remainingPercent: 90,
          resetAt: '2026-12-31T12:00:00Z',
          periodHours: 5,
        },
      ],
    };

    const getSpy = spyOn(apiClient, 'get').mockResolvedValue({
      credentials: [claudeSnapshot, codexSnapshot],
    });
    const postSpy = spyOn(apiClient, 'post').mockRejectedValue(
      new Error('unexpected POST /requests/api-call')
    );
    spies.push(getSpy, postSpy);

    const map = await fetchHomeQuotaSnapshotMap();

    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(getSpy).toHaveBeenCalledWith('/quota/credentials?limit=200');
    expect(postSpy).not.toHaveBeenCalled();

    expect(map).toBeInstanceOf(Map);
    expect(map.get('auth-101')).toEqual(claudeSnapshot);
    expect(map.get('cred-claude-1')).toEqual(claudeSnapshot);
    expect(map.get('cred-codex-2')).toEqual(codexSnapshot);
  });

  test('returns an empty Map when credentials list is empty', async () => {
    const getSpy = spyOn(apiClient, 'get').mockResolvedValue({ credentials: [] });
    spies.push(getSpy);

    const map = await fetchHomeQuotaSnapshotMap();
    expect(map.size).toBe(0);
  });
});

describe('mapSnapshotToQuotaState', () => {
  test('maps Claude primary_windows (claude-five-hour, claude-seven-day) into ClaudeQuotaData windows', () => {
    const snapshot: HomeQuotaCredentialSnapshot = {
      auth_index: 'auth-claude',
      credential_id: 'cred-claude',
      provider: 'claude',
      status: 'ok',
      plan_type: 'pro',
      observed_at: '2026-12-31T08:00:00Z',
      primary_windows: [
        {
          id: 'claude-five-hour',
          label: '5-hour',
          remainingPercent: 75,
          resetAt: '2026-12-31T13:00:00Z',
          periodHours: 5,
        },
        {
          id: 'claude-seven-day',
          label: '7-day',
          remainingPercent: 40,
          resetAt: '2027-01-06T08:00:00Z',
          periodHours: 168,
        },
      ],
    };

    const state = mapSnapshotToQuotaState(snapshot, 'claude', t) as ClaudeQuotaState;
    expect(state.status).toBe('success');
    expect(state.windows).toHaveLength(2);
    expect(state.windows[0]).toMatchObject({
      id: 'claude-five-hour',
      usedPercent: 25,
      periodHours: 5,
      resetAtMs: Date.parse('2026-12-31T13:00:00Z'),
    });
    expect(state.windows[1]).toMatchObject({
      id: 'claude-seven-day',
      usedPercent: 60,
      periodHours: 168,
      resetAtMs: Date.parse('2027-01-06T08:00:00Z'),
    });
  });

  test('maps Codex primary_windows into CodexQuotaState', () => {
    const snapshot: HomeQuotaCredentialSnapshot = {
      auth_index: 'auth-codex',
      credential_id: 'cred-codex',
      provider: 'codex',
      status: 'ok',
      plan_type: 'plus',
      primary_windows: [
        {
          id: 'primary',
          label: '5-hour',
          remainingPercent: 50,
          resetAt: '2026-12-31T13:00:00Z',
          periodHours: 5,
        },
      ],
    };

    const state = mapSnapshotToQuotaState(snapshot, 'codex', t) as CodexQuotaState;
    expect(state.status).toBe('success');
    expect(state.planType).toBe('plus');
    expect(state.windows).toHaveLength(1);
    expect(state.windows[0]).toMatchObject({
      id: 'primary',
      usedPercent: 50,
      periodHours: 5,
      resetAtMs: Date.parse('2026-12-31T13:00:00Z'),
    });
  });

  test('maps Antigravity snapshot into AntigravityQuotaState', () => {
    const snapshot: HomeQuotaCredentialSnapshot = {
      auth_index: 'auth-ag',
      credential_id: 'cred-ag',
      provider: 'antigravity',
      status: 'ok',
      primary_windows: [
        {
          id: 'claude',
          label: 'Claude',
          remainingPercent: 85,
          resetAt: '2026-12-31T14:00:00Z',
          periodHours: 5,
        },
      ],
    };

    const state = mapSnapshotToQuotaState(snapshot, 'antigravity', t) as AntigravityQuotaState;
    expect(state.status).toBe('success');
    expect(Array.isArray(state.groups)).toBe(true);
    expect(state.groups.length).toBeGreaterThan(0);
    expect(state.groups[0].buckets[0]).toMatchObject({
      remainingFraction: 0.85,
      resetAtMs: Date.parse('2026-12-31T14:00:00Z'),
      periodHours: 5,
    });
  });

  test('maps xAI snapshot into XaiQuotaState', () => {
    const snapshot: HomeQuotaCredentialSnapshot = {
      auth_index: 'auth-xai',
      credential_id: 'cred-xai',
      provider: 'xai',
      status: 'ok',
      primary_windows: [
        {
          id: 'xai-weekly',
          label: 'Weekly',
          remainingPercent: 70,
          resetAt: '2027-01-03T00:00:00Z',
          periodHours: 168,
        },
      ],
    };

    const state = mapSnapshotToQuotaState(snapshot, 'xai', t) as XaiQuotaState;
    expect(state.status).toBe('success');
    expect(state.billing).not.toBeNull();
    expect(state.billing?.resetAtMs).toBe(Date.parse('2027-01-03T00:00:00Z'));
    expect(state.billing?.periodHours).toBe(168);
  });

  test('does not map unknown and unsupported statuses to error or inflate attentionCount', () => {
    for (const status of ['unknown', 'unsupported'] as const) {
      const snapshot: HomeQuotaCredentialSnapshot = {
        auth_index: `auth-${status}`,
        credential_id: `cred-${status}`,
        provider: 'claude',
        status,
        error: null,
      };

      const state = mapSnapshotToQuotaState(snapshot, 'claude', t) as ClaudeQuotaState;
      expect(state.status).not.toBe('error');
      expect(state.windows).toEqual([]);
      expect(state.error ?? '').not.toContain('Unknown error');
    }
  });

  test('reads Home v1.3.4 live items[] + quota_status + remaining_ratio/reset_at/window_seconds', async () => {
    const liveClaudeItem = {
      auth_index: 'live-auth-1',
      credential_id: 'live-cred-1',
      provider: 'claude',
      quota_status: 'healthy',
      primary_windows: [
        {
          id: 'claude-five-hour',
          label: '5-hour',
          status: 'healthy',
          remaining_ratio: 0.72,
          used_ratio: 0.28,
          remaining: 72,
          limit: 100,
          reset_at: '2026-12-31T13:00:00Z',
          window_seconds: 18000,
          period_unit: 'hour',
          period_value: 5,
        },
        {
          id: 'claude-seven-day',
          label: '7-day',
          status: 'exhausted',
          remaining_ratio: 0,
          used_ratio: 1,
          remaining: 0,
          limit: 100,
          reset_at: '2027-01-06T08:00:00Z',
          window_seconds: 604800,
          period_unit: 'day',
          period_value: 7,
        },
      ],
    };

    const liveExhaustedCodexItem = {
      auth_index: 'live-auth-2',
      credential_id: 'live-cred-2',
      provider: 'codex',
      quota_status: 'exhausted',
      primary_windows: [
        {
          id: 'primary',
          label: '5-hour',
          status: 'exhausted',
          remaining_ratio: 0,
          used_ratio: 1,
          remaining: 0,
          limit: 100,
          reset_at: '2026-12-31T14:00:00Z',
          window_seconds: 18000,
          period_unit: 'hour',
          period_value: 5,
        },
      ],
    };

    const getSpy = spyOn(apiClient, 'get').mockResolvedValue({
      items: [liveClaudeItem, liveExhaustedCodexItem],
    });
    spies.push(getSpy);

    const map = await fetchHomeQuotaSnapshotMap();
    expect(map.get('live-auth-1')).toBeDefined();
    expect(map.get('live-cred-1')).toBeDefined();
    expect(map.get('live-auth-2')).toBeDefined();

    const claudeState = mapSnapshotToQuotaState(
      map.get('live-auth-1')!,
      'claude',
      t
    ) as ClaudeQuotaState;
    expect(claudeState.status).toBe('success');
    expect(claudeState.windows).toHaveLength(2);
    expect(claudeState.windows[0]).toMatchObject({
      id: 'claude-five-hour',
      usedPercent: 28,
      periodHours: 5,
      resetAtMs: Date.parse('2026-12-31T13:00:00Z'),
    });
    expect(claudeState.windows[1]).toMatchObject({
      id: 'claude-seven-day',
      usedPercent: 100,
      periodHours: 168,
      resetAtMs: Date.parse('2027-01-06T08:00:00Z'),
    });

    const codexState = mapSnapshotToQuotaState(
      map.get('live-auth-2')!,
      'codex',
      t
    ) as CodexQuotaState;
    expect(codexState.status).toBe('success');
    expect(codexState.windows[0]).toMatchObject({
      id: 'primary',
      usedPercent: 100,
      periodHours: 5,
      resetAtMs: Date.parse('2026-12-31T14:00:00Z'),
    });
  });

  test('maps low quota_status to success', () => {
    const snapshot: HomeQuotaCredentialSnapshot = {
      auth_index: 'live-low-1',
      credential_id: 'cred-low-1',
      provider: 'claude',
      quota_status: 'low',
      primary_windows: [
        {
          id: 'claude-five-hour',
          label: '5-hour',
          remaining_ratio: 0.12,
          reset_at: '2026-12-31T13:00:00Z',
          window_seconds: 18000,
        },
      ],
    };

    const state = mapSnapshotToQuotaState(snapshot, 'claude', t) as ClaudeQuotaState;
    expect(state.status).toBe('success');
    expect(state.windows).toHaveLength(1);
    expect(state.windows[0]).toMatchObject({
      id: 'claude-five-hour',
      usedPercent: 88,
      resetAtMs: Date.parse('2026-12-31T13:00:00Z'),
    });
  });

  test('does not map Home v1.3.4 quota_status unknown/unsupported to error or Unknown error', () => {
    for (const quotaStatus of ['unknown', 'unsupported'] as const) {
      const snapshot = {
        auth_index: `live-${quotaStatus}`,
        credential_id: `cred-${quotaStatus}`,
        provider: 'claude',
        quota_status: quotaStatus,
      } as unknown as HomeQuotaCredentialSnapshot;

      const state = mapSnapshotToQuotaState(snapshot, 'claude', t) as ClaudeQuotaState;
      expect(state.status).not.toBe('error');
      expect(state.windows).toEqual([]);
      expect(state.error ?? '').not.toContain('Unknown error');
    }
  });

  test('uses last_error.message when quota_status is error and error is null', () => {
    const snapshot = {
      auth_index: 'live-error-1',
      credential_id: 'cred-error-1',
      provider: 'claude',
      quota_status: 'error',
      error: null,
      last_error: { message: 'token_expired' },
    } as unknown as HomeQuotaCredentialSnapshot;

    const state = mapSnapshotToQuotaState(snapshot, 'claude', t) as ClaudeQuotaState;
    expect(state.status).toBe('error');
    expect(state.windows).toEqual([]);
    expect(state.error).toBe('token_expired');
  });

  test('does not inherit snapshot.earliest_reset_at for a window with reset_at: null when another window has a real reset_at', () => {
    const snapshot: HomeQuotaCredentialSnapshot = {
      auth_index: 'live-null-reset-1',
      credential_id: 'cred-null-reset-1',
      provider: 'claude',
      quota_status: 'healthy',
      earliest_reset_at: '2027-01-06T08:00:00Z',
      primary_windows: [
        {
          id: 'claude-five-hour',
          label: '5-hour',
          remaining_ratio: 0.9,
          reset_at: null,
          window_seconds: 18000,
        },
        {
          id: 'claude-seven-day',
          label: '7-day',
          remaining_ratio: 0.5,
          reset_at: '2027-01-06T08:00:00Z',
          window_seconds: 604800,
        },
      ],
    };

    const state = mapSnapshotToQuotaState(snapshot, 'claude', t) as ClaudeQuotaState;
    expect(state.status).toBe('success');
    expect(state.windows).toHaveLength(2);
    expect(state.windows[0].id).toBe('claude-five-hour');
    expect(state.windows[0].resetAtMs).toBeNull();
    expect(state.windows[1].id).toBe('claude-seven-day');
    expect(state.windows[1].resetAtMs).toBe(Date.parse('2027-01-06T08:00:00Z'));
  });
});
