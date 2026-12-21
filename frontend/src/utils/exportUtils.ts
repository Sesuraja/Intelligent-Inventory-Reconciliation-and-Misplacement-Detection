export const escapeHtml = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export const sanitizeCsvCell = (v: unknown): string => {
  const s = String(v ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export const downloadBlobFile = async (url: string, filename: string): Promise<void> => {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Export failed (HTTP ${res.status})`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(objectUrl);
};

interface PrintPdfOptions {
  docTitle: string;
  companyName: string;
  brandName: string;
  facilityCode: string;
  logoUrl?: string;
  themeColor?: string;
  fontFamily?: string;
  heading: string;
  metaLines: string[];
  bodyHtml: string;
  footerRight?: string;
}

export const openPrintPdfWindow = (opts: PrintPdfOptions): void => {
  const company = escapeHtml(opts.companyName || opts.brandName || 'Warehouse Operations');
  const brand = escapeHtml(opts.brandName || 'Inventory AIoT');
  const fac = escapeHtml(opts.facilityCode || 'FAC-01');
  const rootStyle = typeof document !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const themeColor = (opts.themeColor || rootStyle?.getPropertyValue('--action')?.trim() || '#ff5500');
  const brandTint = (rootStyle?.getPropertyValue('--brand-tint')?.trim() || '#fff3eb');
  const peachBorder = (rootStyle?.getPropertyValue('--peach')?.trim() || '#ffd1b3');
  const fontFamily = (opts.fontFamily || rootStyle?.getPropertyValue('--font-sans')?.trim() || "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif");
  const logoFilter = (rootStyle?.getPropertyValue('--logo-filter')?.trim() || 'none');

  const logoHtml = opts.logoUrl
    ? `<img src="${opts.logoUrl}" alt="Logo" style="width:42px;height:42px;object-fit:contain;border-radius:10px;filter:${logoFilter};" />`
    : `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>
        <path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>
      </svg>`;

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(opts.docTitle)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; }
    body { font-family: ${fontFamily}; color: #222222; margin: 0; padding: 0; font-size: 10.5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid ${themeColor}; padding-bottom: 12px; margin-bottom: 14px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { width: 42px; height: 42px; background: ${opts.logoUrl ? brandTint : themeColor}; border: 1px solid ${peachBorder}; border-radius: 10px; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: ${opts.logoUrl ? '3px' : '0'}; }
    .company { font-size: 16px; font-weight: 800; color: #222222; margin: 0; }
    .sub { font-size: 11px; color: #544f49; margin: 2px 0 0; }
    .meta { text-align: right; font-size: 10px; color: #544f49; line-height: 1.5; }
    .meta strong { color: #222222; }
    .title-bar { background: ${brandTint}; border-left: 4px solid ${themeColor}; padding: 8px 12px; margin-bottom: 12px; font-weight: 700; font-size: 12.5px; color: #222222; border-radius: 0 8px 8px 0; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid #eae6df; border-radius: 8px; padding: 10px; background: #ffffff; }
    .kpi-label { font-size: 9px; text-transform: uppercase; color: #6b655e; font-weight: 700; }
    .kpi-val { font-size: 18px; font-weight: 800; color: #222222; margin-top: 2px; font-variant-numeric: tabular-nums; }
    h4 { font-size: 11px; text-transform: uppercase; color: ${themeColor}; margin: 12px 0 6px; letter-spacing: 0.4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th { background: ${themeColor}; color: #ffffff; text-align: left; padding: 6px 8px; font-size: 9.5px; text-transform: uppercase; }
    td { border-bottom: 1px solid #eae6df; padding: 5px 8px; font-size: 10px; }
    tr:nth-child(even) td { background: #faf8f4; }
    .mono { font-variant-numeric: tabular-nums; }
    .right { text-align: right; }
    .badge { padding: 2px 6px; border-radius: 999px; font-size: 9px; font-weight: 700; display: inline-block; }
    .badge.ok { background: #dcfce7; color: #166534; }
    .badge.warn { background: #fee2e2; color: #b91c1c; }
    .badge.muted { background: #f4f1ea; color: #544f49; }
    .footer { margin-top: 14px; padding-top: 8px; border-top: 1px solid #eae6df; display: flex; justify-content: space-between; font-size: 9.5px; color: #6b655e; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <div class="logo">${logoHtml}</div>
      <div>
        <div class="company">${company}</div>
        <div class="sub">${brand} • Facility ${fac}</div>
      </div>
    </div>
    <div class="meta">${opts.metaLines.map((line) => `<div>${line}</div>`).join('')}</div>
  </div>
  <div class="title-bar">${escapeHtml(opts.heading)}</div>
  ${opts.bodyHtml}
  <div class="footer">
    <span>${company} (${fac}) — Confidential Operations Report</span>
    <span>${escapeHtml(opts.footerRight || 'Live UHF RFID & WMS Reconciliation System')}</span>
  </div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=1100,height=800');
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  }
};
