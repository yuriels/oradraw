/**
 * 首页拖入的图片暂存在这里，跳转到工具页后由队列消费一次。
 */
let pending: File[] | null = null;

export function setHandoff(files: File[]): void {
  pending = files.length > 0 ? files : null;
}

export function peekHandoff(): File[] | null {
  return pending;
}

export function takeHandoff(): File[] {
  const files = pending ?? [];
  pending = null;
  return files;
}

export function isImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|avif|gif|bmp|ico|svg|heic|heif)$/i.test(file.name);
}

export function filterImageFiles(list: FileList | File[] | null | undefined): File[] {
  if (!list) return [];
  return Array.from(list).filter(isImageFile);
}
