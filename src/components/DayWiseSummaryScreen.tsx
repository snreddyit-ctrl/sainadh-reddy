import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  Receipt,
  CheckCircle2,
  Download,
  Printer,
  ChevronDown,
  ChevronUp,
  ArrowUpDown,
  Filter,
  RotateCcw,
  BarChart3,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { Invoice, PaymentRecord } from '../types';
import {
  formatCurrency,
  formatDate,
  getTodayDateString,
  normalizeDateKey,
} from '../utils/format';
import { printDayWiseStatement } from '../utils/printDayWiseSummary';
import { useAuth } from '../context/AuthContext';

interface DayWiseSummaryScreenProps {
  invoices: Invoice[];
  payments: PaymentRecord[];
  roots: string[];
  onSelectInvoice: (invoice: Invoice) => void;
}

type DatePreset = 'all' | 'today' | 'last7' | 'this_month' | 'last_month' | 'custom';

interface ReconciledPaymentEntry {
  id: string;
  billNo: string;
  root: string;
  paymentDate: string;
  amount: number;
  paymentMode: string;
  notes?: string;
  isAdjusted?: boolean;
}

interface DailySummaryRow {
  date: string;
  invoiceCount: number;
  invoiceAmount: number;
  paymentCount: number;
  collectedAmount: number;
  netDifference: number;
  invoicesOnDay: Invoice[];
  paymentsOnDay: ReconciledPaymentEntry[];
}

function getMonthRange(offsetMonths = 0): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offsetMonths + 1, 0);
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { from: fmt(start), to: fmt(end) };
}

function getDaysAgoString(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function escapeCsvValue(val: string | number): string {
  const s = String(val ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const DayWiseSummaryScreen: React.FC<DayWiseSummaryScreenProps> = ({
  invoices,
  payments,
  roots,
  onSelectInvoice,
}) => {
  const { hasActionAccess } = useAuth();
  const canExportReports = hasActionAccess('canExportReports');
  const todayStr = getTodayDateString();

  const [preset, setPreset] = useState<DatePreset>('all');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [rootFilter, setRootFilter] = useState<string>('All');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [expandedDate, setExpandedDate] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const applyPreset = (next: DatePreset) => {
    setPreset(next);
    if (next === 'all') {
      setFromDate('');
      setToDate('');
    } else if (next === 'today') {
      setFromDate(todayStr);
      setToDate(todayStr);
    } else if (next === 'last7') {
      setFromDate(getDaysAgoString(6));
      setToDate(todayStr);
    } else if (next === 'this_month') {
      const { from, to } = getMonthRange(0);
      setFromDate(from);
      setToDate(to);
    } else if (next === 'last_month') {
      const { from, to } = getMonthRange(-1);
      setFromDate(from);
      setToDate(to);
    }
  };

  // Build lookup of all active invoices by normalized billNo
  const invoiceByBillNo = useMemo(() => {
    const map = new Map<string, Invoice>();
    invoices.forEach((inv) => {
      const key = String(inv.billNo || '').trim();
      if (key) map.set(key, inv);
    });
    return map;
  }, [invoices]);

  // Reconcile active invoices and payments (scoped by rootFilter, before date range slicing)
  const { allDailyRowsMap, todayInvoiceStats, todayCollectedStats } = useMemo(() => {
    const routeFilteredInvoices = invoices.filter((inv) =>
      rootFilter === 'All'
        ? true
        : (inv.root || '').trim().toLowerCase() === rootFilter.trim().toLowerCase()
    );

    const activeBillMap = new Map<string, Invoice>();
    routeFilteredInvoices.forEach((inv) => {
      const key = String(inv.billNo || '').trim();
      if (key) activeBillMap.set(key, inv);
    });

    // Group existing payment docs by billNo
    const paymentsByBill = new Map<string, PaymentRecord[]>();
    payments.forEach((p) => {
      const bNo = String(p.billNo || '').trim();
      if (!bNo || !activeBillMap.has(bNo)) return;
      const list = paymentsByBill.get(bNo) || [];
      list.push(p);
      paymentsByBill.set(bNo, list);
    });

    const dailyMap = new Map<string, DailySummaryRow>();
    const ensureDay = (dateKey: string): DailySummaryRow => {
      let existing = dailyMap.get(dateKey);
      if (!existing) {
        existing = {
          date: dateKey,
          invoiceCount: 0,
          invoiceAmount: 0,
          paymentCount: 0,
          collectedAmount: 0,
          netDifference: 0,
          invoicesOnDay: [],
          paymentsOnDay: [],
        };
        dailyMap.set(dateKey, existing);
      }
      return existing;
    };

    // 1. Aggregate Day-wise Invoice Amount by billDate
    routeFilteredInvoices.forEach((inv) => {
      const dateKey =
        normalizeDateKey(inv.billDate) || normalizeDateKey(inv.updatedAt) || todayStr;
      const day = ensureDay(dateKey);
      day.invoiceCount += 1;
      day.invoiceAmount += Number(inv.billAmount) || 0;
      day.invoicesOnDay.push(inv);

      // Reconcile logged payments for this invoice against inv.amountPaid
      const loggedPayments = [...(paymentsByBill.get(inv.billNo) || [])].sort((a, b) =>
        a.paymentDate.localeCompare(b.paymentDate)
      );

      let remainingPaidBudget = Math.max(0, Number(inv.amountPaid) || 0);

      for (const lp of loggedPayments) {
        if (remainingPaidBudget <= 0) break;
        const amt = Math.min(Number(lp.amount) || 0, remainingPaidBudget);
        if (amt <= 0) continue;
        remainingPaidBudget -= amt;

        const payDateKey = normalizeDateKey(lp.paymentDate) || dateKey;
        const payDay = ensureDay(payDateKey);
        payDay.paymentCount += 1;
        payDay.collectedAmount += amt;
        payDay.paymentsOnDay.push({
          id: lp.id,
          billNo: inv.billNo,
          root: inv.root || lp.root || 'Unassigned',
          paymentDate: payDateKey,
          amount: amt,
          paymentMode: lp.paymentMode || 'Cash',
          notes: lp.notes || '',
        });
      }

      // If invoice has paid amount without corresponding payment logs (e.g. legacy import or manual edit),
      // attribute the unlogged balance to the invoice's billDate so totals always stay 100% accurate.
      if (remainingPaidBudget > 0.001) {
        const payDay = ensureDay(dateKey);
        payDay.paymentCount += 1;
        payDay.collectedAmount += remainingPaidBudget;
        payDay.paymentsOnDay.push({
          id: `adj-${inv.billNo}`,
          billNo: inv.billNo,
          root: inv.root || 'Unassigned',
          paymentDate: dateKey,
          amount: remainingPaidBudget,
          paymentMode: 'Direct Paid',
          notes: 'Recorded paid on invoice',
          isAdjusted: true,
        });
      }
    });

    dailyMap.forEach((row) => {
      row.netDifference = row.invoiceAmount - row.collectedAmount;
      row.invoicesOnDay.sort((a, b) =>
        a.billNo.localeCompare(b.billNo, undefined, { numeric: true })
      );
      row.paymentsOnDay.sort((a, b) =>
        a.billNo.localeCompare(b.billNo, undefined, { numeric: true })
      );
    });

    const todayRow = dailyMap.get(todayStr);

    return {
      allDailyRowsMap: dailyMap,
      todayInvoiceStats: {
        count: todayRow?.invoiceCount || 0,
        amount: todayRow?.invoiceAmount || 0,
      },
      todayCollectedStats: {
        count: todayRow?.paymentCount || 0,
        amount: todayRow?.collectedAmount || 0,
      },
    };
  }, [invoices, payments, rootFilter, todayStr]);

  // Filter by selected From / To dates and sort
  const filteredRows = useMemo(() => {
    const rows: DailySummaryRow[] = [];
    allDailyRowsMap.forEach((row) => {
      if (fromDate && row.date < fromDate) return;
      if (toDate && row.date > toDate) return;
      rows.push(row);
    });

    rows.sort((a, b) =>
      sortOrder === 'desc' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)
    );
    return rows;
  }, [allDailyRowsMap, fromDate, toDate, sortOrder]);

  // Period Totals
  const periodTotals = useMemo(() => {
    return filteredRows.reduce(
      (acc, row) => {
        acc.totalBills += row.invoiceCount;
        acc.totalInvoiceAmount += row.invoiceAmount;
        acc.totalPayments += row.paymentCount;
        acc.totalCollectedAmount += row.collectedAmount;
        return acc;
      },
      {
        totalBills: 0,
        totalInvoiceAmount: 0,
        totalPayments: 0,
        totalCollectedAmount: 0,
      }
    );
  }, [filteredRows]);

  const periodNetDifference = periodTotals.totalInvoiceAmount - periodTotals.totalCollectedAmount;

  // Chart data: chronological ascending, capped at latest 14 active days in range for crisp bar readability
  const chartData = useMemo(() => {
    const asc = [...filteredRows].sort((a, b) => a.date.localeCompare(b.date));
    const slice = asc.length > 14 ? asc.slice(asc.length - 14) : asc;
    return slice.map((r) => ({
      date: r.date,
      shortDate: formatDate(r.date).replace(/\s\d{4}$/, ''), // e.g., "05 Dec"
      invoiceAmount: r.invoiceAmount,
      collectedAmount: r.collectedAmount,
      invoiceCount: r.invoiceCount,
      paymentCount: r.paymentCount,
    }));
  }, [filteredRows]);

  const rangeLabel = useMemo(() => {
    if (preset === 'today') return `Today (${formatDate(todayStr)})`;
    if (fromDate && toDate) return `${formatDate(fromDate)} to ${formatDate(toDate)}`;
    if (fromDate) return `From ${formatDate(fromDate)}`;
    if (toDate) return `Up to ${formatDate(toDate)}`;
    return 'All Dates';
  }, [preset, fromDate, toDate, todayStr]);

  const handleExportCsv = () => {
    if (!canExportReports || filteredRows.length === 0) return;

    const headers = [
      'Date',
      'Formatted Date',
      'Bills Count',
      'Day-wise Invoice Amount',
      'Payments Count',
      'Day-wise Amount Collected',
      'Net Difference (Invoiced - Collected)',
    ];

    const lines = [
      headers.map(escapeCsvValue).join(','),
      ...filteredRows.map((r) =>
        [
          r.date,
          formatDate(r.date) || r.date,
          r.invoiceCount,
          r.invoiceAmount,
          r.paymentCount,
          r.collectedAmount,
          r.netDifference,
        ]
          .map(escapeCsvValue)
          .join(',')
      ),
      [
        'TOTAL',
        `${filteredRows.length} Days`,
        periodTotals.totalBills,
        periodTotals.totalInvoiceAmount,
        periodTotals.totalPayments,
        periodTotals.totalCollectedAmount,
        periodNetDifference,
      ]
        .map(escapeCsvValue)
        .join(','),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vijaya-day-wise-summary-${todayStr}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatusNotice('Day-wise summary CSV downloaded.');
    setTimeout(() => setStatusNotice(null), 3000);
  };

  const handlePrint = () => {
    if (!canExportReports || filteredRows.length === 0) return;
    const ok = printDayWiseStatement({
      rows: filteredRows,
      totalBills: periodTotals.totalBills,
      totalInvoiceAmount: periodTotals.totalInvoiceAmount,
      totalPayments: periodTotals.totalPayments,
      totalCollectedAmount: periodTotals.totalCollectedAmount,
      routeLabel: rootFilter === 'All' ? 'All Delivery Roots' : rootFilter,
      rangeLabel,
    });
    if (!ok) {
      setStatusNotice('Unable to initialize print frame in this browser.');
      setTimeout(() => setStatusNotice(null), 3500);
    }
  };

  const availableRoots = useMemo(() => {
    const set = new Set<string>(roots);
    invoices.forEach((i) => {
      if (i.root && i.root.trim()) set.add(i.root.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [roots, invoices]);

  return (
    <div className="space-y-5 pb-12 animate-fadeIn">
      {/* Header Banner */}
      <div className="bg-white/95 backdrop-blur-md p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-blue-700" />
            Day-wise Invoice &amp; Collection
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track daily billed invoice amounts alongside daily cash &amp; payment collections
          </p>
        </div>

        {canExportReports && (
          <div className="flex items-center gap-2 self-start sm:self-auto">
            <button
              type="button"
              onClick={handlePrint}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-600" />
              Print
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors shadow-xs disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        )}
      </div>

      {statusNotice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between">
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="underline text-emerald-700 hover:text-emerald-900 ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top KPI Cards: Today's Snapshot */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="bg-white/95 p-4 rounded-2xl border border-blue-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-blue-700 uppercase tracking-wider">
              Today&apos;s Invoice Amount
            </span>
            <Receipt className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">
            {formatCurrency(todayInvoiceStats.amount)}
          </p>
          <p className="text-[11px] text-slate-500 font-medium">
            {todayInvoiceStats.count} {todayInvoiceStats.count === 1 ? 'bill' : 'bills'} on{' '}
            {formatDate(todayStr)}
          </p>
        </div>

        <div className="bg-white/95 p-4 rounded-2xl border border-emerald-200/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
              Today&apos;s Collected
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-700">
            {formatCurrency(todayCollectedStats.amount)}
          </p>
          <p className="text-[11px] text-slate-500 font-medium">
            {todayCollectedStats.count}{' '}
            {todayCollectedStats.count === 1 ? 'payment' : 'payments'} received today
          </p>
        </div>
      </div>

      {/* Filters Panel */}
      <div className="bg-white/95 p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
            <Filter className="w-3.5 h-3.5 text-blue-600" />
            <span>Filter Period &amp; Route</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'today', label: 'Today' },
                { id: 'last7', label: 'Last 7 Days' },
                { id: 'this_month', label: 'This Month' },
                { id: 'last_month', label: 'Last Month' },
              ] as { id: DatePreset; label: string }[]
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => applyPreset(btn.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                  preset === btn.id
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPreset('custom');
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPreset('custom');
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
              Delivery Route
            </label>
            <select
              value={rootFilter}
              onChange={(e) => setRootFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="All">All Routes ({availableRoots.length})</option>
              {availableRoots.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end gap-2">
            <button
              type="button"
              onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 transition-colors cursor-pointer"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
            </button>

            {(preset !== 'all' || rootFilter !== 'All' || fromDate || toDate) && (
              <button
                type="button"
                onClick={() => {
                  applyPreset('all');
                  setRootFilter('All');
                  setExpandedDate(null);
                }}
                title="Reset filters"
                className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Comparison Bar Chart */}
      {chartData.length > 0 && (
        <div className="bg-white/95 p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div>
              <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-blue-600" />
                Daily Invoice vs. Collection Trend
              </h3>
              <p className="text-[11px] text-slate-500">
                {filteredRows.length > 14
                  ? 'Showing the latest 14 active days in the selected range'
                  : `Comparing billed invoice amount vs. collected amount across ${chartData.length} day(s)`}
              </p>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fontSize: 11, fill: '#475569', fontWeight: 600 }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  tickFormatter={(val) =>
                    val >= 1000 ? `₹${Math.round(val / 1000)}k` : `₹${val}`
                  }
                />
                <Tooltip
                  formatter={(value: any, name: any) => [formatCurrency(Number(value)), String(name)]}
                  labelFormatter={(label, payload) => {
                    const raw = payload?.[0]?.payload?.date;
                    return raw ? `${formatDate(raw)} (${raw})` : String(label);
                  }}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderRadius: '10px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                    boxShadow: '0 4px 12px rgb(0 0 0 / 0.08)',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px', fontWeight: 600 }} />
                <Bar
                  dataKey="invoiceAmount"
                  name="Day-wise Invoice Amount"
                  fill="#2563eb"
                  radius={[5, 5, 0, 0]}
                />
                <Bar
                  dataKey="collectedAmount"
                  name="Day-wise Amount Collected"
                  fill="#10b981"
                  radius={[5, 5, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Day-wise Summary Table & Drilldown */}
      <div className="bg-white/95 rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
              Day-by-Day Ledger ({filteredRows.length} {filteredRows.length === 1 ? 'Day' : 'Days'})
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Click any date row to view individual bills raised and payments collected on that day
            </p>
          </div>
        </div>

        {filteredRows.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <CalendarDays className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-slate-700">No activity found for this filter</p>
            <p className="text-xs text-slate-500">
              Try choosing &ldquo;All Time&rdquo; or clearing the route / date filters.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold uppercase border-b border-slate-200">
                  <tr>
                    <th className="p-3.5">Date</th>
                    <th className="p-3.5 text-center">Bills</th>
                    <th className="p-3.5 text-right">Day-wise Invoice Amount</th>
                    <th className="p-3.5 text-center">Payments</th>
                    <th className="p-3.5 text-right">Day-wise Amount Collected</th>
                    <th className="p-3.5 text-right">Net Difference</th>
                    <th className="p-3.5 text-center w-20">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map((row) => {
                    const isExpanded = expandedDate === row.date;
                    const isToday = row.date === todayStr;

                    return (
                      <React.Fragment key={row.date}>
                        <tr
                          onClick={() => setExpandedDate(isExpanded ? null : row.date)}
                          className={`cursor-pointer transition-colors ${
                            isExpanded ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="p-3.5">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">
                                {formatDate(row.date) || row.date}
                              </span>
                              {isToday && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-bold uppercase">
                                  Today
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">{row.date}</div>
                          </td>
                          <td className="p-3.5 text-center font-semibold text-slate-700">
                            {row.invoiceCount}
                          </td>
                          <td className="p-3.5 text-right font-bold text-blue-700">
                            {formatCurrency(row.invoiceAmount)}
                          </td>
                          <td className="p-3.5 text-center font-semibold text-slate-700">
                            {row.paymentCount}
                          </td>
                          <td className="p-3.5 text-right font-bold text-emerald-600">
                            {formatCurrency(row.collectedAmount)}
                          </td>
                          <td
                            className={`p-3.5 text-right font-bold ${
                              row.netDifference > 0
                                ? 'text-red-600'
                                : row.netDifference < 0
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {row.netDifference > 0 ? '+' : ''}
                            {formatCurrency(row.netDifference)}
                          </td>
                          <td className="p-3.5 text-center">
                            <button
                              type="button"
                              aria-label={`Toggle details for ${row.date}`}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr className="bg-slate-50/80">
                            <td colSpan={7} className="p-4">
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                {/* Bills Created on Date */}
                                <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                    <span className="text-[11px] font-bold text-blue-700 uppercase">
                                      Invoices Billed ({row.invoicesOnDay.length})
                                    </span>
                                    <span className="text-xs font-extrabold text-blue-700">
                                      {formatCurrency(row.invoiceAmount)}
                                    </span>
                                  </div>
                                  {row.invoicesOnDay.length === 0 ? (
                                    <p className="text-xs text-slate-400 py-2">
                                      No invoices billed on this date.
                                    </p>
                                  ) : (
                                    <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                                      {row.invoicesOnDay.map((inv) => (
                                        <button
                                          key={inv.billNo}
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onSelectInvoice(inv);
                                          }}
                                          className="w-full py-2 px-1.5 flex items-center justify-between hover:bg-blue-50/60 rounded-lg text-left transition-colors cursor-pointer"
                                        >
                                          <div className="min-w-0">
                                            <div className="font-bold text-slate-900 text-xs">
                                              Bill #{inv.billNo}
                                            </div>
                                            <div className="text-[10px] text-slate-500 truncate">
                                              {inv.root || 'Unassigned'} • {inv.status}
                                            </div>
                                          </div>
                                          <div className="text-right shrink-0 ml-2">
                                            <div className="font-bold text-blue-700 text-xs">
                                              {formatCurrency(inv.billAmount)}
                                            </div>
                                            <div className="text-[10px] text-slate-400">
                                              Paid: {formatCurrency(inv.amountPaid)}
                                            </div>
                                          </div>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>

                                {/* Payments Collected on Date */}
                                <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
                                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                                    <span className="text-[11px] font-bold text-emerald-700 uppercase">
                                      Amount Collected ({row.paymentsOnDay.length})
                                    </span>
                                    <span className="text-xs font-extrabold text-emerald-700">
                                      {formatCurrency(row.collectedAmount)}
                                    </span>
                                  </div>
                                  {row.paymentsOnDay.length === 0 ? (
                                    <p className="text-xs text-slate-400 py-2">
                                      No collections recorded on this date.
                                    </p>
                                  ) : (
                                    <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                                      {row.paymentsOnDay.map((p) => {
                                        const linkedInv = invoiceByBillNo.get(p.billNo);
                                        return (
                                          <button
                                            key={p.id}
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              if (linkedInv) onSelectInvoice(linkedInv);
                                            }}
                                            className="w-full py-2 px-1.5 flex items-center justify-between hover:bg-emerald-50/60 rounded-lg text-left transition-colors cursor-pointer"
                                          >
                                            <div className="min-w-0">
                                              <div className="font-bold text-slate-900 text-xs">
                                                Bill #{p.billNo}
                                              </div>
                                              <div className="text-[10px] text-slate-500 truncate">
                                                {p.root} • {p.paymentMode}
                                                {p.notes ? ` (${p.notes})` : ''}
                                              </div>
                                            </div>
                                            <div className="font-bold text-emerald-600 text-xs shrink-0 ml-2">
                                              +{formatCurrency(p.amount)}
                                            </div>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-extrabold text-slate-900">
                  <tr>
                    <td className="p-3.5">TOTAL ({filteredRows.length} Days)</td>
                    <td className="p-3.5 text-center">{periodTotals.totalBills}</td>
                    <td className="p-3.5 text-right text-blue-700">
                      {formatCurrency(periodTotals.totalInvoiceAmount)}
                    </td>
                    <td className="p-3.5 text-center">{periodTotals.totalPayments}</td>
                    <td className="p-3.5 text-right text-emerald-700">
                      {formatCurrency(periodTotals.totalCollectedAmount)}
                    </td>
                    <td
                      className={`p-3.5 text-right ${
                        periodNetDifference > 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {periodNetDifference > 0 ? '+' : ''}
                      {formatCurrency(periodNetDifference)}
                    </td>
                    <td className="p-3.5" />
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredRows.map((row) => {
                const isExpanded = expandedDate === row.date;
                const isToday = row.date === todayStr;

                return (
                  <div key={row.date} className="p-3.5 space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setExpandedDate(isExpanded ? null : row.date)}
                      className="w-full text-left space-y-2 cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">
                            {formatDate(row.date) || row.date}
                          </span>
                          {isToday && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 text-[10px] font-bold uppercase">
                              Today
                            </span>
                          )}
                        </div>
                        <span className="text-slate-400">
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4" />
                          ) : (
                            <ChevronDown className="w-4 h-4" />
                          )}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-blue-50/70 rounded-xl p-2.5 border border-blue-100">
                          <div className="text-[10px] font-bold text-blue-700 uppercase">
                            Invoiced ({row.invoiceCount} bills)
                          </div>
                          <div className="text-sm font-extrabold text-blue-800 mt-0.5">
                            {formatCurrency(row.invoiceAmount)}
                          </div>
                        </div>
                        <div className="bg-emerald-50/70 rounded-xl p-2.5 border border-emerald-100">
                          <div className="text-[10px] font-bold text-emerald-700 uppercase">
                            Collected ({row.paymentCount} pmts)
                          </div>
                          <div className="text-sm font-extrabold text-emerald-700 mt-0.5">
                            {formatCurrency(row.collectedAmount)}
                          </div>
                        </div>
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="pt-2 space-y-2.5 border-t border-slate-100">
                        <div>
                          <div className="text-[10px] font-bold text-blue-700 uppercase mb-1">
                            Invoices Billed ({row.invoicesOnDay.length})
                          </div>
                          {row.invoicesOnDay.length === 0 ? (
                            <p className="text-[11px] text-slate-400">No invoices billed.</p>
                          ) : (
                            <div className="space-y-1">
                              {row.invoicesOnDay.map((inv) => (
                                <button
                                  key={inv.billNo}
                                  type="button"
                                  onClick={() => onSelectInvoice(inv)}
                                  className="w-full p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-left"
                                >
                                  <span className="text-xs font-bold text-slate-800">
                                    #{inv.billNo} ({inv.root})
                                  </span>
                                  <span className="text-xs font-bold text-blue-700">
                                    {formatCurrency(inv.billAmount)}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <div className="text-[10px] font-bold text-emerald-700 uppercase mb-1">
                            Payments Collected ({row.paymentsOnDay.length})
                          </div>
                          {row.paymentsOnDay.length === 0 ? (
                            <p className="text-[11px] text-slate-400">No payments collected.</p>
                          ) : (
                            <div className="space-y-1">
                              {row.paymentsOnDay.map((p) => {
                                const linkedInv = invoiceByBillNo.get(p.billNo);
                                return (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => linkedInv && onSelectInvoice(linkedInv)}
                                    className="w-full p-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-left"
                                  >
                                    <span className="text-xs font-bold text-slate-800">
                                      #{p.billNo} ({p.paymentMode})
                                    </span>
                                    <span className="text-xs font-bold text-emerald-700">
                                      +{formatCurrency(p.amount)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
