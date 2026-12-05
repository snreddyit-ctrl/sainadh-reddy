import { formatCurrency, formatDate } from './format';

export interface PrintableDayWiseRow {
  date: string;
  invoiceCount: number;
  invoiceAmount: number;
  paymentCount: number;
  collectedAmount: number;
  netDifference: number;
}

function escapeHtml(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Prints a formatted Day-wise Invoice Amount & Amount Collected statement
 * using a hidden same-origin iframe (avoids popup blockers & window.open).
 */
export function printDayWiseStatement(params: {
  rows: PrintableDayWiseRow[];
  totalBills: number;
  totalInvoiceAmount: number;
  totalPayments: number;
  totalCollectedAmount: number;
  routeLabel: string;
  rangeLabel: string;
}): boolean {
  const {
    rows,
    totalBills,
    totalInvoiceAmount,
    totalPayments,
    totalCollectedAmount,
    routeLabel,
    rangeLabel,
  } = params;

  if (!rows.length) return false;

  const now = new Date();
  const printDateStr = now.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const printTimeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const netTotal = totalInvoiceAmount - totalCollectedAmount;

  const tableRowsHtml = rows
    .map((row, idx) => {
      const displayDate = formatDate(row.date) || row.date;
      const diffColor =
        row.netDifference > 0 ? '#b91c1c' : row.netDifference < 0 ? '#047857' : '#334155';
      const diffPrefix = row.netDifference > 0 ? '+' : '';
      return `
        <tr>
          <td style="text-align: center; width: 42px;">${idx + 1}</td>
          <td style="font-weight: 700;">${escapeHtml(displayDate)}</td>
          <td style="text-align: center;">${row.invoiceCount}</td>
          <td style="text-align: right; font-weight: 700; color: #1d4ed8;">${formatCurrency(row.invoiceAmount)}</td>
          <td style="text-align: center;">${row.paymentCount}</td>
          <td style="text-align: right; font-weight: 700; color: #047857;">${formatCurrency(row.collectedAmount)}</td>
          <td style="text-align: right; font-weight: 700; color: ${diffColor};">${diffPrefix}${formatCurrency(row.netDifference)}</td>
        </tr>
      `;
    })
    .join('');

  const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Day-wise Invoice & Collection Statement - Vijaya Agencies</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm 10mm;
    }
    * {
      box-sizing: border-box;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
    }
    body {
      margin: 0;
      padding: 6px;
      color: #0f172a;
      background: #fff;
      font-size: 11px;
      line-height: 1.3;
    }
    .header-container {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 6px;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .company-title {
      font-size: 18px;
      font-weight: 800;
      letter-spacing: 0.4px;
      text-transform: uppercase;
      margin: 0 0 2px 0;
    }
    .report-subtitle {
      font-size: 11.5px;
      font-weight: 700;
      color: #1e40af;
      margin: 0;
    }
    .meta-info {
      text-align: right;
      font-size: 10px;
      color: #475569;
    }
    .summary-strip {
      display: flex;
      gap: 10px;
      margin-bottom: 10px;
    }
    .summary-box {
      flex: 1;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 6px 8px;
      background: #f8fafc;
    }
    .summary-label {
      font-size: 9px;
      text-transform: uppercase;
      color: #64748b;
      font-weight: 700;
    }
    .summary-value {
      font-size: 13px;
      font-weight: 800;
      margin-top: 2px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10.5px;
    }
    thead {
      display: table-header-group;
    }
    tfoot {
      display: table-footer-group;
    }
    th {
      background: #f1f5f9;
      color: #0f172a;
      font-weight: 800;
      text-transform: uppercase;
      font-size: 9px;
      padding: 6px 5px;
      border: 1px solid #64748b;
    }
    td {
      padding: 5px;
      border: 1px solid #94a3b8;
      vertical-align: middle;
    }
    tr:nth-child(even) {
      background: #f8fafc;
    }
    .tfoot-row td {
      background: #f1f5f9;
      font-weight: 800;
      border-top: 2px solid #0f172a;
      border-bottom: 2px solid #0f172a;
      font-size: 11px;
      padding: 6px 5px;
    }
    .footer-note {
      margin-top: 8px;
      border-top: 1px dashed #cbd5e1;
      padding-top: 4px;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
    }
    @media print {
      tr {
        page-break-inside: avoid;
        break-inside: avoid;
      }
    }
  </style>
</head>
<body>
  <div class="header-container">
    <div>
      <h1 class="company-title">VIJAYA AGENCIES</h1>
      <h2 class="report-subtitle">DAY-WISE INVOICE &amp; COLLECTION SUMMARY</h2>
    </div>
    <div class="meta-info">
      <div><strong>Route:</strong> ${escapeHtml(routeLabel)}</div>
      <div><strong>Period:</strong> ${escapeHtml(rangeLabel)}</div>
      <div><strong>Printed:</strong> ${printDateStr} ${printTimeStr}</div>
    </div>
  </div>

  <div class="summary-strip">
    <div class="summary-box">
      <div class="summary-label">Total Invoiced (${totalBills} Bills)</div>
      <div class="summary-value" style="color: #1d4ed8;">${formatCurrency(totalInvoiceAmount)}</div>
    </div>
    <div class="summary-box">
      <div class="summary-label">Total Collected (${totalPayments} Payments)</div>
      <div class="summary-value" style="color: #047857;">${formatCurrency(totalCollectedAmount)}</div>
    </div>
    <div class="summary-box">
      <div class="summary-label">Net Difference (Invoiced - Collected)</div>
      <div class="summary-value" style="color: ${netTotal > 0 ? '#b91c1c' : '#047857'};">${netTotal > 0 ? '+' : ''}${formatCurrency(netTotal)}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="text-align: center;">SL.NO</th>
        <th style="text-align: left;">Date</th>
        <th style="text-align: center;">Bills</th>
        <th style="text-align: right;">Day-wise Invoice Amount</th>
        <th style="text-align: center;">Payments</th>
        <th style="text-align: right;">Day-wise Amount Collected</th>
        <th style="text-align: right;">Net Difference</th>
      </tr>
    </thead>
    <tbody>
      ${tableRowsHtml}
    </tbody>
    <tfoot>
      <tr class="tfoot-row">
        <td colspan="2">TOTAL (${rows.length} DAYS)</td>
        <td style="text-align: center;">${totalBills}</td>
        <td style="text-align: right; color: #1d4ed8;">${formatCurrency(totalInvoiceAmount)}</td>
        <td style="text-align: center;">${totalPayments}</td>
        <td style="text-align: right; color: #047857;">${formatCurrency(totalCollectedAmount)}</td>
        <td style="text-align: right; color: ${netTotal > 0 ? '#b91c1c' : '#047857'};">${netTotal > 0 ? '+' : ''}${formatCurrency(netTotal)}</td>
      </tr>
    </tfoot>
  </table>

  <div class="footer-note">
    <div>VIJAYA AGENCIES — Day-wise Billing &amp; Cash Collection Ledger</div>
    <div>Generated on ${printDateStr} at ${printTimeStr}</div>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';
  document.body.appendChild(iframe);

  const iframeDoc = iframe.contentWindow?.document;
  if (!iframeDoc) {
    document.body.removeChild(iframe);
    return false;
  }

  iframeDoc.open();
  iframeDoc.write(htmlContent);
  iframeDoc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    }
  }, 250);

  return true;
}
