import { useEffect, useRef, useState } from 'react';
import { Download, ChevronDown, FileText, FileSpreadsheet, FileCode2, Braces } from 'lucide-react';

type FileFormat = 'xlsx' | 'csv' | 'json';

interface ExportMenuProps {
  label: string;
  busy: boolean;
  onPdf: () => void;
  onFile: (format: FileFormat) => void;
}

export function ExportMenu({ label, busy, onPdf, onFile }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onOutside = (e: PointerEvent) => {
      if (e.target instanceof Node && !wrapRef.current?.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
    };
  }, [open]);

  const options: Array<{ id: 'pdf' | FileFormat; name: string; icon: typeof FileText }> = [
    { id: 'pdf', name: 'PDF', icon: FileText },
    { id: 'xlsx', name: 'Excel (.xlsx)', icon: FileSpreadsheet },
    { id: 'csv', name: 'CSV', icon: FileCode2 },
    { id: 'json', name: 'JSON', icon: Braces },
  ];

  const handleSelect = (id: 'pdf' | FileFormat) => {
    setOpen(false);
    if (id === 'pdf') onPdf();
    else onFile(id);
  };

  return (
    <div ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        disabled={busy}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="action-primary"
      >
        <Download size={15} aria-hidden="true" />
        <span>{busy ? 'Exporting…' : label}</span>
        <ChevronDown size={15} aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label={label}
          className="absolute right-0 z-40 mt-2 w-48 rounded-2xl border border-[#eae6df] bg-white p-1.5 shadow-lg"
        >
          {options.map(({ id, name, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="menuitem"
              onClick={() => handleSelect(id)}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#222222] transition-colors hover:bg-[var(--brand-tint)] hover:text-[var(--action)]"
            >
              <Icon size={15} className="text-[var(--action)]" aria-hidden="true" />
              <span>{name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
