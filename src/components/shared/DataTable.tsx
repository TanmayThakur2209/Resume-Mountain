import type { ReactNode } from "react";

export type DataColumn<T> = { header: string; cell: (row: T) => ReactNode; className?: string };
type DataTableProps<T> = { columns: DataColumn<T>[]; rows: T[]; getRowKey: (row: T) => string };

export function DataTable<T>({ columns, rows, getRowKey }: DataTableProps<T>) {
  return <div className="w-full overflow-x-auto rounded-lg border border-[#e8e6dd]">
    <table className="w-full min-w-[640px] border-collapse text-left text-sm">
      <thead className="bg-[#f3f2eb] text-xs font-semibold uppercase tracking-[0.08em] text-[#747a70]"><tr>{columns.map((column) => <th className={`px-4 py-3.5 ${column.className ?? ""}`} key={column.header} scope="col">{column.header}</th>)}</tr></thead>
      <tbody className="divide-y divide-[#eeece5] bg-[#fcfbf7]">{rows.map((row) => <tr className="transition-colors hover:bg-[#f8f7f1]" key={getRowKey(row)}>{columns.map((column) => <td className={`px-4 py-4 align-middle text-[#4f584c] ${column.className ?? ""}`} key={column.header}>{column.cell(row)}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}
