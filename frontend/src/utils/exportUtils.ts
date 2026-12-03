export const escapeHtml = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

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
  heading: string;
  metaLines: string[];
  bodyHtml: string;
  footerRight?: string;
}

export const openPrintPdfWindow = (opts: PrintPdfOptions): void => {
  const company = escapeHtml(opts.companyName || opts.brandName || 'Warehouse Operations');
  const brand = escapeHtml(opts.brandName || 'Inventory AIoT');
  const fac = escapeHtml(opts.facilityCode || 'FAC-01');
  const logoHtml = opts.logoUrl
    ? `<img src="${opts.logoUrl}" alt="Logo" style="width:42px;height:42px;object-fit:cover;border-radius:10px;" />`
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
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 0; font-size: 10.5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1e3a8a; padding-bottom: 12px; margin-bottom: 14px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { width: 42px; height: 42px; background: #1e3a8a; border-radius: 10px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .company { font-size: 16px; font-weight: 800; color: #0f172a; margin: 0; }
    .sub { font-size: 11px; color: #475569; margin: 2px 0 0; }
    .meta { text-align: right; font-size: 10px; color: #475569; line-height: 1.5; }
    .meta strong { color: #0f172a; }
    .title-bar { background: #f1f5f9; border-left: 4px solid #1e3a8a; padding: 8px 12px; margin-bottom: 12px; font-weight: 700; font-size: 12.5px; color: #1e293b; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #ffffff; }
    .kpi-label { font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 18px; font-weight: 800; color: #0f172a; margin-top: 2px; font-family: monospace; }
    h4 { font-size: 11px; text-transform: uppercase; color: #334155; margin: 12px 0 6px; letter-spacing: 0.4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th { background: #1e3a8a; color: #ffffff; text-align: left; padding: 6px 8px; font-size: 9.5px; text-transform: uppercase; }
    td { border-bottom: 1px solid #e2e8f0; padding: 5px 8px; font-size: 10px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .right { text-align: right; }
    .badge { padding: 2px 6px; border-radius: 999px; font-size: 9px; font-weight: 700; display: inline-block; }
    .badge.ok { background: #dcfce7; color: #166534; }
    .badge.warn { background: #fef3c7; color: #92400e; }
    .badge.muted { background: #e2e8f0; color: #334155; }
    .footer { margin-top: 14px; padding-top: 8px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; font-size: 9.5px; color: #64748b; }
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
