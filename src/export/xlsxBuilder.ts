import ExcelJS from 'exceljs';

export interface XlsxColorObj {
  hex: string;
  docx?: string;
}

export interface XlsxThemePayload {
  isDark?: boolean;
  pageBg: XlsxColorObj;
  sheetBg: XlsxColorObj;
  ink: XlsxColorObj;
  mut: XlsxColorObj;
  ln: XlsxColorObj;
  p: XlsxColorObj;
  headBg: XlsxColorObj;
  headFg: XlsxColorObj;
  headSub?: XlsxColorObj;
  kpiBg: XlsxColorObj;
  zebraBg: XlsxColorObj;
  totBg: XlsxColorObj;
  ok: XlsxColorObj;
  wa: XlsxColorObj;
  no: XlsxColorObj;
  okBg: XlsxColorObj;
  waBg: XlsxColorObj;
  noBg: XlsxColorObj;
  bodyPrimary?: string;
  headPrimary?: string;
  docxBodyFont?: string;
  docxHeadFont?: string;
  fontScale?: number;
  baseWeight?: number;
}

export interface XlsxCellTone {
  kind: 'ok' | 'wa' | 'no';
  fg: XlsxColorObj;
  bg?: XlsxColorObj | null;
  bold?: boolean;
}

export interface XlsxColumnPayload {
  origIdx: number;
  label: string;
  align: 'left' | 'center' | 'right';
}

export interface XlsxTotalCellPayload {
  raw: string | number;
  text: string;
  isLabel?: boolean;
}

export interface XlsxKpiPayload {
  label: string;
  value: string;
}

export interface XlsxSheetPayload {
  sheetName?: string;
  title: string;
  subtitle?: string;
  brandName?: string;
  user?: string;
  dateTime?: string;
  filtersSummary?: string;
  unitLabel?: string;
  cols: XlsxColumnPayload[];
  rows: Array<Array<unknown>>;
  displayRows?: Array<Array<string>>;
  tones?: Array<Array<XlsxCellTone | null>>;
  totals?: Array<XlsxTotalCellPayload> | null;
  kpis?: XlsxKpiPayload[];
  showKpis?: boolean;
  showTotals?: boolean;
  orientation?: 'landscape' | 'portrait';
  paper?: 'a4' | 'letter';
  margins?: 'compact' | 'normal' | 'wide';
  valueMode?: 'display' | 'raw';
  theme: XlsxThemePayload;
  labels?: {
    exportedOn?: string;
    user?: string;
    filters?: string;
    lines?: string;
    line?: string;
    page?: string;
    of?: string;
    total?: string;
  };
}

export interface XlsxMultiSheetPayload {
  sheets: XlsxSheetPayload[];
  creator?: string;
  title?: string;
}

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const TEXT_ID_HEADER_RE =
  /\b(lot|lots|n°\s*lot|num[eé]ro\s*de\s*lot|n°\s*facture|n°\s*bon|facture|r[eé]f|r[eé]f[eé]rence|ref|id|code|t[eé]l[eé]phone|tel|t[eé]l|phone|immatriculation|plaque)\b/i;

const DATE_HEADER_RE =
  /date|échéance|echeance|péremption|peremption|réception|reception|livré\s*le|créé\s*le|modifié\s*le|mise\s*à\s*jour|daty/i;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FR_DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

function toArgb(color: XlsxColorObj | string | null | undefined, fallback: string): string {
  const raw =
    typeof color === 'string'
      ? color
      : color && (color.docx || color.hex)
        ? String(color.docx || color.hex)
        : fallback;
  const cleaned = raw.replace(/[^0-9a-fA-F]/g, '');
  if (cleaned.length === 8) return cleaned.toUpperCase();
  if (cleaned.length === 6) return 'FF' + cleaned.toUpperCase();
  if (cleaned.length === 3) {
    return (
      'FF' +
      cleaned
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  const fb = fallback.replace(/[^0-9a-fA-F]/g, '');
  return 'FF' + (fb.length === 6 ? fb : '0F172A').toUpperCase();
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  let clean = String(name || 'Export')
    .replace(/[\\/*?:[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) clean = 'Export';
  if (clean.length > 31) clean = clean.slice(0, 31).trim();
  let candidate = clean;
  let idx = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = ` ${idx}`;
    candidate = clean.slice(0, Math.max(1, 31 - suffix.length)).trim() + suffix;
    idx++;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function parseExcelDate(val: unknown): Date | null {
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return new Date(Date.UTC(val.getUTCFullYear(), val.getUTCMonth(), val.getUTCDate()));
  }
  if (typeof val !== 'string') return null;
  const s = val.trim();
  let m = ISO_DATE_RE.exec(s);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d) {
      return dt;
    }
    return null;
  }
  m = FR_DATE_RE.exec(s);
  if (m) {
    const d = Number(m[1]);
    const mo = Number(m[2]);
    const y = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d) {
      return dt;
    }
    return null;
  }
  return null;
}

function cleanVal(v: unknown): string | number | Date {
  if (v === null || v === undefined || v === '') return '';
  if (v instanceof Date) return v;
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (typeof v === 'number') return Number.isFinite(v) ? v : '';
  return String(v);
}

function isLotOrTextIdHeader(header: string): boolean {
  const h = String(header || '').trim();
  if (!h) return false;
  // Don't treat "Lots" count column (pure count in suppliers table) as lot code
  if (/^(lots|nb\s*lots|nombre\s*de\s*lots)$/i.test(h)) return false;
  return TEXT_ID_HEADER_RE.test(h);
}

function detectUnitSuffix(header: string): string {
  const h = String(header || '');
  if (/\(ar\/kg\)/i.test(h)) return ' Ar/kg';
  if (/\(ar\)/i.test(h)) return ' Ar';
  if (/\(kg\)/i.test(h)) return ' kg';
  if (/\(ko\)/i.test(h)) return ' Ko';
  if (/\(%\)/i.test(h)) return ' %';
  return '';
}

function countDecimals(num: number): number {
  if (!Number.isFinite(num) || Math.abs(num) < 1e-12) return 0;
  let s = Math.abs(num).toString();
  if (/e/i.test(s)) {
    s = Math.abs(num).toFixed(10).replace(/\.?0+$/, '');
  }
  const idx = s.indexOf('.');
  if (idx < 0) return 0;
  const frac = s.slice(idx + 1).replace(/0+$/, '');
  return Math.min(6, frac.length);
}

function buildNumberFormat(maxDecimals: number, unitSuffix: string, rawMode: boolean): string {
  const decPart = maxDecimals > 0 ? '.' + '0'.repeat(maxDecimals) : '';
  const base = rawMode ? `0${decPart}` : `#,##0${decPart}`;
  if (!rawMode && unitSuffix) {
    return `${base}"${unitSuffix}"`;
  }
  return base;
}

function formatNumberWidthSample(num: number, maxDecimals: number, unitSuffix: string, rawMode: boolean): string {
  if (!Number.isFinite(num)) return '';
  if (Math.abs(num) < 1e-12) return rawMode ? '0' : `0${unitSuffix}`;
  const neg = num < 0;
  const abs = Math.abs(num);
  const fixed = maxDecimals > 0 ? abs.toFixed(maxDecimals) : String(Math.round(abs));
  const [intPart, fracPart] = fixed.split('.');
  const grp = rawMode ? intPart : intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (neg ? '-' : '') + grp + (fracPart ? ',' + fracPart : '') + (rawMode ? '' : unitSuffix);
}

function thinBorder(argb: string): Partial<ExcelJS.Border> {
  return { style: 'thin', color: { argb } };
}

function mediumBorder(argb: string): Partial<ExcelJS.Border> {
  return { style: 'medium', color: { argb } };
}

function pickFontName(theme: XlsxThemePayload, isHead: boolean): string {
  const raw = isHead
    ? theme.docxHeadFont || theme.headPrimary || theme.docxBodyFont || theme.bodyPrimary
    : theme.docxBodyFont || theme.bodyPrimary;
  const name = String(raw || 'Calibri').replace(/["']/g, '').trim();
  return name || 'Calibri';
}

function normalizeCellValue(
  rawVal: unknown,
  header: string,
  isTextIdCol: boolean,
  isDateCol: boolean,
): { value: string | number | Date; kind: 'empty' | 'text' | 'date' | 'number' } {
  const cleaned = cleanVal(rawVal);
  if (cleaned === '') return { value: '', kind: 'empty' };

  if (isTextIdCol) {
    return { value: String(cleaned), kind: 'text' };
  }

  if (typeof cleaned === 'number') {
    const val = Math.abs(cleaned) < 1e-12 ? 0 : cleaned;
    return { value: val, kind: 'number' };
  }

  if (cleaned instanceof Date) {
    return {
      value: new Date(Date.UTC(cleaned.getUTCFullYear(), cleaned.getUTCMonth(), cleaned.getUTCDate())),
      kind: 'date',
    };
  }

  const s = String(cleaned);
  // Check ISO date always, or FR date when header hints at a date
  if (ISO_DATE_RE.test(s.trim()) || (isDateCol && FR_DATE_RE.test(s.trim()))) {
    const dt = parseExcelDate(s);
    if (dt) return { value: dt, kind: 'date' };
  }

  // If header is clearly text, never coerce
  void header;
  return { value: s, kind: 'text' };
}

function populateWorksheet(
  wb: ExcelJS.Workbook,
  payload: XlsxSheetPayload,
  usedSheetNames: Set<string>,
): ExcelJS.Worksheet {
  const th = payload.theme;
  const lbl = {
    exportedOn: payload.labels?.exportedOn || 'Exporté le',
    user: payload.labels?.user || 'Utilisateur',
    filters: payload.labels?.filters || 'Filtres',
    lines: payload.labels?.lines || 'lignes',
    line: payload.labels?.line || 'ligne',
    page: payload.labels?.page || 'Page',
    of: payload.labels?.of || 'sur',
    total: payload.labels?.total || 'TOTAL',
  };

  const sheetName = sanitizeSheetName(payload.sheetName || payload.title || 'Export', usedSheetNames);
  const ws = wb.addWorksheet(sheetName, {
    properties: {
      tabColor: { argb: toArgb(th.headBg, '171A3C') },
      defaultRowHeight: 20,
    },
  });

  const cols = payload.cols || [];
  const colCount = Math.max(1, cols.length);
  const rows = payload.rows || [];
  const displayRows = payload.displayRows || [];
  const tones = payload.tones || [];
  const rawMode = payload.valueMode === 'raw';
  const totals = payload.showTotals === false ? null : payload.totals || null;
  const hasKpis =
    payload.showKpis !== false && Array.isArray(payload.kpis) && payload.kpis.length > 0;

  const fontScale = Math.max(0.85, Math.min(1.22, Number(th.fontScale) || 1));
  const bodyFont = pickFontName(th, false);
  const headFont = pickFontName(th, true);
  const baseBold = (th.baseWeight || 400) >= 600;

  const pageBgArgb = toArgb(th.pageBg, 'F8FAFC');
  const sheetBgArgb = toArgb(th.sheetBg, 'FFFFFF');
  const inkArgb = toArgb(th.ink, '0F172A');
  const mutArgb = toArgb(th.mut, '475569');
  const lnArgb = toArgb(th.ln, 'CBD5E1');
  const pArgb = toArgb(th.p, '171A3C');
  const headBgArgb = toArgb(th.headBg, '171A3C');
  const headFgArgb = toArgb(th.headFg, 'FFFFFF');
  const kpiBgArgb = toArgb(th.kpiBg, 'F1F5F9');
  const zebraArgb = toArgb(th.zebraBg, 'F8FAFC');
  const totBgArgb = toArgb(th.totBg, 'E2E8F0');

  const pt = (base: number) => Math.max(7.5, Math.round(base * fontScale * 2) / 2);

  // Precompute per-column type info & max decimals for faithful number display
  const colMeta = cols.map((col, ci) => {
    const isTextId = isLotOrTextIdHeader(col.label);
    const isDateCol = !isTextId && DATE_HEADER_RE.test(col.label);
    const unitSuffix = isTextId || isDateCol ? '' : detectUnitSuffix(col.label);
    let maxDec = 0;
    let numCount = 0;
    let dateCount = 0;
    let maxDisplayLen = String(col.label || '').length;

    for (let ri = 0; ri < rows.length; ri++) {
      const r = rows[ri];
      const norm = normalizeCellValue(r ? r[col.origIdx] : '', col.label, isTextId, isDateCol);
      if (norm.kind === 'number' && typeof norm.value === 'number') {
        numCount++;
        const d = countDecimals(norm.value);
        if (d > maxDec) maxDec = d;
      } else if (norm.kind === 'date') {
        dateCount++;
      }
      const dispTxt =
        displayRows[ri] && displayRows[ri][ci] !== undefined
          ? String(displayRows[ri][ci])
          : norm.kind === 'date'
            ? 'DD/MM/YYYY'
            : norm.kind === 'empty'
              ? ''
              : String(norm.value);
      const longestLine = dispTxt
        .split(/\r?\n/)
        .reduce((acc, part) => Math.max(acc, part.length), 0);
      if (longestLine > maxDisplayLen) maxDisplayLen = longestLine;
    }

    if (totals && totals[ci]) {
      const t = totals[ci];
      if (!t.isLabel && typeof t.raw === 'number' && Number.isFinite(t.raw)) {
        const d = countDecimals(t.raw);
        if (d > maxDec) maxDec = d;
        numCount++;
      }
      const tStr = String(t.text || '');
      if (tStr.length > maxDisplayLen) maxDisplayLen = tStr.length;
    }

    return {
      isTextId,
      isDateCol,
      unitSuffix,
      maxDec,
      numFmt: numCount > 0 && !isTextId ? buildNumberFormat(maxDec, unitSuffix, rawMode) : null,
      dateCount,
      maxDisplayLen,
    };
  });

  // Also recompute max display length using exact formatted numbers so no "####" ever appears
  colMeta.forEach((meta, ci) => {
    const col = cols[ci];
    if (!col || !meta.numFmt) return;
    for (let ri = 0; ri < rows.length; ri++) {
      const r = rows[ri];
      const norm = normalizeCellValue(r ? r[col.origIdx] : '', col.label, meta.isTextId, meta.isDateCol);
      if (norm.kind === 'number' && typeof norm.value === 'number') {
        const s = formatNumberWidthSample(norm.value, meta.maxDec, meta.unitSuffix, rawMode);
        if (s.length > meta.maxDisplayLen) meta.maxDisplayLen = s.length;
      }
    }
    if (totals && totals[ci] && !totals[ci].isLabel && typeof totals[ci].raw === 'number') {
      const s = formatNumberWidthSample(totals[ci].raw as number, meta.maxDec, meta.unitSuffix, rawMode);
      if (s.length > meta.maxDisplayLen) meta.maxDisplayLen = s.length;
    }
  });

  let curRow = 1;

  // --- Brand & Title Header Banner ---
  const brandLine = String(payload.brandName || '').trim();
  const titleLine = String(payload.title || 'Export').trim();
  const unitTxt = payload.unitLabel
    ? `${payload.unitLabel}${rows.length > 1 ? 's' : ''}`
    : rows.length > 1
      ? lbl.lines
      : lbl.line;
  const countStr = `${rows.length} ${unitTxt}`;
  const metaRightParts: string[] = [];
  if (payload.dateTime) metaRightParts.push(`${lbl.exportedOn} ${payload.dateTime}`);
  if (payload.user) metaRightParts.push(`${lbl.user} : ${payload.user}`);
  metaRightParts.push(countStr);

  if (brandLine) {
    const bRow = ws.getRow(curRow);
    bRow.height = 19;
    ws.mergeCells(curRow, 1, curRow, colCount);
    const cell = bRow.getCell(1);
    cell.value = brandLine;
    cell.font = { name: headFont, size: pt(9.5), bold: true, color: { argb: pArgb } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pageBgArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    curRow++;
  }

  const tRow = ws.getRow(curRow);
  tRow.height = 26;
  ws.mergeCells(curRow, 1, curRow, colCount);
  const tCell = tRow.getCell(1);
  tCell.value = titleLine;
  tCell.font = { name: headFont, size: pt(14), bold: true, color: { argb: inkArgb } };
  tCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pageBgArgb } };
  tCell.alignment = { vertical: 'middle', horizontal: 'left' };
  curRow++;

  const subParts: string[] = [];
  if (payload.subtitle) subParts.push(payload.subtitle);
  if (metaRightParts.length) subParts.push(metaRightParts.join(' · '));
  if (subParts.length) {
    const sRow = ws.getRow(curRow);
    sRow.height = 18;
    ws.mergeCells(curRow, 1, curRow, colCount);
    const sCell = sRow.getCell(1);
    sCell.value = subParts.join('  |  ');
    sCell.font = { name: bodyFont, size: pt(9), italic: !!payload.subtitle, color: { argb: mutArgb } };
    sCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pageBgArgb } };
    sCell.alignment = { vertical: 'middle', horizontal: 'left' };
    curRow++;
  }

  // Filters line with accent bottom border
  const fltRow = ws.getRow(curRow);
  fltRow.height = 18;
  ws.mergeCells(curRow, 1, curRow, colCount);
  const fCell = fltRow.getCell(1);
  fCell.value = `${lbl.filters} : ${payload.filtersSummary || 'Aucun filtre actif'}`;
  fCell.font = { name: bodyFont, size: pt(8.5), color: { argb: mutArgb } };
  fCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pageBgArgb } };
  fCell.alignment = { vertical: 'middle', horizontal: 'left' };
  for (let c = 1; c <= colCount; c++) {
    fltRow.getCell(c).border = { bottom: mediumBorder(pArgb) };
  }
  curRow++;

  // KPI Summary strip (when enabled)
  if (hasKpis && payload.kpis) {
    const spacer = ws.getRow(curRow);
    spacer.height = 6;
    curRow++;

    const kLblRow = ws.getRow(curRow);
    kLblRow.height = 16;
    const kValRow = ws.getRow(curRow + 1);
    kValRow.height = 22;
    const kpis = payload.kpis.slice(0, Math.min(payload.kpis.length, colCount));
    const per = Math.max(1, Math.floor(colCount / kpis.length));
    kpis.forEach((k, idx) => {
      const startC = idx * per + 1;
      const endC = idx === kpis.length - 1 ? colCount : Math.min(colCount, startC + per - 1);
      if (endC > startC) {
        ws.mergeCells(curRow, startC, curRow, endC);
        ws.mergeCells(curRow + 1, startC, curRow + 1, endC);
      }
      const lc = kLblRow.getCell(startC);
      lc.value = k.label;
      lc.font = { name: bodyFont, size: pt(8), color: { argb: mutArgb } };
      lc.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      const vc = kValRow.getCell(startC);
      vc.value = k.value;
      vc.font = { name: headFont, size: pt(10.5), bold: true, color: { argb: inkArgb } };
      vc.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      for (let cc = startC; cc <= endC; cc++) {
        kLblRow.getCell(cc).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kpiBgArgb } };
        kValRow.getCell(cc).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kpiBgArgb } };
        kLblRow.getCell(cc).border = {
          top: thinBorder(lnArgb),
          left: cc === startC ? mediumBorder(pArgb) : undefined,
          right: cc === endC ? thinBorder(lnArgb) : undefined,
        };
        kValRow.getCell(cc).border = {
          bottom: thinBorder(lnArgb),
          left: cc === startC ? mediumBorder(pArgb) : undefined,
          right: cc === endC ? thinBorder(lnArgb) : undefined,
        };
      }
    });
    curRow += 2;
  }

  // Blank visual gap before table
  const gapRow = ws.getRow(curRow);
  gapRow.height = 8;
  curRow++;

  // --- Table Header Row (frozen & repeated on print) ---
  const headerRowNum = curRow;
  const hRow = ws.getRow(headerRowNum);
  hRow.height = 24;
  cols.forEach((col, ci) => {
    const cell = hRow.getCell(ci + 1);
    cell.value = col.label;
    cell.font = { name: headFont, size: pt(9.5), bold: true, color: { argb: headFgArgb } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headBgArgb } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: col.align === 'right' ? 'right' : col.align === 'center' ? 'center' : 'left',
      wrapText: false,
    };
    cell.border = {
      top: mediumBorder(pArgb),
      bottom: mediumBorder(pArgb),
      left: thinBorder(lnArgb),
      right: thinBorder(lnArgb),
    };
  });
  curRow++;

  // --- Table Data Rows ---
  rows.forEach((row, ri) => {
    const xRow = ws.getRow(curRow);
    let hasNewline = false;
    const baseFill = ri % 2 === 1 ? zebraArgb : sheetBgArgb;
    cols.forEach((col, ci) => {
      const meta = colMeta[ci];
      const norm = normalizeCellValue(row ? row[col.origIdx] : '', col.label, meta.isTextId, meta.isDateCol);
      const cell = xRow.getCell(ci + 1);
      cell.value = norm.value;

      if (meta.isTextId) {
        cell.numFmt = '@';
      } else if (norm.kind === 'date') {
        cell.numFmt = 'dd/mm/yyyy';
      } else if (norm.kind === 'number' && meta.numFmt) {
        cell.numFmt = meta.numFmt;
      }

      if (typeof norm.value === 'string' && /\r?\n/.test(norm.value)) {
        hasNewline = true;
      }

      const tone = tones[ri] ? tones[ri][ci] : null;
      const cellFill = tone && tone.bg ? toArgb(tone.bg, baseFill) : baseFill;
      const cellFg = tone && tone.fg ? toArgb(tone.fg, inkArgb) : inkArgb;
      const cellBold = tone ? !!tone.bold : baseBold;

      cell.font = {
        name: bodyFont,
        size: pt(9),
        bold: cellBold,
        color: { argb: cellFg },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: cellFill } };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          norm.kind === 'date'
            ? 'center'
            : col.align === 'right'
              ? 'right'
              : col.align === 'center'
                ? 'center'
                : 'left',
        wrapText: typeof norm.value === 'string' && /\r?\n/.test(norm.value),
      };
      cell.border = {
        top: thinBorder(lnArgb),
        bottom: thinBorder(lnArgb),
        left: thinBorder(lnArgb),
        right: thinBorder(lnArgb),
      };
    });
    xRow.height = hasNewline ? 30 : 19;
    curRow++;
  });

  // --- Totals Row (exact same TOTAL row as preview) ---
  if (totals && cols.length) {
    const totRow = ws.getRow(curRow);
    totRow.height = 22;
    cols.forEach((col, ci) => {
      const meta = colMeta[ci];
      const t = totals[ci];
      const cell = totRow.getCell(ci + 1);
      if (!t || (t.raw === '' && t.text === '')) {
        cell.value = '';
      } else if (t.isLabel) {
        cell.value = String(t.text || lbl.total);
      } else if (typeof t.raw === 'number' && Number.isFinite(t.raw)) {
        cell.value = Math.abs(t.raw) < 1e-12 ? 0 : t.raw;
        if (meta.numFmt) cell.numFmt = meta.numFmt;
      } else {
        cell.value = String(t.text ?? t.raw ?? '');
      }
      cell.font = { name: headFont, size: pt(9.5), bold: true, color: { argb: inkArgb } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: totBgArgb } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: col.align === 'right' ? 'right' : col.align === 'center' ? 'center' : 'left',
      };
      cell.border = {
        top: mediumBorder(pArgb),
        bottom: mediumBorder(pArgb),
        left: thinBorder(lnArgb),
        right: thinBorder(lnArgb),
      };
    });
    curRow++;
  }

  // --- Auto-fit Column Widths (generous padding so Excel never shows "####" or truncates) ---
  cols.forEach((col, ci) => {
    const meta = colMeta[ci];
    const minW = meta.dateCount > 0 ? 13 : 10;
    const isBoldCol = meta.numFmt !== null || !!totals;
    const boldFactor = isBoldCol ? 1.12 : 1.06;
    const rawW = Math.ceil(meta.maxDisplayLen * fontScale * boldFactor + 4);
    const headerW = Math.ceil(String(col.label || '').length * fontScale * 1.14 + 4);
    ws.getColumn(ci + 1).width = Math.max(minW, Math.min(58, Math.max(rawW, headerW)));
  });

  // --- Freeze Header Row ---
  ws.views = [
    {
      state: 'frozen',
      ySplit: headerRowNum,
      activeCell: `A${headerRowNum + 1}`,
      showGridLines: true,
    },
  ];

  // --- Print & Page Setup: Landscape, Fit All Columns on 1 Page Wide, Repeat Header Row ---
  const mVal =
    payload.margins === 'compact'
      ? { left: 0.25, right: 0.25, top: 0.35, bottom: 0.4 }
      : payload.margins === 'wide'
        ? { left: 0.65, right: 0.65, top: 0.7, bottom: 0.7 }
        : { left: 0.38, right: 0.38, top: 0.45, bottom: 0.5 };

  ws.pageSetup = {
    orientation: payload.orientation === 'portrait' ? 'portrait' : 'landscape',
    paperSize: (payload.paper === 'letter' ? 1 : 9) as ExcelJS.PaperSize, // 9 = A4, 1 = Letter
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printTitlesRow: `${headerRowNum}:${headerRowNum}`,
    margins: {
      left: mVal.left,
      right: mVal.right,
      top: mVal.top,
      bottom: mVal.bottom,
      header: 0.2,
      footer: 0.22,
    },
  };

  ws.headerFooter = {
    oddFooter: `&L${(brandLine ? brandLine + ' — ' : '') + titleLine}&R${lbl.page} &P ${lbl.of} &N`,
  };

  return ws;
}

export function buildXlsxWorkbookFromPayload(payload: XlsxSheetPayload): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = payload.brandName || 'Gestion Gros Grains & Épices';
  wb.created = new Date();
  wb.modified = new Date();
  wb.title = payload.title || 'Export';
  populateWorksheet(wb, payload, new Set<string>());
  return wb;
}

export function buildMultiSheetXlsxWorkbook(payload: XlsxMultiSheetPayload): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = payload.creator || 'Gestion Gros Grains & Épices';
  wb.created = new Date();
  wb.modified = new Date();
  wb.title = payload.title || 'Export classeur';
  const used = new Set<string>();
  (payload.sheets || []).forEach((s) => populateWorksheet(wb, s, used));
  return wb;
}

export async function buildXlsxBlobFromPayload(payload: XlsxSheetPayload): Promise<Blob> {
  const wb = buildXlsxWorkbookFromPayload(payload);
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], { type: XLSX_MIME });
}

export async function buildMultiSheetXlsxBlob(payload: XlsxMultiSheetPayload): Promise<Blob> {
  const wb = buildMultiSheetXlsxWorkbook(payload);
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], { type: XLSX_MIME });
}
