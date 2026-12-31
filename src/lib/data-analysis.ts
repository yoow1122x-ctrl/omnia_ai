export type ChartPoint = { label: string; value: number };
export type DataColumnSummary = {
  name: string;
  type: "number" | "text";
  nonEmpty: number;
  missing: number;
  unique: number;
  minimum: number | null;
  maximum: number | null;
  average: number | null;
  chartPoints: ChartPoint[];
};
export type DataAnalysisResult = {
  headers: string[];
  rowCount: number;
  preview: Array<{ rowNumber: number; cells: string[] }>;
  columns: DataColumnSummary[];
  insights: string[];
};

const MAX_ROWS = 50_000;
const MAX_COLUMNS = 100;
const MAX_CELLS = 1_000_000;
const MAX_PREVIEW_ROWS = 50;
const MAX_PREVIEW_CELL_CHARS = 200;
const MAX_CHART_POINTS = 30;

function cellText(value: unknown) {
  return value == null ? "" : String(value).trim();
}

function numericValue(value: string) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function chartLabel(value: string, index: number) {
  return value.slice(0, 40) || `Row ${index + 1}`;
}

export function analyzeCsvRows(headerCells: unknown[], rawRows: unknown[][]): DataAnalysisResult {
  if (!headerCells.length || headerCells.length > MAX_COLUMNS) {
    throw new Error(`CSV must have between 1 and ${MAX_COLUMNS} columns.`);
  }
  if (rawRows.length > MAX_ROWS) throw new Error(`CSV must have no more than ${MAX_ROWS.toLocaleString()} rows.`);
  if (headerCells.length * rawRows.length > MAX_CELLS) {
    throw new Error(`CSV must contain no more than ${MAX_CELLS.toLocaleString()} data cells.`);
  }

  const usedHeaders = new Set<string>();
  const headers = headerCells.map((cell, index) => {
    const base = (cellText(cell) || `Column ${index + 1}`).slice(0, 120);
    let name = base;
    let suffix = 2;
    while (usedHeaders.has(name.toLocaleLowerCase())) name = `${base.slice(0, 110)} (${suffix++})`;
    usedHeaders.add(name.toLocaleLowerCase());
    return name;
  });

  const rows = rawRows
    .map((row) => headers.map((_, index) => cellText(row[index])))
    .filter((row) => row.some((value) => value.length > 0));
  if (!rows.length) throw new Error("The CSV has headers but no data rows.");

  const columnValues = headers.map((_, columnIndex) => rows.map((row) => row[columnIndex]));
  const isNumericColumn = columnValues.map((values) => {
    const present = values.filter(Boolean);
    return present.length > 0 && present.every((value) => numericValue(value) !== null);
  });
  const labelColumn = isNumericColumn.findIndex((isNumeric) => !isNumeric);
  const columns = headers.map((name, columnIndex): DataColumnSummary => {
    const values = columnValues[columnIndex];
    const present = values.filter(Boolean);
    const numeric = present.map(numericValue);
    const isNumeric = isNumericColumn[columnIndex];
    const unique = new Set(present);
    if (isNumeric) {
      const numbers = numeric as number[];
      const min = numbers.reduce((current, value) => Math.min(current, value), Number.POSITIVE_INFINITY);
      const max = numbers.reduce((current, value) => Math.max(current, value), Number.NEGATIVE_INFINITY);
      const average = numbers.reduce((sum, value) => sum + value / numbers.length, 0);
      const chartPoints = rows.slice(0, MAX_CHART_POINTS).flatMap((row, index) => {
        const value = numericValue(row[columnIndex]);
        if (value === null) return [];
        const labelIndex = labelColumn === columnIndex ? isNumericColumn.findIndex((isNumeric, candidate) => candidate !== columnIndex && !isNumeric) : labelColumn;
        return [{ label: labelIndex < 0 ? `Row ${index + 1}` : chartLabel(rows[index][labelIndex], index), value }];
      });
      return {
        name,
        type: "number",
        nonEmpty: present.length,
        missing: values.length - present.length,
        unique: unique.size,
        minimum: Number(min.toFixed(4)),
        maximum: Number(max.toFixed(4)),
        average: Number(average.toFixed(4)),
        chartPoints,
      };
    }

    const frequencies = new Map<string, number>();
    for (const value of present) frequencies.set(value, (frequencies.get(value) ?? 0) + 1);
    const chartPoints = [...frequencies.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .slice(0, 10)
      .map(([label, value]) => ({ label: chartLabel(label, 0), value }));
    return {
      name,
      type: "text",
      nonEmpty: present.length,
      missing: values.length - present.length,
      unique: unique.size,
      minimum: null,
      maximum: null,
      average: null,
      chartPoints,
    };
  });

  const missingColumns = columns.filter((column) => column.missing > 0).length;
  const numericColumnCount = columns.filter((column) => column.type === "number").length;
  return {
    headers,
    rowCount: rows.length,
    preview: rows.slice(0, MAX_PREVIEW_ROWS).map((cells, index) => ({
      rowNumber: index + 2,
      cells: cells.map((cell) => cell.slice(0, MAX_PREVIEW_CELL_CHARS)),
    })),
    columns,
    insights: [
      `${rows.length.toLocaleString()} non-empty data rows across ${headers.length} columns.`,
      `${numericColumnCount} column${numericColumnCount === 1 ? "" : "s"} detected as numeric.`,
      missingColumns ? `${missingColumns} column${missingColumns === 1 ? "" : "s"} contain missing values.` : "No missing values were detected.",
    ],
  };
}

export async function analyzeCsvBuffer(content: Buffer): Promise<DataAnalysisResult> {
  const XLSX = await import("xlsx");
  const workbook = XLSX.read(content, { type: "buffer", raw: false, sheetRows: MAX_ROWS + 2 });
  const firstSheetName = workbook.SheetNames[0];
  const sheet = firstSheetName ? workbook.Sheets[firstSheetName] : undefined;
  if (!sheet) throw new Error("The uploaded CSV is empty or could not be parsed.");
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
    blankrows: false,
  });
  if (rows.length < 2) throw new Error("The CSV must include a header row and at least one data row.");
  if (rows.length > MAX_ROWS + 1) throw new Error(`CSV must have no more than ${MAX_ROWS.toLocaleString()} data rows.`);
  return analyzeCsvRows(rows[0], rows.slice(1));
}
