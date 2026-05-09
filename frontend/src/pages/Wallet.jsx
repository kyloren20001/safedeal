import React, { useEffect, useState } from "react";
import { myWallets, walletChallenge, walletVerify } from "../api/wallet";
import { getApiErrorMessage } from "../api/errors";
import { DEFAULT_CHAIN_ID, ensureBrowserWalletNetwork } from "../web3/network";
import {
  clearStoredDevPrivateKey,
  getStoredDevPrivateKey,
  getStoredDevWallet,
  setStoredDevPrivateKey,
} from "../web3/devWallet";

const EXPECTED_CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || DEFAULT_CHAIN_ID);

export default function Wallet() {
  const [address, setAddress] = useState("");
  const [wallets, setWallets] = useState([]);
  const [devPrivateKey, setDevPrivateKey] = useState(getStoredDevPrivateKey());
  const [devWalletAddress, setDevWalletAddress] = useState("");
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

  useEffect(() => {
    try {
      const wallet = getStoredDevWallet();
      setDevWalletAddress(wallet ? wallet.address : "");
    } catch {
      setDevWalletAddress("");
    }
  }, [devPrivateKey]);

  async function connectAndLink() {
    if (!window.ethereum) {
      setError("MetaMask не найден. Для локального теста вставь private key из логов safedeal_chain ниже.");
      return;
    }
    setBusy(true);
    try {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      const walletAddress = accounts?.[0];
      if (!walletAddress) throw new Error("no account");
      setAddress(walletAddress);

      const chainId = await ensureBrowserWalletNetwork(EXPECTED_CHAIN_ID);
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
      setError(getApiErrorMessage(e, "Ошибка привязки. Проверь авторизацию и сеть MetaMask."));
    } finally {
      setBusy(false);
    }
  }

  async function linkDevWallet() {
    setBusy(true);
    try {
      setError("");
      const privateKey = setStoredDevPrivateKey(devPrivateKey);
      setDevPrivateKey(privateKey);

      const wallet = getStoredDevWallet();
      if (!wallet) {
        throw new Error("Введите private key из логов safedeal_chain");
      }

      const { challenge } = await walletChallenge(wallet.address);
      const signature = await wallet.signMessage(challenge);
      await walletVerify(wallet.address, signature, EXPECTED_CHAIN_ID);
      setAddress(wallet.address);
      await loadWallets();
      alert("Dev wallet привязан");
    } catch (e) {
      console.error(e);
      const message = getApiErrorMessage(e, "Не удалось привязать dev wallet");
      setError(message);
      alert(message);
    } finally {
      setBusy(false);
    }
  }

  function clearDevWallet() {
    clearStoredDevPrivateKey();
    setDevPrivateKey("");
    setDevWalletAddress("");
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

      <div style={{ marginTop: 24, maxWidth: 620 }}>
        <h3>Dev wallet без MetaMask</h3>
        <p>
          Только для локального Hardhat. Вставь private key аккаунта из логов <code>safedeal_chain</code>.
        </p>
        <input
          placeholder="0x..."
          type="password"
          value={devPrivateKey}
          onChange={(e) => setDevPrivateKey(e.target.value)}
          style={{ width: "100%", padding: 8 }}
        />
        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
          <button onClick={linkDevWallet} disabled={busy}>
            {busy ? "Привязка..." : "Link Dev Wallet"}
          </button>
          <button type="button" onClick={clearDevWallet} disabled={busy}>
            Clear Dev Wallet
          </button>
        </div>
        {devWalletAddress && <p>Dev адрес: {devWalletAddress}</p>}
      </div>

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
