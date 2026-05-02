import { AIResponse } from "./types.ts";

/**
 * Offline regex-based transaction parser.
 * Handles common natural language inputs when Groq API is unavailable.
 */
export function parseOffline(input: string): AIResponse | null {
  const text = input.trim().toLowerCase();
  
  // Extract amounts - handles "5000", "5k", "5,000", "50k", "200k", etc.
  const amountMatch = text.match(/(\d[\d,]*\.?\d*)\s*k\b/i) || text.match(/(\d[\d,]*\.?\d*)/);
  if (!amountMatch) return null;
  
  let amount = parseFloat(amountMatch[1].replace(/,/g, ''));
  // If "k" suffix was used, multiply by 1000
  if (text.match(new RegExp(amountMatch[1].replace(/,/g, '') + '\\s*k\\b', 'i'))) {
    amount *= 1000;
  }
  
  if (amount <= 0 || isNaN(amount)) return null;

  // --- INCOME patterns ---
  // "Sold X for Y", "Received Y from X", "Earned Y", "Got Y from X"
  const incomePatterns = [
    /\b(?:sold|sell)\s+(.+?)\s+(?:for|at)\s+/i,
    /\b(?:received|got|earned)\s+/i,
    /\bincome\s+/i,
  ];
  
  for (const pattern of incomePatterns) {
    if (pattern.test(text)) {
      const itemMatch = text.match(/\b(?:sold|sell)\s+(.+?)\s+(?:for|at)\s+/i);
      const fromMatch = text.match(/\b(?:from)\s+(\w[\w\s]*)/i);
      return {
        intent: 'RECORD',
        transaction: {
          type: 'INCOME' as any,
          amount,
          category: 'Sales',
          counterparty: fromMatch ? capitalize(fromMatch[1].trim()) : 'Customer',
          description: capitalize(input.trim()),
        }
      };
    }
  }

  // --- DEBT PAYMENT patterns ---
  // "X paid Y", "X repaid Y", "received Y from X (debt)"
  const debtPaymentPatterns = [
    /^(\w[\w\s]*?)\s+(?:paid|repaid|returned)\s+/i,
    /\bdebt\s*payment\b/i,
  ];
  
  for (const pattern of debtPaymentPatterns) {
    const match = text.match(pattern);
    if (match) {
      // Don't match "I paid" or "Paid for" (those are expenses)
      if (match[1] && /^(i|paid)$/i.test(match[1].trim())) continue;
      const counterparty = match[1] ? capitalize(match[1].trim()) : 'Unknown';
      return {
        intent: 'RECORD',
        transaction: {
          type: 'DEBT_PAYMENT' as any,
          amount,
          category: 'Debt Payment',
          counterparty,
          description: capitalize(input.trim()),
        }
      };
    }
  }

  // --- DEBT patterns ---
  // "Lent Y to X", "Loaned Y to X", "Gave X Y on credit"
  const debtPatterns = [
    /\b(?:lent|loaned|lend|loan)\s+/i,
    /\b(?:on\s+credit|credit\s+to)\b/i,
    /\bgave\s+(.+?)\s+.*?\bon\s+credit\b/i,
  ];
  
  for (const pattern of debtPatterns) {
    if (pattern.test(text)) {
      const toMatch = text.match(/\b(?:to|for)\s+(\w[\w\s]*?)(?:\s+\d|$)/i);
      return {
        intent: 'RECORD',
        transaction: {
          type: 'DEBT' as any,
          amount,
          category: 'Debt',
          counterparty: toMatch ? capitalize(toMatch[1].trim()) : 'Unknown',
          description: capitalize(input.trim()),
        }
      };
    }
  }

  // --- EXPENSE patterns ---
  // "Paid Y for X", "Bought X for Y", "Spent Y on X"
  const expensePatterns = [
    /\b(?:paid|pay)\s+/i,
    /\b(?:bought|buy|purchased)\s+/i,
    /\b(?:spent|spend)\s+/i,
    /\b(?:expense|cost)\s+/i,
  ];
  
  for (const pattern of expensePatterns) {
    if (pattern.test(text)) {
      const forMatch = text.match(/\b(?:for|on)\s+(\w[\w\s]*?)(?:\s+\d|$)/i);
      const boughtMatch = text.match(/\b(?:bought|buy|purchased)\s+(\w[\w\s]*?)(?:\s+(?:for|at)\s+|$)/i);
      const category = forMatch ? capitalize(forMatch[1].trim()) : 
                        boughtMatch ? capitalize(boughtMatch[1].trim()) : 'General';
      return {
        intent: 'RECORD',
        transaction: {
          type: 'EXPENSE' as any,
          amount,
          category,
          counterparty: '',
          description: capitalize(input.trim()),
        }
      };
    }
  }

  // --- Fallback: if we found an amount but no clear pattern, assume EXPENSE ---
  return {
    intent: 'RECORD',
    transaction: {
      type: 'EXPENSE' as any,
      amount,
      category: 'General',
      counterparty: '',
      description: capitalize(input.trim()),
    }
  };
}

function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
