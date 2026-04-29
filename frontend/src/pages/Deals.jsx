import React, { useEffect, useState } from "react";
import { createDeal, fundDeal, listDeals, refundDeal, releaseDeal } from "../api/deals";

export default function Deals() {
  const [deals, setDeals] = useState([]);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    seller_id: "",
    title: "",
    description: "",
    amount: "",
    deadline: "",
  });

  async function loadDeals() {
    try {
      const data = await listDeals();
      setDeals(Array.isArray(data) ? data : []);
      setError("");
    } catch (e) {
      setDeals([]);
      setError("Не удалось загрузить сделки. Проверь, что ты вошел в аккаунт.");
    }
  }

  useEffect(() => {
    loadDeals();
  }, []);

  async function onCreate(e) {
    e.preventDefault();
    try {
      await createDeal({
        seller_id: Number(form.seller_id),
        title: form.title,
        description: form.description,
        amount: Number(form.amount),
        deadline: new Date(form.deadline).toISOString(),
        currency: "ETH",
      });
      setForm({ seller_id: "", title: "", description: "", amount: "", deadline: "" });
      loadDeals();
      setError("");
    } catch (e2) {
      console.error(e2);
      alert("Не удалось создать сделку");
      setError("Ошибка создания сделки. Проверь данные формы и авторизацию.");
    }
  }

  async function withTxAction(action, id) {
    const txHash = prompt("Вставь tx hash из MetaMask (можно пусто):") || undefined;
    await action(id, { tx_hash: txHash });
    await loadDeals();
  }

  return (
    <div>
      <h1>SafeDeal Escrow</h1>
      {error && <p style={{ color: "crimson" }}>{error}</p>}
      <form onSubmit={onCreate} style={{ display: "grid", gap: 8, maxWidth: 520 }}>
        <input
          placeholder="seller_id"
          value={form.seller_id}
          onChange={(e) => setForm({ ...form, seller_id: e.target.value })}
          required
        />
        <input
          placeholder="title"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          required
        />
        <textarea
          placeholder="description"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          required
        />
        <input
          placeholder="amount ETH"
          value={form.amount}
          onChange={(e) => setForm({ ...form, amount: e.target.value })}
          required
        />
        <input
          type="datetime-local"
          value={form.deadline}
          onChange={(e) => setForm({ ...form, deadline: e.target.value })}
          required
        />
        <button type="submit">Create Deal</button>
      </form>

      <h3 style={{ marginTop: 24 }}>Мои сделки</h3>
      <ul style={{ listStyle: "none", padding: 0 }}>
        {deals.map((d) => (
          <li key={d.id} style={{ background: "#fff", border: "1px solid #ddd", padding: 12, marginBottom: 10 }}>
            <div>
              #{d.id} {d.title} - {d.amount} {d.currency}
            </div>
            <div>status: {d.status}</div>
            <div>buyer: {d.buyer_id}, seller: {d.seller_id}</div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button onClick={() => withTxAction(fundDeal, d.id)}>Funded</button>
              <button onClick={() => withTxAction(releaseDeal, d.id)}>Release</button>
              <button onClick={() => withTxAction(refundDeal, d.id)}>Refund</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
