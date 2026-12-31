import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as pluginResources from '@/features/plugins/pluginResources';

const repoRoot = join(import.meta.dir, '..');

describe('Home plugin resource console rejection', () => {
  test('src/features/plugins/components/V8PluginConsole.tsx does NOT exist', () => {
    const consolePath = join(repoRoot, 'src/features/plugins/components/V8PluginConsole.tsx');
    expect(existsSync(consolePath)).toBe(false);
  });

  test('src/features/plugins/PluginResourcePage.tsx does NOT import or render V8PluginConsole and preserves original <iframe resource view', () => {
    const pagePath = join(repoRoot, 'src/features/plugins/PluginResourcePage.tsx');
    const source = readFileSync(pagePath, 'utf8');

    expect(source).not.toContain('V8PluginConsole');
    expect(source).toContain('<iframe');
  });

  test('src/features/plugins/pluginResources.ts does NOT export buildV8PluginConsoleModel', () => {
    expect((pluginResources as Record<string, unknown>).buildV8PluginConsoleModel).toBeUndefined();
  });
});
