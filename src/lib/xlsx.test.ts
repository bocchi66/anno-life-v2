import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { formatExcelSerialDate, isXlsxBuffer, parseXlsxToMatrix } from "./xlsx";

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i]!;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function buildTestZipBuffer(
  files: Array<{ name: string; content: string | Buffer; method?: 0 | 8; flags?: number }>,
): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const raw = typeof file.content === "string" ? Buffer.from(file.content, "utf8") : file.content;
    const method = file.method ?? 8;
    const flags = file.flags ?? 0;
    const compressed = method === 8 ? deflateRawSync(raw) : raw;
    const crc = crc32(raw);

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(flags, 6);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compressed.length, 18);
    lfh.writeUInt32LE(raw.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);

    localParts.push(lfh, nameBuf, compressed);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(flags, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(compressed.length, 20);
    cdh.writeUInt32LE(raw.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);

    cdParts.push(cdh, nameBuf);
    offset += 30 + nameBuf.length + compressed.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

describe("xlsx parser", () => {
  it("formats Excel serial dates accurately including post-1900 leap-year adjustment", () => {
    // 2026-12-26 12:30:00 in Excel serial days (serial day 46382 = 2026-12-26)
    const serial = 46382 + 12.5 / 24;
    expect(formatExcelSerialDate(serial)).toBe("2026-12-26 12:30:00");
  });

  it("parses compressed XLSX with sharedStrings, inlineStr, sparse cells, entities, and date styles", () => {
    const workbookXml = `<?xml version="1.0" encoding="UTF-8"?>
      <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets><sheet name="微信支付账单" sheetId="1" r:id="rId1"/></sheets>
      </workbook>`;
    const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet1.xml"/>
      </Relationships>`;
    const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8"?>
      <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="3" uniqueCount="3">
        <si><t>交易时间</t></si>
        <si><r><t>商户</t></r><r><t> &amp; 消费</t></r></si>
        <si><t>¥35.50</t></si>
      </sst>`;
    const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
      <styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <numFmts count="1">
          <numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/>
        </numFmts>
        <cellXfs count="2">
          <xf numFmtId="0"/>
          <xf numFmtId="164"/>
        </cellXfs>
      </styleSheet>`;
    const sheetXml = `<?xml version="1.0" encoding="UTF-8"?>
      <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
        <sheetData>
          <row r="1">
            <c r="A1" t="s"><v>0</v></c>
            <c r="C1" t="inlineStr"><is><t>金额(元)</t></is></c>
          </row>
          <row r="2">
            <c r="A2" s="1"><v>46382.520833333336</v></c>
            <c r="B2" t="s"><v>1</v></c>
            <c r="C2" t="s"><v>2</v></c>
          </row>
        </sheetData>
      </worksheet>`;

    const buf = buildTestZipBuffer([
      { name: "xl/workbook.xml", content: workbookXml, method: 8 },
      { name: "xl/_rels/workbook.xml.rels", content: relsXml, method: 0 },
      { name: "xl/sharedStrings.xml", content: sharedStringsXml, method: 8 },
      { name: "xl/styles.xml", content: stylesXml, method: 8 },
      { name: "xl/worksheets/sheet1.xml", content: sheetXml, method: 8 },
    ]);

    expect(isXlsxBuffer(buf, "bill.xlsx")).toBe(true);
    expect(parseXlsxToMatrix(buf)).toEqual([
      ["交易时间", "", "金额(元)"],
      ["2026-12-26 12:30:00", "商户 & 消费", "¥35.50"],
    ]);
  });

  it("rejects encrypted ZIP archives and legacy binary .xls files with clear Chinese messages", () => {
    const encryptedZip = buildTestZipBuffer([
      { name: "bill.xlsx", content: "secret", flags: 0x1, method: 0 },
    ]);
    expect(() => parseXlsxToMatrix(encryptedZip)).toThrow(/加密压缩文件/);

    const legacyXls = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(() => parseXlsxToMatrix(legacyXls)).toThrow(/旧版 \.xls/);
  });
});
