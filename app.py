from flask import Flask, render_template, request, jsonify
import sqlite3
import json
import os
import urllib.request
import urllib.error

app = Flask(__name__)
DB = "/home/godswillfinance/finance-tracker/finance.db"

GROQ_API_KEY = "REMOVED"

def init_db():
    conn = sqlite3.connect(DB)
    c = conn.cursor()
    c.execute("CREATE TABLE IF NOT EXISTS transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT, category TEXT, amount REAL, note TEXT, date TEXT)")
    c.execute("CREATE TABLE IF NOT EXISTS goals (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, target REAL, current REAL, deadline TEXT)")
    c.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)")
    conn.commit()
    conn.close()

def get_db():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    return conn

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/income", methods=["GET", "POST"])
def income():
    conn = get_db()
    if request.method == "POST":
        amount = request.json.get("amount", 0)
        conn.execute("INSERT OR REPLACE INTO settings VALUES ('income', ?)", (str(amount),))
        conn.commit()
        conn.close()
        return jsonify({"ok": True})
    row = conn.execute("SELECT value FROM settings WHERE key='income'").fetchone()
    conn.close()
    return jsonify({"income": float(row["value"]) if row else 0})

@app.route("/api/transactions", methods=["GET", "POST"])
def transactions():
    conn = get_db()
    if request.method == "POST":
        d = request.json
        conn.execute("INSERT INTO transactions (type, category, amount, note, date) VALUES (?, ?, ?, ?, ?)", (d["type"], d["category"], d["amount"], d.get("note", ""), d["date"]))
        conn.commit()
        conn.close()
        return jsonify({"ok": True})
    rows = conn.execute("SELECT * FROM transactions ORDER BY date DESC").fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route("/api/transactions/<int:tid>", methods=["DELETE"])
def delete_transaction(tid):
    conn = get_db()
    conn.execute("DELETE FROM transactions WHERE id = ?", (tid,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})

@app.route("/api/goals", methods=["GET", "POST"])
def goals():
    conn = get_db()
    if request.method == "POST":
        d = request.json
        conn.execute("INSERT INTO goals (name, target, current, deadline) VALUES (?, ?, ?, ?)", (d["name"], d["target"], d.get("current", 0), d["deadline"]))
        conn.commit()
        conn.close()
        return jsonify({"ok": True})
    rows = conn.execute("SELECT * FROM goals").fetchall()
    conn.close()
    return jsonify([dict(r) for r in rows])

@app.route("/api/goals/<int:gid>", methods=["DELETE"])
def delete_goal(gid):
    conn = get_db()
    conn.execute("DELETE FROM goals WHERE id = ?", (gid,))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})

@app.route("/api/analyze", methods=["POST"])
def analyze():
    if not GROQ_API_KEY or GROQ_API_KEY == "paste-your-groq-key-here":
        return jsonify({"reply": "Please add your Groq API key to app.py"})
    d = request.json
    user_income = d.get("income", 0)
    txns = d.get("transactions", [])
    user_goals = d.get("goals", [])
    history = d.get("history", [])
    user_message = d.get("message", "Analyze my finances")
    expenses = [t for t in txns if t["type"] == "expense"]
    total_exp = sum(t["amount"] for t in expenses)
    balance = user_income - total_exp
    sav_rate = (balance / user_income * 100) if user_income > 0 else 0
    by_cat = {}
    for t in expenses:
        by_cat[t["category"]] = by_cat.get(t["category"], 0) + t["amount"]

    system_prompt = "You are a sharp personal finance advisor. Monthly income: $" + str(user_income) + ". Total expenses: $" + str(total_exp) + ". Balance: $" + str(balance) + ". Savings rate: " + str(round(sav_rate, 1)) + "%. Spending by category: " + json.dumps(by_cat) + ". Goals: " + json.dumps(user_goals) + ". Give specific advice using their real numbers. Be concise and use bullet points."

    messages = [{"role": "system", "content": system_prompt}]
    for h in history:
        messages.append(h)
    messages.append({"role": "user", "content": user_message})

    data = json.dumps({
        "model": "llama3-8b-8192",
        "messages": messages,
        "max_tokens": 1000
    }).encode("utf-8")

    req = urllib.request.Request(
        "https://api.groq.com/openai/v1/chat/completions",
        data=data,
        headers={
            "Authorization": "Bearer " + GROQ_API_KEY,
            "Content-Type": "application/json"
        }
    )

    try:
        with urllib.request.urlopen(req) as response:
            result = json.loads(response.read().decode("utf-8"))
            reply = result["choices"][0]["message"]["content"]
            return jsonify({"reply": reply})
    except urllib.error.URLError as e:
        return jsonify({"reply": "Network error: " + str(e.reason)})
    except Exception as e:
        return jsonify({"reply": "Error: " + str(e)})

init_db()