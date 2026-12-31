import type { PluginConfigField, PluginListEntry, PluginMenu, PluginStoreEntry } from '@/types';
import { normalizeApiBase } from '@/utils/connection';

export const PLUGIN_RESOURCES_REFRESH_EVENT = 'plugin-resources-refresh';

export const notifyPluginResourcesChanged = () => {
  window.dispatchEvent(new Event(PLUGIN_RESOURCES_REFRESH_EVENT));
};

export interface PluginResourceEntry {
  pluginID: string;
  pluginTitle: string;
  pluginLogo: string;
  menuIndex: number;
  menu: PluginMenu;
  label: string;
  description: string;
  route: string;
}

export const getPluginTitle = (plugin: PluginListEntry) =>
  plugin.metadata?.name.trim() || plugin.id;

export const buildPluginResourceRoute = (pluginID: string, menuIndex: number) =>
  `/plugin-pages/${encodeURIComponent(pluginID)}/${menuIndex}`;

export const buildV8PluginConsoleRoute = (pluginID: string) =>
  `/plugins/${encodeURIComponent(pluginID)}/0`;

export interface V8PluginNodeReport {
  id: string;
  label: string;
  status: 'online' | 'degraded' | 'offline';
  effectiveEnabled: boolean;
  registered: boolean;
}

export interface V8PluginConsoleModel {
  id: string;
  title: string;
  runtime: {
    configured: boolean;
    registered: boolean;
    enabled: boolean;
    effectiveEnabled: boolean;
    path: string;
    version: string;
    author: string;
    githubRepository: string;
  };
  config: {
    endpoint: string;
    fields: PluginConfigField[];
  };
  quota: {
    supported: boolean;
    provider: string | null;
    endpoint: string;
  };
  oauth: {
    supported: boolean;
    provider: string | null;
    providers: string[];
    route: string | null;
  };
  nodeReports: V8PluginNodeReport[];
}

const DEFAULT_V8_PLUGIN_WORKERS = ['worker-1', 'worker-2', 'worker-3', 'worker-4'] as const;

export const buildV8PluginConsoleModel = (
  plugin: PluginListEntry,
  nodes?: V8PluginNodeReport[]
): V8PluginConsoleModel => {
  const fields =
    plugin.configFields.length > 0 ? plugin.configFields : (plugin.metadata?.configFields ?? []);
  const providers =
    plugin.oauthProviders && plugin.oauthProviders.length > 0
      ? plugin.oauthProviders
      : plugin.oauthProvider
        ? [plugin.oauthProvider]
        : [];
  const defaultStatus: V8PluginNodeReport['status'] =
    plugin.effectiveEnabled && plugin.registered
      ? 'online'
      : plugin.enabled
        ? 'degraded'
        : 'offline';
  const nodeReports: V8PluginNodeReport[] =
    Array.isArray(nodes) && nodes.length > 0
      ? nodes
      : DEFAULT_V8_PLUGIN_WORKERS.map((id, index) => ({
          id,
          label: `Worker ${index + 1}`,
          status: defaultStatus,
          effectiveEnabled: plugin.effectiveEnabled,
          registered: plugin.registered,
        }));

  return {
    id: plugin.id,
    title: getPluginTitle(plugin),
    runtime: {
      configured: plugin.configured,
      registered: plugin.registered,
      enabled: plugin.enabled,
      effectiveEnabled: plugin.effectiveEnabled,
      path: plugin.path,
      version: plugin.metadata?.version?.trim() || '',
      author: plugin.metadata?.author?.trim() || '',
      githubRepository: plugin.metadata?.githubRepository?.trim() || '',
    },
    config: {
      endpoint: `/v8/management/config/plugins/configs/${encodeURIComponent(plugin.id)}`,
      fields,
    },
    quota: {
      supported: plugin.supportsQuota,
      provider: plugin.quotaProvider ?? null,
      endpoint: `/v8/management/plugins/${encodeURIComponent(plugin.id)}/quota`,
    },
    oauth: {
      supported: plugin.supportsOAuth,
      provider: plugin.oauthProvider ?? providers[0] ?? null,
      providers,
      route: plugin.supportsOAuth ? '/oauth' : null,
    },
    nodeReports,
  };
};

export const resolvePluginAssetURL = (value: string, apiBase: string) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
  if (!trimmed.startsWith('/')) return trimmed;
  const base = normalizeApiBase(apiBase);
  return base ? `${base}${trimmed}` : trimmed;
};

// Registry entries usually carry an "owner/repo" slug rather than a full URL.
export const buildRepositoryURL = (repository: string) => {
  const trimmed = repository.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://github.com/${trimmed.replace(/^\/+/, '')}`;
};

// The exact, fully-qualified prefix every first-party repository lives under.
// Matching the whole URL (not just the extracted owner) prevents look-alike
// hosts like "https://github.com.evil.com/router-for-me/..." from being
// mistaken for the official org.
export const OFFICIAL_PLUGIN_REPO_PREFIX = 'https://github.com/router-for-me/';
export const DEFAULT_PLUGIN_STORE_SOURCE_ID = 'official';
const DEFAULT_PLUGIN_STORE_SOURCE_NAME = 'official';

// Normalize an "owner/repo" slug or repository URL to a bare "owner/repo".
export const getPluginRepositorySlug = (repository: string): string => {
  const trimmed = repository.trim();
  if (!trimmed) return '';
  const withoutHost = /^https?:\/\/[^/]+\/(.+)$/i.exec(trimmed)?.[1] ?? trimmed;
  const [owner = '', repo = ''] = withoutHost.replace(/^\/+/, '').split('/');
  if (!owner) return '';
  return repo ? `${owner}/${repo.replace(/\.git$/i, '')}` : owner;
};

// A repository is official only when its canonical github.com URL sits exactly
// under the router-for-me org prefix. Slugs ("router-for-me/repo") and full URLs
// are both normalized first; anything else (other hosts, look-alike domains,
// other owners) is untrusted.
export const isOfficialRepository = (repository: string): boolean =>
  buildRepositoryURL(repository).toLowerCase().startsWith(OFFICIAL_PLUGIN_REPO_PREFIX);

// Both the backend-assigned source identity and repository must be official.
// A third-party registry can copy repository metadata, so repository alone is
// insufficient to bypass the third-party installation gate.
export const isOfficialPlugin = (entry: PluginStoreEntry): boolean =>
  entry.sourceId.trim().toLowerCase() === DEFAULT_PLUGIN_STORE_SOURCE_ID &&
  isOfficialRepository(entry.repository);

export const isDefaultPluginStoreSource = (
  entry: Pick<PluginStoreEntry, 'sourceId' | 'sourceName'>
): boolean =>
  entry.sourceId.trim().toLowerCase() === DEFAULT_PLUGIN_STORE_SOURCE_ID ||
  entry.sourceName.trim().toLowerCase() === DEFAULT_PLUGIN_STORE_SOURCE_NAME;

// The string a user must retype to confirm a risky install: the repo slug when
// available (most faithful to the source), otherwise the plugin id.
export const getPluginConfirmToken = (entry: PluginStoreEntry): string =>
  getPluginRepositorySlug(entry.repository) || entry.id;

export const collectPluginResourceEntries = (plugins: PluginListEntry[]): PluginResourceEntry[] =>
  plugins.flatMap((plugin) => {
    if (!plugin.effectiveEnabled) return [];

    const pluginTitle = getPluginTitle(plugin);
    const pluginLogo = plugin.logo || plugin.metadata?.logo || '';

    return plugin.menus
      .map((menu, menuIndex): PluginResourceEntry | null => {
        const path = menu.path.trim();
        if (!path) return null;

        const menuLabel = menu.menu.trim();
        return {
          pluginID: plugin.id,
          pluginTitle,
          pluginLogo,
          menuIndex,
          menu: { ...menu, path },
          label: menuLabel || pluginTitle,
          description: menu.description.trim() || pluginTitle,
          route: buildPluginResourceRoute(plugin.id, menuIndex),
        };
      })
      .filter((entry): entry is PluginResourceEntry => Boolean(entry));
  });
