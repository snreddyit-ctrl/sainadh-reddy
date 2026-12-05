import { InvoiceStatus } from '../types';

/**
 * Format numbers into Indian Rupee notation (e.g. ₹10,000, ₹1,50,000)
 */
export function formatCurrency(amount: number | string | undefined | null): string {
  const num = typeof amount === 'string' ? parseFloat(amount) || 0 : Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(num);
}

/**
 * Calculate amount pending and status based on bill amount and amount paid
 */
export function calculateInvoiceCalculations(
  billAmount: number,
  amountPaid: number
): { amountPending: number; status: InvoiceStatus } {
  const safeBillAmount = Math.max(0, Number(billAmount) || 0);
  const safeAmountPaid = Math.max(0, Number(amountPaid) || 0);
  
  const amountPending = Math.max(0, safeBillAmount - safeAmountPaid);

  let status: InvoiceStatus = 'Pending';
  if (safeAmountPaid === 0) {
    status = 'Pending';
  } else if (safeAmountPaid > 0 && safeAmountPaid < safeBillAmount) {
    status = 'Part Paid';
  } else if (safeAmountPaid >= safeBillAmount) {
    status = 'Paid';
  }

  return {
    amountPending,
    status,
  };
}

/**
 * Validate that Bill No contains only numeric characters
 */
export function validateBillNumber(billNo: string): { isValid: boolean; error?: string } {
  const trimmed = billNo.trim();
  if (!trimmed) {
    return { isValid: false, error: 'Bill No is required' };
  }
  if (!/^\d+$/.test(trimmed)) {
    return { isValid: false, error: 'Bill No must contain numbers only (no letters, spaces, or special characters)' };
  }
  return { isValid: true };
}

/**
 * Format date string to display format (e.g., 21 Aug 2026)
 */
export function formatDate(dateString: string): string {
  if (!dateString) return '';
  try {
    const parts = dateString.split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day);
      if (!isNaN(d.getTime())) {
        return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
      }
    }
    const d = new Date(dateString);
    if (!isNaN(d.getTime())) {
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  } catch (e) {
    // fallback
  }
  return dateString;
}

/**
 * Get today's date formatted as YYYY-MM-DD for input[type="date"]
 */
export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Calculate due days from invoice billDate to current date (today - billDate)
 */
export function calculateDueDays(dateString: string, referenceDate: Date = new Date()): number | null {
  if (!dateString || typeof dateString !== 'string') return null;

  const trimmed = dateString.trim();
  if (!trimmed) return null;

  let billDateMidnight: Date | null = null;

  // Handle YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) {
      billDateMidnight = d;
    }
  } else {
    // Handle DD/MM/YYYY or DD-MM-YYYY
    const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
    if (dmyMatch) {
      const day = parseInt(dmyMatch[1], 10);
      const month = parseInt(dmyMatch[2], 10) - 1;
      const year = parseInt(dmyMatch[3], 10);
      const d = new Date(year, month, day);
      if (!isNaN(d.getTime())) {
        billDateMidnight = d;
      }
    } else {
      const parsed = new Date(trimmed);
      if (!isNaN(parsed.getTime())) {
        billDateMidnight = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
      }
    }
  }

  if (!billDateMidnight) return null;

  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const diffMs = todayMidnight.getTime() - billDateMidnight.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));
  return Math.max(0, diffDays);
}

/**
 * Normalize various date string formats (YYYY-MM-DD, ISO timestamps, DD/MM/YYYY) into canonical YYYY-MM-DD
 */
export function normalizeDateKey(dateString?: string | null): string {
  if (!dateString || typeof dateString !== 'string') return '';
  const trimmed = dateString.trim();
  if (!trimmed) return '';

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
  if (isoMatch) {
    const year = isoMatch[1];
    const month = isoMatch[2].padStart(2, '0');
    const day = isoMatch[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const day = dmyMatch[1].padStart(2, '0');
    const month = dmyMatch[2].padStart(2, '0');
    const year = dmyMatch[3];
    return `${year}-${month}-${day}`;
  }

  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    const year = parsed.getFullYear();
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return '';
}

