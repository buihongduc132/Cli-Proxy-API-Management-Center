import { afterEach, beforeAll, describe, expect, spyOn, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';
import i18n from '@/i18n';
import * as motionHooks from '@/hooks/motion';
import { apiClient } from '@/services/api/client';
import * as quotaSnapshotApi from '@/services/api/quotaSnapshot';
import { QuotaHeader } from '@/features/quota/components/QuotaHeader';

const spies: Array<{ mockRestore(): void }> = [];

beforeAll(async () => {
  await i18n.changeLanguage('en');
});

afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

describe('home quota mode tracking', () => {
  test('exports isHomeQuotaMode and setHomeQuotaMode from @/services/api/quotaSnapshot', () => {
    const mod = quotaSnapshotApi as Record<string, unknown>;
    expect(typeof mod.isHomeQuotaMode).toBe('function');
    expect(typeof mod.setHomeQuotaMode).toBe('function');
  });

  test('fetchHomeQuotaSnapshotMap sets isHomeQuotaMode() === true on 200 and false on 404', async () => {
    const mod = quotaSnapshotApi as Record<string, unknown>;
    const isHomeQuotaMode = mod.isHomeQuotaMode as (() => boolean) | undefined;
    const setHomeQuotaMode = mod.setHomeQuotaMode as ((enabled: boolean) => void) | undefined;

    expect(typeof isHomeQuotaMode).toBe('function');
    expect(typeof setHomeQuotaMode).toBe('function');

    setHomeQuotaMode!(false);
    expect(isHomeQuotaMode!()).toBe(false);

    const getSpy = spyOn(apiClient, 'get').mockResolvedValueOnce({ items: [] });
    spies.push(getSpy);

    await quotaSnapshotApi.fetchHomeQuotaSnapshotMap();
    expect(isHomeQuotaMode!()).toBe(true);

    getSpy.mockRejectedValueOnce(Object.assign(new Error('Not Found'), { status: 404 }));
    try {
      await quotaSnapshotApi.fetchHomeQuotaSnapshotMap();
    } catch {
      // 404 may reject or return empty map depending on implementation
    }
    expect(isHomeQuotaMode!()).toBe(false);
  });
});

describe('QuotaHeader', () => {
  test('renders loadedCount immediately without lagging at 0 loaded when loadedCount > 0', () => {
    // Simulate a mounted 0 -> 12 transition where useCountUp lags at 0 before rAF ticks.
    const countUpSpy = spyOn(motionHooks, 'useCountUp').mockImplementation(
      (target: number, enabled = true) => (enabled ? 0 : target)
    );
    spies.push(countUpSpy);

    const html = renderToStaticMarkup(
      createElement(
        I18nextProvider,
        { i18n },
        createElement(QuotaHeader, {
          totalCount: 12,
          loadedCount: 12,
          attentionCount: 0,
          refreshing: false,
          disableControls: false,
          onRefreshPage: () => {},
        })
      )
    );

    expect(html).toContain('12 loaded');
    expect(html).not.toContain('0 loaded');
  });
});
