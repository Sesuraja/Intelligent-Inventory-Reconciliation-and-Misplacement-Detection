import { Download } from 'lucide-react';

type FileFormat = 'xlsx' | 'csv' | 'json';

interface ExportMenuProps {
  label: string;
  busy: boolean;
  onPdf: () => void;
  onFile: (format: FileFormat) => void;
}

export function ExportMenu({ label, busy, onPdf, onFile }: ExportMenuProps) {
  return (
    <label className="export-control">
      <Download size={16} aria-hidden="true" />
      <select
        aria-label={label}
        disabled={busy}
        value=""
        onChange={event => {
          const format = event.currentTarget.value;
          if (format === 'pdf') onPdf();
          if (format === 'xlsx' || format === 'csv' || format === 'json') onFile(format);
        }}
      >
        <option value="" disabled>{busy ? 'Exporting…' : label}</option>
        <option value="pdf">PDF</option>
        <option value="xlsx">Excel (.xlsx)</option>
        <option value="csv">CSV</option>
        <option value="json">JSON</option>
      </select>
    </label>
  );
}
