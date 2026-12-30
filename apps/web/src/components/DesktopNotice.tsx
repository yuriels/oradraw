import { useEffect, useState } from 'react';
import { useI18n } from '../i18n';
import { getDesktopBridge, getUpdateSource, type DesktopUpdateInfo } from '../lib/desktop';

/** 桌面端首页通知栏：有可用更新时展示更新公告，否则展示开源致谢与许可入口。 */
export default function DesktopNotice({ onOpenLicense }: { onOpenLicense: () => void }) {
  const { t } = useI18n();
  const [update, setUpdate] = useState<DesktopUpdateInfo | null>(null);

  useEffect(() => {
    let alive = true;
    const bridge = getDesktopBridge();
    if (!bridge?.checkUpdate) return;
    const source = getUpdateSource();
    bridge
      .checkUpdate(source ? { source } : undefined)
      .then((info) => {
        if (alive && info?.hasUpdate) setUpdate(info);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const hasUpdate = Boolean(update?.hasUpdate);
  const updateUrl = update?.url;

  return (
    <div
      className={`b-marquee bench-marquee desktop-notice ${hasUpdate ? 'is-update' : ''}`}
      data-kind={hasUpdate ? 'update' : 'fallback'}
      role="status"
      aria-live="polite"
    >
      <span className="desktop-notice-dot" aria-hidden="true" />
      <span className="desktop-notice-text">
        {hasUpdate ? (
          <>
            <strong>{t('home.updateAvailable', { v: update?.latestVersion ?? '' })}</strong>
            {update?.announcement ? <span> · {update.announcement}</span> : null}
          </>
        ) : (
          t('home.desktopLicenseNote')
        )}
      </span>
      {hasUpdate ? (
        updateUrl ? (
          <button
            type="button"
            className="desktop-notice-action"
            onClick={() => window.open(updateUrl, '_blank', 'noopener')}
          >
            {t('home.updateAction')}
          </button>
        ) : null
      ) : (
        <button type="button" className="desktop-notice-action" onClick={onOpenLicense}>
          {t('home.licenseLink')}
        </button>
      )}
    </div>
  );
}
