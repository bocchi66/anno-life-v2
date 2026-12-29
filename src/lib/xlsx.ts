import { inflateRawSync } from "node:zlib";

const MAX_ZIP_ENTRIES = 200;
const MAX_UNCOMPRESSED_BYTES = 32 * 1024 * 1024;
const EOCD_SIGNATURE = 0x06054b50;
const CD_SIGNATURE = 0x02014b50;
const LFH_SIGNATURE = 0x04034b50;

const BUILTIN_DATE_NUM_FMT_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51,
  52, 53, 54, 55, 56, 57, 58,
]);

interface ZipEntry {
  name: string;
  flags: number;
  compressionMethod: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

/**
 * Checks whether an uploaded file looks like an OOXML `.xlsx` archive.
 */
export function isXlsxBuffer(buffer: Buffer, fileName?: string): boolean {
  if (fileName && /\.xlsx$/i.test(fileName.trim())) {
    return true;
  }
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

function isLegacyXlsBuffer(buffer: Buffer): boolean {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0xd0 &&
    buffer[1] === 0xcf &&
    buffer[2] === 0x11 &&
    buffer[3] === 0xe0
  );
}

function findEocdOffset(buffer: Buffer): number {
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      const commentLen = buffer.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buffer.length) {
        return i;
      }
    }
  }
  return -1;
}

function readZipEntries(buffer: Buffer): Map<string, ZipEntry> {
  const eocdOffset = findEocdOffset(buffer);
  if (eocdOffset === -1) {
    throw new Error("无效的 .xlsx 文件：未找到 ZIP 目录索引");
  }

  const entryCount = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (entryCount > MAX_ZIP_ENTRIES) {
    throw new Error("XLSX 文件包含过多条目，已拒绝解析");
  }
  if (cdOffset + cdSize > buffer.length) {
    throw new Error("无效的 .xlsx 文件：ZIP 目录越界");
  }

  const entries = new Map<string, ZipEntry>();
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < entryCount; i += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== CD_SIGNATURE) {
      throw new Error("无效的 .xlsx 文件：ZIP 中央目录损坏");
    }

    const flags = buffer.readUInt16LE(cursor + 8);
    if ((flags & 0x1) !== 0) {
      throw new Error("暂不支持加密压缩文件，请先解压密码包后再上传内部的 .xlsx 文件");
    }

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const nameEnd = cursor + 46 + nameLen;
    if (nameEnd + extraLen + commentLen > buffer.length) {
      throw new Error("无效的 .xlsx 文件：条目长度异常");
    }

    const rawName = buffer.toString("utf8", cursor + 46, nameEnd);
    const name = rawName.replace(/^\/+/, "");

    if (uncompressedSize > MAX_UNCOMPRESSED_BYTES) {
      throw new Error("XLSX 单表体积超过 32MB 上限");
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES * 2) {
      throw new Error("XLSX 解压体积超过安全上限");
    }

    entries.set(name, {
      name,
      flags,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });

    cursor = nameEnd + extraLen + commentLen;
  }

  return entries;
}

function extractEntryText(buffer: Buffer, entry: ZipEntry): string {
  const offset = entry.localHeaderOffset;
  if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== LFH_SIGNATURE) {
    throw new Error(`无效的 .xlsx 文件：无法定位条目 ${entry.name}`);
  }

  const nameLen = buffer.readUInt16LE(offset + 26);
  const extraLen = buffer.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buffer.length) {
    throw new Error(`无效的 .xlsx 文件：条目 ${entry.name} 数据越界`);
  }

  const slice = buffer.subarray(dataStart, dataEnd);
  let out: Buffer;
  if (entry.compressionMethod === 0) {
    out = slice;
  } else if (entry.compressionMethod === 8) {
    out = inflateRawSync(slice, { maxOutputLength: MAX_UNCOMPRESSED_BYTES });
  } else {
    throw new Error(`不支持的 XLSX 压缩方式 (${entry.compressionMethod})`);
  }

  return out.toString("utf8");
}

function decodeXmlEntities(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(
    /&(#x[0-9a-fA-F]+|#[0-9]+|amp|lt|gt|quot|apos);/g,
    (_m, entity: string) => {
      switch (entity) {
        case "amp":
          return "&";
        case "lt":
          return "<";
        case "gt":
          return ">";
        case "quot":
          return '"';
        case "apos":
          return "'";
        default: {
          const code = entity.startsWith("#x")
            ? Number.parseInt(entity.slice(2), 16)
            : Number.parseInt(entity.slice(1), 10);
          return Number.isFinite(code) ? String.fromCodePoint(code) : "";
        }
      }
    },
  );
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    attrs[m[1]!] = decodeXmlEntities(m[2]!);
  }
  return attrs;
}

function extractInlineText(xmlFragment: string): string {
  const tRe = /<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g;
  let out = "";
  let m: RegExpExecArray | null;
  while ((m = tRe.exec(xmlFragment)) !== null) {
    out += decodeXmlEntities(m[1]!);
  }
  return out;
}

function parseSharedStrings(xml: string): string[] {
  const items: string[] = [];
  const siRe = /<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g;
  let m: RegExpExecArray | null;
  while ((m = siRe.exec(xml)) !== null) {
    items.push(extractInlineText(m[1]!));
  }
  return items;
}

function isCustomDateFormatCode(formatCode: string): boolean {
  const stripped = formatCode
    .replace(/"[^"]*"/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .toLowerCase();
  return /(yy|yyyy|mm|dd|hh)/.test(stripped) && !/^[0#.,%e+-]+$/.test(stripped);
}

function parseDateStyleIndices(stylesXml: string): Set<number> {
  const customDateFmtIds = new Set<number>();
  const numFmtRe = /<(?:\w+:)?numFmt\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = numFmtRe.exec(stylesXml)) !== null) {
    const attrs = parseAttributes(m[1] ?? "");
    const id = Number(attrs.numFmtId);
    const code = attrs.formatCode ?? "";
    if (Number.isFinite(id) && isCustomDateFormatCode(code)) {
      customDateFmtIds.add(id);
    }
  }

  const dateStyleIndices = new Set<number>();
  const cellXfsMatch = /<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(
    stylesXml,
  );
  if (!cellXfsMatch) return dateStyleIndices;

  const xfRe = /<(?:\w+:)?xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/(?:\w+:)?xf>)/g;
  let idx = 0;
  while ((m = xfRe.exec(cellXfsMatch[1]!)) !== null) {
    const attrs = parseAttributes(m[1] ?? "");
    const numFmtId = Number(attrs.numFmtId);
    if (
      Number.isFinite(numFmtId) &&
      (BUILTIN_DATE_NUM_FMT_IDS.has(numFmtId) || customDateFmtIds.has(numFmtId))
    ) {
      dateStyleIndices.add(idx);
    }
    idx += 1;
  }

  return dateStyleIndices;
}

function resolveFirstSheetPath(entries: Map<string, ZipEntry>, buffer: Buffer): string {
  const wbEntry = entries.get("xl/workbook.xml");
  const relsEntry = entries.get("xl/_rels/workbook.xml.rels");

  if (wbEntry && relsEntry) {
    const wbXml = extractEntryText(buffer, wbEntry);
    const relsXml = extractEntryText(buffer, relsEntry);

    const sheetMatch = /<(?:\w+:)?sheet\b([^>]*)\/?>/.exec(wbXml);
    const rId = sheetMatch
      ? (parseAttributes(sheetMatch[1] ?? "")["r:id"] ??
        parseAttributes(sheetMatch[1] ?? "").id)
      : undefined;

    if (rId) {
      const relRe = /<(?:\w+:)?Relationship\b([^>]*)\/?>/g;
      let m: RegExpExecArray | null;
      while ((m = relRe.exec(relsXml)) !== null) {
        const attrs = parseAttributes(m[1] ?? "");
        if (attrs.Id === rId && attrs.Target) {
          const cleanTarget = attrs.Target.replace(/^\/+/, "");
          const normalized = cleanTarget.startsWith("xl/")
            ? cleanTarget
            : `xl/${cleanTarget.replace(/^\.\//, "")}`;
          if (entries.has(normalized)) return normalized;
        }
      }
    }
  }

  if (entries.has("xl/worksheets/sheet1.xml")) {
    return "xl/worksheets/sheet1.xml";
  }

  for (const name of entries.keys()) {
    if (/^xl\/worksheets\/sheet\d+\.xml$/i.test(name)) {
      return name;
    }
  }

  throw new Error("未能在 .xlsx 文件中找到工作表内容");
}

function colRefToIndex(ref: string): number {
  const m = /^([A-Za-z]+)/.exec(ref.trim());
  if (!m) return -1;
  const letters = m[1]!.toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i += 1) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return col - 1;
}

/**
 * Converts an Excel 1900-epoch serial date into `YYYY-MM-DD HH:mm:ss`.
 */
export function formatExcelSerialDate(serial: number): string {
  const wholeDays = Math.floor(serial);
  const adjustedDays = wholeDays >= 60 ? wholeDays - 1 : wholeDays;
  const fraction = serial - wholeDays;
  const totalSeconds = Math.round(fraction * 86400);
  const dayOverflow = Math.floor(totalSeconds / 86400);
  const daySeconds = totalSeconds - dayOverflow * 86400;

  const baseMs = Date.UTC(1899, 11, 31) + (adjustedDays + dayOverflow) * 86400 * 1000;
  const dt = new Date(baseMs);
  const pad2 = (n: number) => String(n).padStart(2, "0");

  const ymd = `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
  const hh = Math.floor(daySeconds / 3600);
  const mm = Math.floor((daySeconds % 3600) / 60);
  const ss = daySeconds % 60;
  return `${ymd} ${pad2(hh)}:${pad2(mm)}:${pad2(ss)}`;
}

function parseWorksheetMatrix(
  sheetXml: string,
  sharedStrings: string[],
  dateStyleIndices: Set<number>,
): string[][] {
  const matrix: string[][] = [];
  const rowRe = /<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g;
  const cellRe = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(sheetXml)) !== null) {
    const rowBody = rowMatch[1] ?? "";
    const rowValues: string[] = [];
    let autoCol = 0;

    cellRe.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowBody)) !== null) {
      const attrs = parseAttributes(cellMatch[1] ?? "");
      const body = cellMatch[2] ?? "";

      const explicitCol = attrs.r ? colRefToIndex(attrs.r) : -1;
      const colIdx = explicitCol >= 0 ? explicitCol : autoCol;
      autoCol = colIdx + 1;

      while (rowValues.length <= colIdx) {
        rowValues.push("");
      }

      const cellType = attrs.t ?? "";
      let value = "";

      if (cellType === "inlineStr") {
        value = extractInlineText(body);
      } else {
        const vMatch = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body);
        const rawV = vMatch ? decodeXmlEntities(vMatch[1]!) : "";

        if (cellType === "s") {
          const strIdx = Number.parseInt(rawV, 10);
          value = Number.isFinite(strIdx) ? (sharedStrings[strIdx] ?? "") : "";
        } else if (cellType === "str" || cellType === "e") {
          value = rawV;
        } else if (cellType === "b") {
          value = rawV === "1" ? "TRUE" : "FALSE";
        } else if (rawV !== "") {
          const styleIdx = attrs.s ? Number.parseInt(attrs.s, 10) : -1;
          const num = Number(rawV);
          if (
            styleIdx >= 0 &&
            dateStyleIndices.has(styleIdx) &&
            Number.isFinite(num) &&
            num > 1 &&
            num < 2958466
          ) {
            value = formatExcelSerialDate(num);
          } else {
            value = rawV;
          }
        }
      }

      rowValues[colIdx] = value;
    }

    if (rowValues.some((cell) => cell.trim() !== "")) {
      matrix.push(rowValues);
    }
  }

  return matrix;
}

/**
 * Parses the first worksheet of an OOXML `.xlsx` file into a 2D string matrix
 * without external ZIP dependencies.
 */
export function parseXlsxToMatrix(buffer: Buffer): string[][] {
  if (isLegacyXlsBuffer(buffer)) {
    throw new Error("暂不支持旧版 .xls 格式，请另存为 .xlsx 或 .csv 后上传");
  }
  if (!isXlsxBuffer(buffer)) {
    throw new Error("文件不是有效的 .xlsx 表格，请确认是否为标准 Excel (.xlsx) 文件");
  }

  const entries = readZipEntries(buffer);
  const sharedEntry = entries.get("xl/sharedStrings.xml");
  const sharedStrings = sharedEntry
    ? parseSharedStrings(extractEntryText(buffer, sharedEntry))
    : [];

  const stylesEntry = entries.get("xl/styles.xml");
  const dateStyleIndices = stylesEntry
    ? parseDateStyleIndices(extractEntryText(buffer, stylesEntry))
    : new Set<number>();

  const sheetPath = resolveFirstSheetPath(entries, buffer);
  const sheetEntry = entries.get(sheetPath);
  if (!sheetEntry) {
    throw new Error("无法读取 .xlsx 工作表 XML");
  }

  return parseWorksheetMatrix(
    extractEntryText(buffer, sheetEntry),
    sharedStrings,
    dateStyleIndices,
  );
}
