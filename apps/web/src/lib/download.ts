import { getDesktopBridge } from './desktop';

export { isDesktopApp } from './desktop';

export async function downloadBlob(blob: Blob, name: string): Promise<void> {
  const bridge = getDesktopBridge();
  if (bridge?.saveFile) {
    try {
      const data = new Uint8Array(await blob.arrayBuffer());
      const result = await bridge.saveFile(name, data);
      if (!result?.ok && !result?.canceled) console.error('保存文件失败', result?.error ?? 'unknown error');
    } catch (err) {
      console.error('保存文件失败', err);
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 继续尝试回退方案
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** 把图片 Blob 读取为 dataURL（用于抽帧/预览等场景）。 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('读取失败'));
    reader.readAsDataURL(blob);
  });
}
