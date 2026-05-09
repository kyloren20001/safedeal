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
import { getEthBalance } from "../web3/balance";

const EXPECTED_CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || DEFAULT_CHAIN_ID);

export default function Wallet() {
  const [address, setAddress] = useState("");
  const [wallets, setWallets] = useState([]);
  const [devPrivateKey, setDevPrivateKey] = useState(getStoredDevPrivateKey());
  const [devWalletAddress, setDevWalletAddress] = useState("");
  const [balances, setBalances] = useState({});
  const [balanceBusy, setBalanceBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refreshBalances(walletList = wallets, extraAddress = address) {
    const addresses = [
      ...walletList.map((wallet) => wallet.address),
      extraAddress,
      devWalletAddress,
    ].filter(Boolean);

    const uniqueAddresses = [...new Set(addresses.map((item) => item.toLowerCase()))];
    if (uniqueAddresses.length === 0) {
      setBalances({});
      return;
    }

    setBalanceBusy(true);
    try {
      const entries = await Promise.all(
        uniqueAddresses.map(async (walletAddress) => {
          try {
            return [walletAddress, `${await getEthBalance(walletAddress)} ETH`];
          } catch {
            return [walletAddress, "недоступно"];
          }
        })
      );
      setBalances(Object.fromEntries(entries));
    } finally {
      setBalanceBusy(false);
    }
  }

  async function loadWallets() {
    try {
      const data = await myWallets();
      setWallets(Array.isArray(data) ? data : []);
      await refreshBalances(Array.isArray(data) ? data : []);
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
      if (wallet) {
        refreshBalances(wallets, wallet.address);
      }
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
      await refreshBalances(wallets, walletAddress);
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
      await refreshBalances(wallets, wallet.address);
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
    refreshBalances(wallets, "");
  }

  return (
    <div className="page-stack">
      <section className="page-header">
        <div>
          <p className="eyebrow">SafeDeal wallet</p>
          <h1>Кошелек и баланс</h1>
          <p className="muted">Привяжи адрес к аккаунту и проверь ETH на локальной Hardhat-сети.</p>
        </div>
        <button className="secondary-button" type="button" onClick={() => refreshBalances()} disabled={balanceBusy}>
          {balanceBusy ? "Обновление..." : "Обновить балансы"}
        </button>
      </section>

      {error && <div className="alert alert-error">{error}</div>}

      <section className="panel two-column">
        <div>
          <h2>MetaMask</h2>
          <p className="muted">Используй расширение браузера, если оно установлено.</p>
          <button className="primary-button" onClick={connectAndLink} disabled={busy}>
            {busy ? "Подключение..." : "Connect Wallet"}
          </button>
          {address && (
            <div className="info-box">
              <span className="label">Текущий адрес</span>
              <code>{address}</code>
              <strong>{balances[address.toLowerCase()] || "баланс загружается"}</strong>
            </div>
          )}
        </div>

        <div>
          <h2>Dev wallet без MetaMask</h2>
          <p className="muted">
            Для локального Hardhat вставь private key аккаунта из логов <code>safedeal_chain</code>.
          </p>
        <input
          placeholder="0x..."
          type="password"
          value={devPrivateKey}
          onChange={(e) => setDevPrivateKey(e.target.value)}
          className="input"
        />
        <div className="button-row">
          <button className="primary-button" onClick={linkDevWallet} disabled={busy}>
            {busy ? "Привязка..." : "Link Dev Wallet"}
          </button>
          <button className="secondary-button" type="button" onClick={clearDevWallet} disabled={busy}>
            Clear Dev Wallet
          </button>
        </div>
          {devWalletAddress && (
            <div className="info-box">
              <span className="label">Dev адрес</span>
              <code>{devWalletAddress}</code>
              <strong>{balances[devWalletAddress.toLowerCase()] || "баланс загружается"}</strong>
            </div>
          )}
        </div>
      </section>

      <section className="panel">
        <div className="section-title">
          <h2>Привязанные кошельки</h2>
          <span className="badge">{wallets.length}</span>
        </div>
        {wallets.length === 0 ? (
          <div className="empty-state">Пока нет привязанных кошельков</div>
        ) : (
          <div className="wallet-grid">
            {wallets.map((wallet) => (
              <div className="wallet-card" key={wallet.id}>
                <span className="label">chain {wallet.chain_id}</span>
                <code>{wallet.address}</code>
                <strong>{balances[wallet.address.toLowerCase()] || "баланс загружается"}</strong>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
