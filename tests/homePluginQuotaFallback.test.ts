import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { apiClient } from '@/services/api/client';
import { fetchPluginQuotaSnapshot } from '@/services/api/plugins';
import type { PluginListEntry } from '@/types';

const spies: Array<{ mockRestore(): void }> = [];
afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

const homePluginWithEmptyMenus = (overrides: Partial<PluginListEntry> = {}): PluginListEntry => ({
  id: 'kiro/quota',
  path: '/plugins/kiro-quota',
  configured: true,
  registered: true,
  enabled: true,
  effectiveEnabled: true,
  supportsOAuth: false,
  supportsQuota: true,
  quotaProvider: 'kiro',
  logo: '',
  configFields: [],
  menus: [],
  metadata: null,
  ...overrides,
});

describe('fetchPluginQuotaSnapshot (Home v1.3.4 menus: [] fallback)', () => {
  test('calls POST /plugins/:id/quota with { auth_index } and returns normalized summary, groups, and subscription', async () => {
    const plugin = homePluginWithEmptyMenus();
    expect(plugin.menus).toEqual([]);

    const postSpy = spyOn(apiClient, 'post').mockResolvedValue({
      summary: [
        {
          key: 'credits_remaining',
          label: 'Credits Remaining',
          value: 42.5,
          format: 'number',
          unit: 'USD',
        },
        {
          key: 'invalid_nan',
          label: 'Ignored',
          value: Number.NaN,
        },
      ],
      groups: [
        {
          id: 'default',
          label: 'Default Pool',
          buckets: [
            {
              id: 'kiro-pro',
              label: 'Kiro Pro',
              remainingFraction: 0.75,
              resetTime: '2026-12-31T18:00:00Z',
              window: '5h',
            },
          ],
        },
      ],
      subscription: {
        plan: 'pro',
        tierName: 'Pro Tier',
        tierId: 'tier_pro',
      },
    });
    spies.push(postSpy);

    const result = await fetchPluginQuotaSnapshot(plugin.id, 'auth-42');

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(postSpy).toHaveBeenCalledWith(
      `/plugins/${encodeURIComponent(plugin.id)}/quota`,
      { auth_index: 'auth-42' }
    );
    expect(result.summary).toEqual([
      {
        key: 'credits_remaining',
        label: 'Credits Remaining',
        value: 42.5,
        format: 'number',
        unit: 'USD',
        currency: undefined,
      },
    ]);
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]).toMatchObject({
      id: 'default',
      label: 'Default Pool',
    });
    expect(result.groups[0].buckets[0]).toMatchObject({
      id: 'kiro-pro',
      remainingFraction: 0.75,
    });
    expect(result.subscription).toEqual({
      plan: 'pro',
      tierName: 'Pro Tier',
      tierId: 'tier_pro',
    });
  });

  test('normalizes empty payload fields cleanly', async () => {
    const postSpy = spyOn(apiClient, 'post').mockResolvedValue({});
    spies.push(postSpy);

    const result = await fetchPluginQuotaSnapshot('kiro-quota', 'auth-99');

    expect(postSpy).toHaveBeenCalledWith('/plugins/kiro-quota/quota', {
      auth_index: 'auth-99',
    });
    expect(result).toEqual({
      summary: [],
      groups: [],
      subscription: null,
    });
  });
});
