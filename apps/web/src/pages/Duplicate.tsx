import { useEffect, useRef, useState } from 'react';
import { dHashCanvas, decodeToCanvas, findSimilarGroups, formatBytes, hammingDistanceHex } from '@oradraw/core';
import { ToolPage, ParamsSection } from '../components/ToolPage';
import { Note, SliderRow } from '../components/Fields';
import { FileQueue } from '../components/FileQueue';
import { StageError, StageEmpty } from '../components/Stage';
import { Icon } from '../components/Icon';
import { useImageQueue } from '../lib/useImageQueue';
import { useEnsurePreview } from '../lib/useEnsurePreview';
import { downloadBlob } from '../lib/download';
import { useI18n } from '../i18n';
import { TOOL_MAP } from '../tools';
import { usePersistedState } from '../lib/memory';

interface ScanGroup {
  name: string;
  hash: string;
  maxDistance: number;
  members: { index: number; name: string; url: string; size: number; hash: string; distance: number }[];
}

interface ScanResult {
  scanned: number;
  threshold: number;
  groups: ScanGroup[];
  hashes: { index: number; name: string; hash: string }[];
}

export default function DuplicatePage({ initialFiles }: { initialFiles?: File[] }) {
  const { t } = useI18n();
  const [threshold, setThreshold] = usePersistedState('duplicate.threshold', 8);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResult | null>(null);

  const queue = useImageQueue({ initialFiles });
  useEnsurePreview(queue);

  const itemsRef = useRef(queue.items);
  itemsRef.current = queue.items;
  const itemsKey = queue.items.map((item) => item.id).join('|');
  useEffect(() => {
    setResult(null);
    setError(null);
  }, [itemsKey]);

  const scan = async () => {
    if (busy) return;
    const items = queue.items;
    if (items.length < 2) {
      setError(t('duplicate.needTwo'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const hashes: string[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const canvas = await decodeToCanvas(item.file, item.name);
        hashes.push(dHashCanvas(canvas));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      const rawGroups = findSimilarGroups(hashes, threshold);
      const groups: ScanGroup[] = rawGroups.map((group, gi) => {
        const lead = group.members[0];
        return {
          name: t('duplicate.groupName', { n: gi + 1 }),
          hash: hashes[lead],
          maxDistance: group.maxDistance,
          members: group.members.map((index) => {
            const item = items[index];
            return {
              index,
              name: item.name,
              url: item.previewUrl ?? item.url,
              size: item.size,
              hash: hashes[index],
              distance: hammingDistanceHex(hashes[index], hashes[lead]),
            };
          }),
        };
      });
      setResult({
        scanned: items.length,
        threshold,
        groups,
        hashes: items.map((item, index) => ({ index, name: item.name, hash: hashes[index] })),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const exportReport = () => {
    if (!result) return;
    const payload = {
      tool: 'oradraw-duplicate',
      threshold: result.threshold,
      scanned: result.scanned,
      groups: result.groups.map((group) => ({
        maxDistance: group.maxDistance,
        members: group.members.map((member) => ({ name: member.name, hash: member.hash, distance: member.distance })),
      })),
      hashes: result.hashes,
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'oradraw-duplicates.json');
  };

  const params = (
    <ParamsSection title={t('duplicate.scan')}>
      <SliderRow
        label={t('duplicate.threshold')}
        value={threshold}
        min={0}
        max={24}
        onChange={(value) => {
          setThreshold(value);
          setResult(null);
          setError(null);
        }}
        display={`≤ ${threshold}`}
      />
      <button type="button" className="btn btn-primary btn-block" disabled={queue.items.length < 2 || busy} onClick={() => void scan()}>
        {busy ? <span className="spinner" aria-hidden="true" /> : <Icon name="duplicate" size={16} />}
        {busy ? t('duplicate.working') : t('duplicate.action', { n: queue.items.length })}
      </button>
      <Note>{t('duplicate.note')}</Note>
      <p className="field-hint">{t('duplicate.thresholdHint')}</p>
    </ParamsSection>
  );

  const stage = (
    <div className="stage">
      {queue.items.length === 0 ? (
        <StageEmpty onFiles={queue.addFiles} />
      ) : (
        <>
          {result ? (
            <>
              <div className="dup-summary">
                <span className="mono">
                  {result.groups.length > 0
                    ? t('duplicate.summaryFound', { n: result.scanned, g: result.groups.length })
                    : t('duplicate.summaryNone', { n: result.scanned })}
                </span>
                {result.groups.length > 0 ? (
                  <button type="button" className="btn btn-outline btn-sm" onClick={exportReport}>
                    <Icon name="download" size={14} />
                    {t('duplicate.export')}
                  </button>
                ) : null}
              </div>
              {result.groups.length > 0 ? (
                <div className="dup-groups">
                  {result.groups.map((group, gi) => (
                    <section key={`${group.hash}-${gi}`} className="dup-group">
                      <header className="dup-group-head">
                        <strong>{t('duplicate.groupName', { n: gi + 1 })}</strong>
                        <span className="mono tag tag-ghost">{t('duplicate.groupMeta', { n: group.members.length, d: group.maxDistance })}</span>
                      </header>
                      <div className="dup-members">
                        {group.members.map((member) => (
                          <figure key={`${member.index}-${member.name}`} className="dup-member">
                            <img src={member.url} alt={member.name} draggable={false} />
                            <figcaption>
                              <span className="mono dup-name" title={member.name}>
                                {member.name}
                              </span>
                              <span className="mono dup-meta">
                                {formatBytes(member.size)} · {t('duplicate.distance', { d: member.distance })}
                              </span>
                              <span className="mono dup-meta">{member.hash}</span>
                            </figcaption>
                          </figure>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="collage-placeholder">
                  <Icon name="check" size={32} />
                  <p>{t('duplicate.noneHint')}</p>
                </div>
              )}
            </>
          ) : (
            <div className="collage-placeholder">
              {busy ? (
                <div className="stage-busy is-inline">
                  <span className="spinner spinner-lg" aria-hidden="true" />
                  <span>{t('duplicate.working')}</span>
                </div>
              ) : (
                <>
                  <Icon name="duplicate" size={32} />
                  <p>{t('duplicate.hint')}</p>
                  <div className="collage-strip">
                    {queue.items.slice(0, 12).map((item, index) => (
                      <figure key={item.id} className="collage-strip-item">
                        <img src={item.previewUrl ?? item.url} alt={item.name} draggable={false} />
                        <figcaption className="mono">{String(index + 1).padStart(2, '0')}</figcaption>
                      </figure>
                    ))}
                  </div>
                  {queue.items.length > 12 ? <span className="mono">+{queue.items.length - 12}</span> : null}
                </>
              )}
            </div>
          )}
          {error ? <StageError message={error} /> : null}
        </>
      )}
    </div>
  );

  return (
    <ToolPage
      tool={TOOL_MAP.duplicate}
      params={params}
      stage={stage}
      livePreview={false}
      queue={<FileQueue queue={queue} mode="select" />}
    />
  );
}
