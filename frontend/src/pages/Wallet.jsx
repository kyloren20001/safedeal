import React, { useEffect, useState } from "react";
import { myWallets, walletChallenge, walletVerify } from "../api/wallet";

export default function Wallet() {
  const [address, setAddress] = useState("");
  const [wallets, setWallets] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function loadWallets() {
    try {
      const data = await myWallets();
      setWallets(Array.isArray(data) ? data : []);
      setError("");
    } catch (e) {
      setWallets([]);
      setError("Не удалось загрузить кошельки. Проверь, что ты вошел в аккаунт.");
    }
  }

  useEffect(() => {
    loadWallets();
  }, []);

  async function connectAndLink() {
    if (!window.ethereum) {
      alert("MetaMask не найден");
      return;
    }
    setBusy(true);
    try {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      const walletAddress = accounts?.[0];
      if (!walletAddress) throw new Error("no account");
      setAddress(walletAddress);

      const chainHex = await window.ethereum.request({ method: "eth_chainId" });
      const chainId = Number.parseInt(chainHex, 16);
      const { challenge } = await walletChallenge(walletAddress);
      const signature = await window.ethereum.request({
        method: "personal_sign",
        params: [challenge, walletAddress],
      });
      await walletVerify(walletAddress, signature, chainId);
      await loadWallets();
      alert("Кошелек привязан");
      setError("");
    } catch (e) {
      console.error(e);
      alert("Не удалось привязать кошелек");
      setError("Ошибка привязки. Проверь авторизацию и сеть MetaMask.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1>Wallet</h1>
      <p>Подключи MetaMask и подпиши challenge для привязки адреса к аккаунту.</p>
      {error && <p style={{ color: "crimson" }}>{error}</p>}
      <button onClick={connectAndLink} disabled={busy}>
        {busy ? "Подключение..." : "Connect Wallet"}
      </button>
      {address && <p>Текущий адрес: {address}</p>}

      <h3>Привязанные кошельки</h3>
      {wallets.length === 0 && <div>Пока нет</div>}
      <ul>
        {wallets.map((w) => (
          <li key={w.id}>
            {w.address} (chain {w.chain_id})
          </li>
        ))}
      </ul>
    </div>
  );
}
