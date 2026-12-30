import { useCallback, useEffect, useState } from 'react';
import { formatBytes } from '@oradraw/core';
import { useI18n, type I18nKey } from '../i18n';
import { Icon } from './Icon';
import { useToast } from './Toast';
import {
  OPTIONAL_MODELS,
  clearModelCaches,
  fetchOptionalManifest,
  isBuiltinModelCached,
  isOptionalModelCached,
  manifestModel,
  type BuiltinModelId,
  type OptionalManifest,
  type OptionalModelId,
} from '../lib/optional';

const BUILTIN_MODELS: { id: BuiltinModelId; bytes: number; nameKey: I18nKey; useKey: I18nKey }[] = [
  { id: 'ormbg', bytes: 44_315_205, nameKey: 'model.ormbg.name', useKey: 'model.ormbg.use' },
  { id: 'modnet', bytes: 6_632_188, nameKey: 'model.modnet.name', useKey: 'model.modnet.use' },
  { id: 'swin', bytes: 7_082_844, nameKey: 'model.swin.name', useKey: 'model.swin.use' },
];

type ModelState = 'builtin' | 'installed' | 'cached' | 'missing';

interface ModelRow {
  id: string;
  name: string;
  use: string;
  size: string;
  state: ModelState;
}

/** 桌面端首页「本地模型管理」面板：查看内置 / 可选模型状态、刷新并清理本地缓存。 */
export default function DesktopModelManager({ onManage }: { onManage: () => void }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [manifest, setManifest] = useState<OptionalManifest | null>(null);
  const [cachedOptional, setCachedOptional] = useState<Partial<Record<OptionalModelId, boolean>>>({});
  const [cachedBuiltin, setCachedBuiltin] = useState<Partial<Record<BuiltinModelId, boolean>>>({});
  const [clearing, setClearing] = useState(false);

  const refresh = useCallback(async (force = false) => {
    const next = await fetchOptionalManifest(force);
    setManifest(next);
    const optionalEntries = await Promise.all(
      OPTIONAL_MODELS.map(async (def) => [def.id, await isOptionalModelCached(def.id)] as const),
    );
    setCachedOptional(Object.fromEntries(optionalEntries) as Partial<Record<OptionalModelId, boolean>>);
    const builtinEntries = await Promise.all(
      BUILTIN_MODELS.map(async (def) => [def.id, await isBuiltinModelCached(def.id)] as const),
    );
    setCachedBuiltin(Object.fromEntries(builtinEntries) as Partial<Record<BuiltinModelId, boolean>>);
  }, []);

  useEffect(() => {
    void refresh(false);
  }, [refresh]);

  const builtinRows: ModelRow[] = BUILTIN_MODELS.map((def) => ({
    id: def.id,
    name: t(def.nameKey),
    use: t(def.useKey),
    size: formatBytes(def.bytes),
    state: 'builtin',
  }));

  const optionalRows: ModelRow[] = OPTIONAL_MODELS.map((def) => {
    const entry = manifestModel(manifest, def.id);
    const installed = Boolean(entry?.files?.some((file) => file.path === `${def.dir}/${def.file}`));
    const cached = Boolean(cachedOptional[def.id]);
    const bytes = entry ? entry.files.reduce((sum, file) => sum + file.size, 0) : def.approxBytes;
    return {
      id: def.id,
      name: lang === 'zh' ? def.zh : def.en,
      use: lang === 'zh' ? def.useZh : def.useEn,
      size: formatBytes(bytes),
      state: installed ? (cached ? 'cached' : 'installed') : 'missing',
    };
  });

  const rows = [...builtinRows, ...optionalRows];
  const ready = builtinRows.length + optionalRows.filter((row) => row.state !== 'missing').length;
  const anyCached =
    optionalRows.some((row) => row.state === 'cached') || Object.values(cachedBuiltin).some(Boolean);

  const stateLabel = (state: ModelState) => {
    if (state === 'builtin') return t('home.modelsBuiltin');
    if (state === 'cached') return t('home.modelsCached');
    if (state === 'installed') return t('home.modelsInstalled');
    return t('home.modelsMissing');
  };

  const clearCache = async () => {
    if (clearing) return;
    setClearing(true);
    try {
      const removed = await clearModelCaches();
      toast.push(removed > 0 ? t('home.modelsCleared') : t('home.modelsNothing'), removed > 0 ? 'ok' : 'info');
      await refresh(false);
    } finally {
      setClearing(false);
    }
  };

  return (
    <section className="bench-card bench-dark b-local desktop-models" aria-label={t('home.modelsTitle')}>
      <div className="desktop-models-head">
        <span className="desktop-models-mark" aria-hidden="true" />
        <h2>{t('home.modelsTitle')}</h2>
        <span className="desktop-models-ready">{t('home.modelsReady', { ready, total: rows.length })}</span>
        <button
          type="button"
          className="desktop-models-refresh"
          onClick={() => void refresh(true)}
          title={t('home.modelsRefresh')}
          aria-label={t('home.modelsRefresh')}
        >
          <Icon name="refresh" size={13} />
        </button>
      </div>

      <ul className="desktop-models-list">
        {rows.map((row) => (
          <li key={row.id} className="desktop-model-row">
            <span className={`desktop-model-dot is-${row.state}`} aria-hidden="true" />
            <div className="desktop-model-info">
              <b>{row.name}</b>
              <span>{row.use}</span>
            </div>
            <div className="desktop-model-meta">
              <span className="desktop-model-size mono">{row.size}</span>
              <span className={`desktop-model-state is-${row.state}`}>{stateLabel(row.state)}</span>
            </div>
          </li>
        ))}
      </ul>

      <div className="desktop-models-foot">
        <button type="button" className="desktop-models-link" onClick={onManage}>
          {t('home.modelsManage')}
          <Icon name="arrowRight" size={13} />
        </button>
        <button
          type="button"
          className="desktop-models-clear"
          disabled={clearing || !anyCached}
          onClick={() => void clearCache()}
        >
          <Icon name="trash" size={13} />
          {t('home.modelsClear')}
        </button>
      </div>
    </section>
  );
}
