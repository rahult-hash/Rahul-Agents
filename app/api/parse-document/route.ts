import { NextRequest, NextResponse } from 'next/server';

/**
 * Parses an uploaded document and returns plain text.
 * Supports: .txt, .md, .html, .json, .csv, .docx, .pdf, .xlsx, .xls, .xlsm, .ods
 * The legacy binary .doc format is NOT supported here, convert to .docx first.
 */
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json({ error: 'File too large (max 20MB)' }, { status: 400 });
    }

    const name = file.name.toLowerCase();
    const buffer = Buffer.from(await file.arrayBuffer());

    let text = '';
    let kind = 'text';

    if (/\.(txt|md|markdown|html?|json)$/i.test(name) || file.type.startsWith('text/')) {
      text = buffer.toString('utf-8');
      kind = 'text';
    } else if (name.endsWith('.csv')) {
      text = formatCsvAsMarkdown(buffer.toString('utf-8'));
      kind = 'csv';
    } else if (name.endsWith('.docx')) {
      // Dynamic import avoids loading the lib unless we need it
      const mammoth = (await import('mammoth')).default;
      const result = await mammoth.extractRawText({ buffer });
      text = (result.value || '').trim();
      kind = 'docx';
    } else if (name.endsWith('.pdf')) {
      // pdf-parse's export shape varies; try default then namespace
      const pdfMod: any = await import('pdf-parse');
      const pdfParse = pdfMod.default || pdfMod;
      const result = await pdfParse(buffer);
      text = (result.text || '').trim();
      kind = 'pdf';
    } else if (/\.(xlsx|xls|xlsm|ods)$/i.test(name)) {
      const XLSX: any = await import('xlsx');
      const wb = XLSX.read(buffer, { type: 'buffer' });
      text = formatWorkbookAsMarkdown(XLSX, wb);
      kind = 'xlsx';
    } else if (name.endsWith('.doc')) {
      return NextResponse.json(
        {
          error:
            'Legacy .doc files (Word 97-2003) are not supported. Save as .docx in Word (File → Save As → Word Document) and re-upload.',
        },
        { status: 400 }
      );
    } else {
      return NextResponse.json(
        {
          error: `Unsupported file type: ${file.type || name.split('.').pop()}. Supported: .txt .md .html .json .csv .docx .pdf .xlsx .xls .xlsm .ods`,
        },
        { status: 400 }
      );
    }

    if (!text || text.length < 5) {
      return NextResponse.json({ error: 'Could not extract any text from this file.' }, { status: 422 });
    }

    return NextResponse.json({
      text,
      source: file.name,
      kind,
      bytes: file.size,
      wordCount: text.trim().split(/\s+/).filter(Boolean).length,
    });
  } catch (err) {
    console.error('parse-document error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Parsing failed' },
      { status: 500 }
    );
  }
}

/**
 * Convert a CSV string to a markdown table.
 * Handles quoted fields and embedded commas.
 */
function formatCsvAsMarkdown(csv: string): string {
  const rows = parseCsv(csv);
  if (rows.length === 0) return '';

  const headers = rows[0];
  const body = rows.slice(1);
  const maxCols = Math.max(...rows.map((r) => r.length));

  const padRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < maxCols) padded.push('');
    return padded;
  };

  const cellEsc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');

  const lines: string[] = [];
  lines.push('| ' + padRow(headers).map(cellEsc).join(' | ') + ' |');
  lines.push('|' + Array(maxCols).fill('---').join('|') + '|');
  for (const row of body) {
    lines.push('| ' + padRow(row).map(cellEsc).join(' | ') + ' |');
  }
  return lines.join('\n');
}

function parseCsv(csv: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    const next = csv[i + 1];
    if (inQuotes) {
      if (c === '"' && next === '"') {
        field += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        field += c;
      }
    } else {
      if (c === '"') {
        inQuotes = true;
      } else if (c === ',') {
        row.push(field);
        field = '';
      } else if (c === '\n') {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else if (c === '\r') {
        // skip; \n will commit
      } else {
        field += c;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.length > 0));
}

/**
 * Convert a parsed XLSX workbook into a markdown document, one ## heading per sheet,
 * each sheet rendered as a markdown table. Empty sheets are skipped.
 * Caps very wide / very long sheets to keep KB entries readable.
 */
function formatWorkbookAsMarkdown(XLSX: any, wb: any): string {
  const MAX_ROWS_PER_SHEET = 500;
  const MAX_COLS = 30;
  const blocks: string[] = [];

  for (const sheetName of wb.SheetNames || []) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;

    // Get as 2D array of strings; blank cells become ''
    const rows: string[][] = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      blankrows: false,
      defval: '',
      raw: false,
    });

    if (!rows.length) continue;

    // Trim trailing empty rows
    let lastNonEmpty = rows.length - 1;
    while (lastNonEmpty >= 0 && rows[lastNonEmpty].every((c) => String(c ?? '').trim() === '')) {
      lastNonEmpty--;
    }
    const trimmed = rows.slice(0, lastNonEmpty + 1);
    if (!trimmed.length) continue;

    const truncatedRows = trimmed.slice(0, MAX_ROWS_PER_SHEET);
    const colCount = Math.min(
      MAX_COLS,
      Math.max(...truncatedRows.map((r) => r.length))
    );
    if (colCount === 0) continue;

    const padRow = (r: string[]) => {
      const padded = r.slice(0, colCount).map((c) => String(c ?? ''));
      while (padded.length < colCount) padded.push('');
      return padded;
    };
    const cellEsc = (s: string) =>
      String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();

    const headers = padRow(truncatedRows[0]);
    const body = truncatedRows.slice(1);

    const lines: string[] = [];
    lines.push(`## ${sheetName}`);
    lines.push('');
    lines.push('| ' + headers.map(cellEsc).join(' | ') + ' |');
    lines.push('|' + Array(colCount).fill('---').join('|') + '|');
    for (const row of body) {
      lines.push('| ' + padRow(row).map(cellEsc).join(' | ') + ' |');
    }

    if (trimmed.length > MAX_ROWS_PER_SHEET) {
      lines.push('');
      lines.push(`_(showing first ${MAX_ROWS_PER_SHEET} of ${trimmed.length} rows)_`);
    }

    blocks.push(lines.join('\n'));
  }

  return blocks.join('\n\n');
}

export const runtime = 'nodejs';
export const maxDuration = 60;
