import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ToggleSwitch } from '@/components/ui/ToggleSwitch';
import { IconAlertTriangle } from '@/components/ui/icons';
import { pluginsApi } from '@/services/api';
import { fetchPluginQuotaSnapshot, type PluginQuotaSnapshot } from '@/services/api/plugins';
import { useConfigStore, useNotificationStore } from '@/stores';
import { getErrorMessage } from '@/utils/helpers';
import type { PluginConfigField, PluginListEntry } from '@/types';
import {
  buildPluginConfigDraft,
  buildPluginConfigPatch,
  normalizePluginConfigFieldType,
  type PluginConfigDraft,
  type PluginDraftValue,
} from '../pluginConfigDraft';
import { notifyPluginResourcesChanged, type V8PluginConsoleModel } from '../pluginResources';
import styles from './V8PluginConsole.module.scss';

interface V8PluginConsoleProps {
  model: V8PluginConsoleModel;
  plugin: PluginListEntry;
  connected: boolean;
  onReload: () => void;
}

export function V8PluginConsole({ model, plugin, connected, onReload }: V8PluginConsoleProps) {
  const { t } = useTranslation();
  const clearConfigCache = useConfigStore((state) => state.clearCache);
  const showNotification = useNotificationStore((state) => state.showNotification);

  const [draft, setDraft] = useState<PluginConfigDraft | null>(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const [probeAuthIndex, setProbeAuthIndex] = useState('');
  const [probeLoading, setProbeLoading] = useState(false);
  const [probeError, setProbeError] = useState('');
  const [probeResult, setProbeResult] = useState<PluginQuotaSnapshot | null>(null);

  const loadConfig = useCallback(async () => {
    if (!connected) {
      setConfigLoading(false);
      return;
    }
    setConfigLoading(true);
    setConfigError('');
    try {
      const current = await pluginsApi.getConfig(plugin.id);
      setDraft(
        buildPluginConfigDraft({ enabled: plugin.enabled, configFields: model.config.fields }, current)
      );
    } catch (err: unknown) {
      setConfigError(getErrorMessage(err, t('plugin_management.config_load_failed')));
    } finally {
      setConfigLoading(false);
    }
  }, [connected, model.config.fields, plugin.enabled, plugin.id, t]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const setFieldValue = (fieldName: string, value: PluginDraftValue) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            values: { ...current.values, [fieldName]: value },
            errors: { ...current.errors, [fieldName]: '' },
            touchedFields: { ...current.touchedFields, [fieldName]: true },
          }
        : current
    );
  };

  const handleSaveConfig = async () => {
    if (!draft || !connected || savingConfig) return;
    const { patch, errors } = buildPluginConfigPatch(draft, model.config.fields, t);
    if (Object.keys(errors).length > 0) {
      setDraft((current) => (current ? { ...current, errors } : current));
      return;
    }
    setSavingConfig(true);
    try {
      await pluginsApi.patchConfig(plugin.id, patch);
      clearConfigCache();
      notifyPluginResourcesChanged();
      showNotification(
        t('plugin_management.config_saved', { defaultValue: 'Plugin config saved' }),
        'success'
      );
      onReload();
    } catch (err: unknown) {
      showNotification(
        getErrorMessage(err, t('plugin_management.config_save_failed', { defaultValue: 'Save failed' })),
        'error'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleRunProbe = async () => {
    const authIndex = probeAuthIndex.trim();
    if (!authIndex) {
      setProbeError(
        t('plugin_quota.missing_auth_index', { defaultValue: 'auth_index is required' })
      );
      return;
    }
    setProbeLoading(true);
    setProbeError('');
    try {
      const snapshot = await fetchPluginQuotaSnapshot(plugin.id, authIndex);
      setProbeResult(snapshot);
    } catch (err: unknown) {
      setProbeResult(null);
      setProbeError(getErrorMessage(err, t('common.unknown_error')));
    } finally {
      setProbeLoading(false);
    }
  };

  const renderField = (field: PluginConfigField) => {
    if (!draft) return null;
    const fieldType = normalizePluginConfigFieldType(field);
    const value = draft.values[field.name];
    const error = draft.errors[field.name];

    if (fieldType === 'boolean') {
      return (
        <div key={field.name} className={styles.fieldRow}>
          <div>
            <div className={styles.fieldName}>{field.name}</div>
            {field.description ? <div className={styles.fieldDesc}>{field.description}</div> : null}
          </div>
          <ToggleSwitch
            checked={value === true}
            onChange={(checked) => setFieldValue(field.name, checked)}
            disabled={savingConfig}
            ariaLabel={field.name}
          />
        </div>
      );
    }

    if (fieldType === 'enum' && field.enumValues.length > 0) {
      return (
        <div key={field.name} className={styles.fieldBlock}>
          <label className={styles.fieldName} htmlFor={`v8-cfg-${field.name}`}>
            {field.name}
          </label>
          {field.description ? <div className={styles.fieldDesc}>{field.description}</div> : null}
          <Select
            value={typeof value === 'string' ? value : ''}
            options={field.enumValues.map((item) => ({ value: item, label: item }))}
            onChange={(next) => setFieldValue(field.name, next)}
            ariaLabel={field.name}
            disabled={savingConfig}
          />
          {error ? <div className={styles.fieldError}>{error}</div> : null}
        </div>
      );
    }

    if (fieldType === 'array' || fieldType === 'object') {
      return (
        <div key={field.name} className={styles.fieldBlock}>
          <label className={styles.fieldName} htmlFor={`v8-cfg-${field.name}`}>
            {field.name}
          </label>
          {field.description ? <div className={styles.fieldDesc}>{field.description}</div> : null}
          <textarea
            id={`v8-cfg-${field.name}`}
            className={styles.textarea}
            value={typeof value === 'string' ? value : ''}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
              setFieldValue(field.name, event.target.value)
            }
            disabled={savingConfig}
            rows={3}
          />
          {error ? <div className={styles.fieldError}>{error}</div> : null}
        </div>
      );
    }

    return (
      <div key={field.name} className={styles.fieldBlock}>
        <Input
          id={`v8-cfg-${field.name}`}
          label={field.name}
          hint={field.description || undefined}
          type={fieldType === 'number' || fieldType === 'integer' ? 'number' : 'text'}
          value={typeof value === 'string' ? value : ''}
          onChange={(event) => setFieldValue(field.name, event.target.value)}
          disabled={savingConfig}
          error={error || undefined}
        />
      </div>
    );
  };

  return (
    <div className={styles.console}>
      <header className={styles.header}>
        <div>
          <Link className={styles.backLink} to="/plugins">
            ← {t('plugin_management.title')}
          </Link>
          <h1 className={styles.title}>{model.title}</h1>
          <p className={styles.subtitle}>
            {model.id}
            {model.runtime.version ? ` · v${model.runtime.version}` : ''}
            {model.runtime.author ? ` · ${model.runtime.author}` : ''}
          </p>
        </div>
        {model.oauth.supported && model.oauth.route ? (
          <Link className={styles.oauthLink} to={model.oauth.route}>
            {t('plugin_management.oauth_connect', {
              defaultValue: `OAuth (${model.oauth.providers.join(', ') || model.oauth.provider || 'oauth'})`,
            })}
          </Link>
        ) : null}
      </header>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          {t('plugin_management.runtime_state', { defaultValue: 'Runtime State' })}
        </h2>
        <dl className={styles.runtimeGrid}>
          <div>
            <dt>{t('plugin_management.configured', { defaultValue: 'Configured' })}</dt>
            <dd>{String(model.runtime.configured)}</dd>
          </div>
          <div>
            <dt>{t('plugin_management.registered', { defaultValue: 'Registered' })}</dt>
            <dd>{String(model.runtime.registered)}</dd>
          </div>
          <div>
            <dt>{t('plugin_management.enabled', { defaultValue: 'Enabled' })}</dt>
            <dd>{String(model.runtime.enabled)}</dd>
          </div>
          <div>
            <dt>{t('plugin_management.effective_enabled', { defaultValue: 'Effective' })}</dt>
            <dd>{String(model.runtime.effectiveEnabled)}</dd>
          </div>
        </dl>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          {t('plugin_management.worker_nodes', { defaultValue: 'Worker Nodes' })}
        </h2>
        <div className={styles.nodeGrid}>
          {model.nodeReports.map((node) => (
            <div key={node.id} className={styles.nodeCard}>
              <div className={styles.nodeHeader}>
                <span className={styles.nodeLabel}>{node.label}</span>
                <span className={styles.nodeStatus} data-status={node.status}>
                  {node.status}
                </span>
              </div>
              <div className={styles.nodeMeta}>
                {node.id} · registered={String(node.registered)} · active={String(node.effectiveEnabled)}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>
          {t('plugin_management.edit_config', { defaultValue: 'Configuration' })}
        </h2>
        {configLoading ? (
          <p className={styles.muted}>{t('common.loading')}</p>
        ) : configError ? (
          <p className={styles.notice} role="alert">
            <IconAlertTriangle size={14} />
            <span>{configError}</span>
          </p>
        ) : draft ? (
          <div className={styles.configForm}>
            <div className={styles.fieldRow}>
              <span className={styles.fieldName}>{t('plugin_management.enabled')}</span>
              <ToggleSwitch
                checked={draft.enabled}
                onChange={(checked) =>
                  setDraft((current) =>
                    current ? { ...current, enabled: checked, enabledTouched: true } : current
                  )
                }
                disabled={savingConfig}
                ariaLabel={t('plugin_management.enabled')}
              />
            </div>
            <Input
              id="v8-cfg-priority"
              label={t('plugin_management.priority', { defaultValue: 'Priority' })}
              type="number"
              value={draft.priority}
              onChange={(event) =>
                setDraft((current) =>
                  current
                    ? {
                        ...current,
                        priority: event.target.value,
                        priorityTouched: true,
                        errors: { ...current.errors, priority: '' },
                      }
                    : current
                )
              }
              disabled={savingConfig}
              error={draft.errors.priority || undefined}
            />
            {model.config.fields.map(renderField)}
            <div className={styles.actions}>
              <Button onClick={() => void handleSaveConfig()} loading={savingConfig} disabled={!connected}>
                {t('common.save', { defaultValue: 'Save' })}
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      {model.quota.supported ? (
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>
            {t('plugin_management.probe_quota', { defaultValue: 'Quota Probe' })}
          </h2>
          <div className={styles.probeRow}>
            <Input
              label="auth_index"
              value={probeAuthIndex}
              onChange={(event) => setProbeAuthIndex(event.target.value)}
              placeholder="auth_index"
              disabled={probeLoading}
            />
            <Button onClick={() => void handleRunProbe()} loading={probeLoading} disabled={!connected}>
              {t('plugin_management.run_quota_probe', { defaultValue: 'Probe Quota' })}
            </Button>
          </div>
          {probeError ? (
            <p className={styles.notice} role="alert">
              <IconAlertTriangle size={14} />
              <span>{probeError}</span>
            </p>
          ) : null}
          {probeResult ? (
            <div className={styles.probeResult}>
              {probeResult.subscription ? (
                <div>
                  <strong>Subscription:</strong>{' '}
                  {probeResult.subscription.tierName || probeResult.subscription.plan || '-'}
                </div>
              ) : null}
              {probeResult.summary.length > 0 ? (
                <ul>
                  {probeResult.summary.map((item) => (
                    <li key={item.key}>
                      {item.label}: {item.value}
                      {item.unit ? ` ${item.unit}` : ''}
                    </li>
                  ))}
                </ul>
              ) : null}
              {probeResult.groups.map((group) => (
                <div key={group.id}>
                  <strong>{group.label}</strong>
                  <ul>
                    {group.buckets.map((bucket) => (
                      <li key={bucket.id}>
                        {bucket.label}: {Math.round(bucket.remainingFraction * 100)}%
                        {bucket.resetTime ? ` (${bucket.resetTime})` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
