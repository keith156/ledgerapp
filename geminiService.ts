
import { AIResponse } from "./types.ts";
import { parseOffline } from "./offlineParser.ts";

const GROQ_API_KEY = (import.meta as any).env?.VITE_GROQ_API_KEY || '';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

async function callGroq(messages: { role: string; content: string }[], jsonMode = true): Promise<string> {
  const response = await fetch(GROQ_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Groq API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || '{}';
}

export const parseNaturalLanguage = async (input: string, context: string): Promise<AIResponse> => {
  // If offline, use the local regex parser
  if (!navigator.onLine) {
    const result = parseOffline(input);
    if (result) return result;
    throw new Error("Offline: couldn't parse input");
  }

  try {
    const prompt = `You are a financial assistant for a small business ledger app called Kazi Ledger.

Analyze the following input and return a JSON object.

Input: "${input}"
Context: ${context}

Rules:
- If the user is recording a transaction, set intent to "RECORD" and fill in the transaction object.
- INCOME: e.g. "Sold 3 sodas for 5000" -> type=INCOME, amount=5000, category="Sales", counterparty="Customer"
- EXPENSE: e.g. "Paid 10000 for rent" -> type=EXPENSE, amount=10000, category="Rent", counterparty=""
- DEBT: e.g. "Lent 2000 to John" -> type=DEBT, amount=2000, category="Debt", counterparty="John"
- DEBT_PAYMENT: e.g. "John paid 500" -> type=DEBT_PAYMENT, amount=500, category="Debt Payment", counterparty="John"
- If the user is asking a question, set intent to "QUERY" and put the answer in query_answer.

Return ONLY valid JSON in this exact format:
{
  "intent": "RECORD" or "QUERY",
  "transaction": {
    "type": "INCOME" or "EXPENSE" or "DEBT" or "DEBT_PAYMENT",
    "amount": number,
    "category": "string",
    "counterparty": "string",
    "description": "string"
  },
  "query_answer": "string or empty"
}`;

    const text = await callGroq([{ role: 'user', content: prompt }]);
    return JSON.parse(text) as AIResponse;
  } catch (error) {
    console.error("AI Parsing Error:", error);
    // Fallback to offline parser if Groq fails
    const fallback = parseOffline(input);
    if (fallback) return fallback;
    throw error;
  }
};

export const analyzeReceipt = async (base64Image: string): Promise<AIResponse> => {
  // Receipt scanning requires online (vision model)
  if (!navigator.onLine) {
    return {
      intent: 'RECORD',
      transaction: {
        type: 'EXPENSE' as any,
        amount: 0,
        category: 'General',
        counterparty: 'Unknown',
        description: 'Receipt scanned offline - please enter amount manually',
      },
    };
  }

  // Groq doesn't support vision well — return a helpful fallback
  return {
    intent: 'RECORD',
    transaction: {
      type: 'EXPENSE' as any,
      amount: 0,
      category: 'General',
      counterparty: 'Unknown',
      description: 'Receipt scanned - please enter amount manually',
    },
  };
};

export const generateInsights = async (context: string): Promise<string[]> => {
  const fallbackInsights = ["Track daily sales.", "Monitor your debts.", "Review weekly totals."];
  
  if (!navigator.onLine) {
    return fallbackInsights;
  }

  try {
    const prompt = `You are a business advisor for small businesses in Africa.

Analyze this business data and give exactly 3 short insights (5 words or less each):
${context}

Return ONLY a JSON object with an "insights" key containing an array of 3 strings like:
{"insights": ["insight one here", "insight two here", "insight three here"]}`;

    const text = await callGroq([{ role: 'user', content: prompt }], true);
    const parsed = JSON.parse(text);
    const insights = Array.isArray(parsed) ? parsed : (parsed.insights || parsed.data || Object.values(parsed)[0] || []);
    return insights.length > 0 ? insights : fallbackInsights;
  } catch (error) {
    console.error("Insights Error:", error);
    return fallbackInsights;
  }
};