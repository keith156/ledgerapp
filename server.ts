import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import Groq from "groq-sdk";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: "20mb" }));

const GROQ_API_KEY = process.env.GROQ_API_KEY || "";
console.log("Groq API Key loaded:", GROQ_API_KEY ? `${GROQ_API_KEY.slice(0, 10)}...` : "MISSING!");

const groq = new Groq({ apiKey: GROQ_API_KEY });

// --- API ROUTES ---
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", provider: "groq", keySet: !!GROQ_API_KEY });
});

app.post("/api/gemini/parse", async (req, res) => {
  const { input, context } = req.body;
  const prompt = `You are a financial assistant for a small business ledger app called Kazi Ledger.

Analyze the following input and return a JSON object.

Input: "${input}"
Context: ${context}

Rules:
- If the user is recording a transaction, set intent to "record" and fill in the transaction object.
- INCOME: e.g. "Sold 3 sodas for 5000" -> type=INCOME, amount=5000, category="Sales", counterparty="Customer"
- EXPENSE: e.g. "Paid 10000 for rent" -> type=EXPENSE, amount=10000, category="Rent", counterparty=""
- DEBT: e.g. "Lent 2000 to John" -> type=DEBT, amount=2000, category="Debt", counterparty="John"
- DEBT_PAYMENT: e.g. "John paid 500" -> type=DEBT_PAYMENT, amount=500, category="Debt Payment", counterparty="John"
- If the user is asking a question, set intent to "query" and put the answer in query_answer.

Return ONLY valid JSON in this exact format:
{
  "intent": "record" or "query",
  "transaction": {
    "type": "INCOME" or "EXPENSE" or "DEBT" or "DEBT_PAYMENT",
    "amount": number,
    "category": "string",
    "counterparty": "string",
    "description": "string"
  },
  "query_answer": "string or empty"
}`;

  try {
    const completion = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0.1,
    });
    const text = completion.choices[0]?.message?.content || "{}";
    res.json(JSON.parse(text));
  } catch (error) {
    console.error("Groq Parse Error:", error);
    res.status(500).json({ error: String(error) });
  }
});

app.post("/api/gemini/analyzeReceipt", async (req, res) => {
  // Groq vision support via llama - return a basic fallback for now
  res.status(200).json({
    intent: "record",
    transaction: {
      type: "EXPENSE",
      amount: 0,
      category: "General",
      counterparty: "Unknown",
      description: "Receipt scanned - please enter amount manually",
    },
  });
});

app.post("/api/gemini/insights", async (req, res) => {
  const { context } = req.body;
  const prompt = `You are a business advisor for small businesses in Africa.

Analyze this business data and give exactly 3 short insights (5 words or less each):
${context}

Return ONLY a JSON array of 3 strings like:
["insight one here", "insight two here", "insight three here"]`;

  try {
    const completion = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0.3,
    });
    const text = completion.choices[0]?.message?.content || "[]";
    // Groq json_object wraps arrays, handle both cases
    const parsed = JSON.parse(text);
    const insights = Array.isArray(parsed) ? parsed : (parsed.insights || parsed.data || Object.values(parsed)[0] || []);
    res.json(insights);
  } catch (error) {
    console.error("Groq Insights Error:", error);
    res.json(["Track daily sales.", "Monitor your debts.", "Review weekly totals."]);
  }
});

async function startServer() {
  const PORT = process.env.PORT || 3000;

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
export default app;
