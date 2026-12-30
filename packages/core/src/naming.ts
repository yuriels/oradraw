import { baseNameOf } from './format';

/* ============================================================
   输出文件命名模板（纯函数，可供队列 / ZIP 打包 / 测试复用）
   ============================================================ */

export const NAME_TEMPLATE_TOKENS = ['name', 'index', 'date', 'tool', 'suffix', 'part'] as const;

export interface OutputNameTokens {
  /** 输入文件名（可含扩展名） */
  originalName: string;
  /** 工具生成的默认输出文件名（含扩展名） */
  outputName: string;
  /** 队列序号（从 1 开始），对应 {index} */
  index: number;
  /** 用于 {date} 的日期，默认当前时间 */
  date?: Date;
  /** 多文件输出时当前分片序号（从 1 开始），对应 {part} */
  part?: number;
  /** 多文件输出的总分片数；未使用 {part} 时会自动追加分片序号 */
  totalParts?: number;
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** 本地日期 YYYYMMDD。 */
export function formatBatchDate(date: Date = new Date()): string {
  return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`;
}

/** 清理文件名片段：替换非法字符、去除首尾空白与结尾的点，空结果回退 image。 */
export function sanitizeFileBase(input: string): string {
  const cleaned = input
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 120)
    .trim();
  return cleaned || 'image';
}

function splitExtension(name: string): { base: string; ext: string } {
  const match = name.match(/\.([A-Za-z0-9]{1,8})$/);
  if (!match) return { base: name, ext: '' };
  return { base: name.slice(0, -match[0].length), ext: match[0] };
}

/**
 * 按模板生成输出文件名：
 *  - 空模板：保持工具默认输出名不变
 *  - {name} 输入文件名（不含扩展名）
 *  - {index} 队列序号（两位补零）
 *  - {date} 本地日期 YYYYMMDD
 *  - {tool} 工具输出后缀去掉下划线（如 _pixel → pixel）
 *  - {suffix} 工具输出后缀原文（如 _pixel）
 *  - {part} 多文件输出的分片序号（两位补零；单文件为空）
 * 多文件输出且模板未包含 {part} 时自动追加 `_01`、`_02`…
 */
export function buildOutputFileName(template: string, tokens: OutputNameTokens): string {
  if (!template || !template.trim()) return tokens.outputName;
  const originalBase = baseNameOf(tokens.originalName).replace(/\.[^.]+$/, '') || 'image';
  const { base: outputBase, ext } = splitExtension(tokens.outputName);
  const suffix = outputBase.startsWith(originalBase) ? outputBase.slice(originalBase.length) : '';
  const tool = suffix.replace(/^_+/, '') || suffix;
  const indexStr = pad2(Math.max(1, Math.round(tokens.index)));
  const partStr = tokens.part ? pad2(Math.max(1, Math.round(tokens.part))) : '';
  const hasPartToken = /\{part\}/i.test(template);
  let replaced = template
    .replace(/\{name\}/gi, originalBase)
    .replace(/\{index\}/gi, indexStr)
    .replace(/\{date\}/gi, formatBatchDate(tokens.date ?? new Date()))
    .replace(/\{suffix\}/gi, suffix)
    .replace(/\{tool\}/gi, tool)
    .replace(/\{part\}/gi, partStr);
  if (tokens.part && tokens.totalParts && tokens.totalParts > 1 && !hasPartToken) {
    replaced = `${replaced}_${partStr}`;
  }
  return `${sanitizeFileBase(replaced)}${ext}`;
}

/**
 * 批处理输出防重名：传入已使用的文件名集合（大小写不敏感），返回不冲突的文件名并登记。
 * 冲突时在扩展名前追加 `-2`、`-3`…
 */
export function uniqueOutputName(name: string, usedLower: Set<string>): string {
  const { base, ext } = splitExtension(name);
  let candidate = name;
  let counter = 2;
  while (usedLower.has(candidate.toLowerCase())) {
    candidate = `${base}-${counter}${ext}`;
    counter += 1;
  }
  usedLower.add(candidate.toLowerCase());
  return candidate;
}
