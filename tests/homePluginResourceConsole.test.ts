import { describe, expect, test } from 'bun:test';
import * as pluginResources from '@/features/plugins/pluginResources';
import type { PluginListEntry } from '@/types';

describe('Home /v8 plugin resource console fallback', () => {
  test('buildV8PluginConsoleModel handles menus: [] on Home by returning a valid /v8 console descriptor instead of 404', () => {
    const buildV8PluginConsoleModel = (pluginResources as Record<string, unknown>)
      .buildV8PluginConsoleModel as
      | ((plugin: PluginListEntry) => Record<string, unknown> | null)
      | undefined;

    expect(typeof buildV8PluginConsoleModel).toBe('function');

    const homePlugin: PluginListEntry = {
      id: 'antigravity-plugin',
      path: '/plugins/antigravity-plugin',
      configured: true,
      registered: true,
      enabled: true,
      effectiveEnabled: true,
      supportsOAuth: true,
      oauthProvider: 'antigravity',
      oauthProviders: ['antigravity'],
      supportsQuota: true,
      quotaProvider: 'antigravity',
      logo: '',
      configFields: [
        {
          name: 'endpoint',
          type: 'string',
          enumValues: [],
          description: 'Upstream endpoint',
        },
      ],
      menus: [],
      metadata: {
        name: 'Antigravity',
        version: '1.0.0',
        author: 'router-for-me',
        githubRepository: 'router-for-me/antigravity-plugin',
        logo: '',
        configFields: [],
      },
    };

    const model = buildV8PluginConsoleModel!(homePlugin);
    expect(model).not.toBeNull();
    expect(model).toMatchObject({
      id: 'antigravity-plugin',
    });
    expect(model).toHaveProperty('config');
    expect(model).toHaveProperty('quota');
    expect(model).toHaveProperty('oauth');
    expect(model?.nodeReports ?? model?.reports).toBeTruthy();
    expect(JSON.stringify(model)).not.toContain('404');
  });
});
