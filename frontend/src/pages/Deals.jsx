//frontend\src\pages\Deals.jsx
import React, { useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import api from "../api/api";
import { createDeal, listDeals, refundDeal, releaseDeal, fundDeal } from "../api/deals";
import { getApiErrorMessage } from "../api/errors";
import { DEFAULT_CHAIN_ID, ensureBrowserWalletNetwork } from "../web3/network";
import { getStoredDevWallet } from "../web3/devWallet";
import { getEthBalance } from "../web3/balance";
import escrowAbi from "../contracts/SafeDealEscrow.json";

const ESCROW_ADDRESS = import.meta.env.VITE_ESCROW_CONTRACT_ADDRESS || "";
const EXPECTED_CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || DEFAULT_CHAIN_ID);
export default function Deals() {
  const [deals, setDeals] = useState([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [activeWallet, setActiveWallet] = useState(null);
  const [form, setForm] = useState({
    seller_id: "",
    title: "",
    description: "",
    amount: "",
    deadline: "",
  });

  const contractReady = useMemo(() => {
    return Boolean(ESCROW_ADDRESS && Array.isArray(escrowAbi) && escrowAbi.length > 0);
  }, []);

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
    loadActiveWallet();
  }, []);

  async function loadActiveWallet() {
    const devWallet = getStoredDevWallet();
    if (!devWallet) {
      setActiveWallet(null);
      return;
    }

    try {
      setActiveWallet({
        address: devWallet.address,
        balance: `${await getEthBalance(devWallet.address)} ETH`,
      });
    } catch {
      setActiveWallet({
        address: devWallet.address,
        balance: "баланс недоступен",
      });
    }
  }

  function shortAddress(value) {
    if (!value) return "-";
    return `${value.slice(0, 6)}...${value.slice(-4)}`;
  }

  function getStatusClass(status) {
    if (status === "funded") return "status-funded";
    if (status === "completed") return "status-completed";
    if (status === "refunded") return "status-refunded";
    if (status === "created_onchain") return "status-created";
    return "status-pending";
  }

  async function getTransactionSigner() {
    const devWallet = getStoredDevWallet();
    if (devWallet) {
      const network = await devWallet.provider.getNetwork();
      const chainId = Number(network.chainId);

      if (EXPECTED_CHAIN_ID && chainId !== EXPECTED_CHAIN_ID) {
        throw new Error(`Неверная сеть dev wallet. Ожидался chainId=${EXPECTED_CHAIN_ID}, сейчас ${chainId}`);
      }

      return devWallet;
    }

    if (!window.ethereum) {
      throw new Error("MetaMask не установлен. Привяжи dev wallet на странице Wallet или открой сайт в браузере с MetaMask.");
    }

    await ensureBrowserWalletNetwork(EXPECTED_CHAIN_ID);
    const provider = new ethers.BrowserProvider(window.ethereum);
    const network = await provider.getNetwork();
    const chainId = Number(network.chainId);

    if (EXPECTED_CHAIN_ID && chainId !== EXPECTED_CHAIN_ID) {
      throw new Error(`Неверная сеть MetaMask. Ожидался chainId=${EXPECTED_CHAIN_ID}, сейчас ${chainId}`);
    }

    return provider.getSigner();
  }

  async function getEscrowContract(contractAddress = ESCROW_ADDRESS) {
    const signer = await getTransactionSigner();

    if (!contractAddress) {
      throw new Error("VITE_ESCROW_CONTRACT_ADDRESS не задан");
    }

    if (!contractReady) {
      throw new Error("ABI контракта не найден или пустой");
    }

    return new ethers.Contract(contractAddress, escrowAbi, signer);
  }

  async function resolveSellerAddress(sellerId) {
    const res = await api.get(`/wallet/${sellerId}/primary`);
    if (!res.data?.address) {
      throw new Error("Не удалось получить адрес кошелька продавца");
    }
    return res.data.address;
  }

  async function syncDealOnchain(dealId, payload) {
    const res = await api.post(`/deals/${dealId}/sync-onchain`, payload);
    return res.data;
  }

  async function createOnChainDeal(sellerId, amountEth, deadlineDate) {
    if (!contractReady) {
      throw new Error("Контракт не настроен: проверь ABI и VITE_ESCROW_CONTRACT_ADDRESS");
    }

    const sellerAddress = await resolveSellerAddress(sellerId);
    const contract = await getEscrowContract();
    const amountWei = ethers.parseEther(String(amountEth));
    const deadlineUnix = Math.floor(deadlineDate.getTime() / 1000);

    const tx = await contract.createDeal(sellerAddress, amountWei, deadlineUnix);
    const receipt = await tx.wait();

    const iface = new ethers.Interface(escrowAbi);
    const createdLog = receipt.logs
      .map((log) => {
        try {
          return iface.parseLog(log);
        } catch {
          return null;
        }
      })
      .find((parsed) => parsed && parsed.name === "DealCreated");

    if (!createdLog) {
      throw new Error("Не найден event DealCreated в receipt");
    }

    return {
      contract_address: ESCROW_ADDRESS,
      contract_deal_id: createdLog.args.dealId.toString(),
      tx_hash: receipt.hash,
      status: "created_onchain",
    };
  }

  async function createOnChainForExistingDeal(deal) {
    if (deal.contract_address && deal.contract_deal_id) {
      alert("У сделки уже есть on-chain данные");
      return;
    }

    setBusyId(`sync-${deal.id}`);
    try {
      setError("");

      const deadlineDate = new Date(deal.deadline);
      if (Number.isNaN(deadlineDate.getTime()) || deadlineDate.getTime() <= Date.now()) {
        throw new Error("Deadline сделки некорректный или уже прошел");
      }

      const onchain = await createOnChainDeal(deal.seller_id, deal.amount, deadlineDate);
      await syncDealOnchain(deal.id, onchain);

      await loadDeals();
      alert("On-chain сделка создана и синхронизирована");
    } catch (e) {
      console.error(e);
      const message = getApiErrorMessage(e, "Не удалось создать on-chain сделку");
      setError(message);
      alert(message);
    } finally {
      setBusyId(null);
    }
  }

  async function onCreate(e) {
    e.preventDefault();
    setBusyId("create");

    try {
      setError("");

      const sellerId = Number(form.seller_id);
      const amountEth = String(form.amount).trim();
      const deadlineDate = new Date(form.deadline);

      if (!Number.isFinite(sellerId) || sellerId <= 0) {
        throw new Error("seller_id должен быть положительным числом");
      }
      if (!amountEth || Number(amountEth) <= 0) {
        throw new Error("amount должен быть больше 0");
      }
      if (Number.isNaN(deadlineDate.getTime())) {
        throw new Error("Некорректный deadline");
      }

      // Check if deadline is in the future
      if (deadlineDate.getTime() <= Date.now()) {
        throw new Error("Deadline должен быть в будущем");
      }

      // 1) создаём on-chain deal
      console.log("Creating blockchain deal...");
      const onchain = await createOnChainDeal(sellerId, amountEth, deadlineDate);

      // 2) сохраняем backend-запись уже с on-chain данными
      console.log("Saving deal in backend...");
      await createDeal({
        seller_id: sellerId,
        title: form.title,
        description: form.description,
        amount: Number(amountEth),
        deadline: deadlineDate.toISOString(),
        currency: "ETH",
        ...onchain,
      });

      console.log("Deal creation completed successfully");

      setForm({ seller_id: "", title: "", description: "", amount: "", deadline: "" });
      await loadDeals();
    } catch (e2) {
      console.error(e2);
      const message = getApiErrorMessage(e2, "Не удалось создать сделку");
      setError(message);
      alert(message);
    } finally {
      setBusyId(null);
    }
  }

  async function fundOnChain(deal) {
    setBusyId(`fund-${deal.id}`);
    try {
      setError("");

      if (!deal.contract_deal_id) {
        throw new Error("У сделки нет contract_deal_id");
      }

      const contract = await getEscrowContract(deal.contract_address || ESCROW_ADDRESS);
      const tx = await contract.fundDeal(BigInt(deal.contract_deal_id), {
        value: ethers.parseEther(String(deal.amount)),
      });
      const receipt = await tx.wait();

      await syncDealOnchain(deal.id, {
        contract_address: ESCROW_ADDRESS || deal.contract_address,
        contract_deal_id: deal.contract_deal_id,
        tx_hash: receipt.hash,
        status: "funded",
      });

      await loadDeals();
    } catch (e) {
      console.error(e);
      const message = getApiErrorMessage(e, "Не удалось выполнить fund");
      setError(message);
      alert(message);
    } finally {
      setBusyId(null);
    }
  }

  async function releaseOnChain(deal) {
    setBusyId(`release-${deal.id}`);
    try {
      setError("");

      if (!deal.contract_deal_id) {
        throw new Error("У сделки нет contract_deal_id");
      }

      const contract = await getEscrowContract(deal.contract_address || ESCROW_ADDRESS);
      const tx = await contract.releaseFunds(BigInt(deal.contract_deal_id));
      const receipt = await tx.wait();

      await syncDealOnchain(deal.id, {
        contract_address: ESCROW_ADDRESS || deal.contract_address,
        contract_deal_id: deal.contract_deal_id,
        tx_hash: receipt.hash,
        status: "completed",
      });

      await loadDeals();
    } catch (e) {
      console.error(e);
      const message = getApiErrorMessage(e, "Не удалось выполнить release");
      setError(message);
      alert(message);
    } finally {
      setBusyId(null);
    }
  }

  async function refundOnChain(deal) {
    setBusyId(`refund-${deal.id}`);
    try {
      setError("");

      if (!deal.contract_deal_id) {
        throw new Error("У сделки нет contract_deal_id");
      }

      const contract = await getEscrowContract(deal.contract_address || ESCROW_ADDRESS);
      const tx = await contract.refundFunds(BigInt(deal.contract_deal_id));
      const receipt = await tx.wait();

      await syncDealOnchain(deal.id, {
        contract_address: ESCROW_ADDRESS || deal.contract_address,
        contract_deal_id: deal.contract_deal_id,
        tx_hash: receipt.hash,
        status: "refunded",
      });

      await loadDeals();
    } catch (e) {
      console.error(e);
      const message = getApiErrorMessage(e, "Не удалось выполнить refund");
      setError(message);
      alert(message);
    } finally {
      setBusyId(null);
    }
  }

  // Старые backend-only действия оставляю как fallback.
  // Если on-chain логика уже отлажена, можно удалить эти кнопки и оставить только contract actions.
  async function backendFundFallback(id) {
    const txHash = prompt("Вставь tx hash из MetaMask (если уже есть):") || undefined;
    await fundDeal(id, { tx_hash: txHash });
    await loadDeals();
  }

  async function backendReleaseFallback(id) {
    const txHash = prompt("Вставь tx hash из MetaMask (если уже есть):") || undefined;
    await releaseDeal(id, { tx_hash: txHash });
    await loadDeals();
  }

  async function backendRefundFallback(id) {
    const txHash = prompt("Вставь tx hash из MetaMask (если уже есть):") || undefined;
    await refundDeal(id, { tx_hash: txHash });
    await loadDeals();
  }

  return (
    <div className="page-stack">
      <section className="page-header">
        <div>
          <p className="eyebrow">SafeDeal escrow</p>
          <h1>Сделки</h1>
          <p className="muted">Создание, фондирование и завершение escrow-сделок в локальном контракте.</p>
        </div>
        <div className="header-actions">
          <button className="secondary-button" type="button" onClick={loadDeals}>
            Обновить сделки
          </button>
          <button className="secondary-button" type="button" onClick={loadActiveWallet}>
            Обновить баланс
          </button>
        </div>
      </section>

      <section className="stats-grid">
        <div className="stat-card">
          <span className="label">Всего сделок</span>
          <strong>{deals.length}</strong>
        </div>
        <div className="stat-card">
          <span className="label">Активные</span>
          <strong>{deals.filter((deal) => ["created_onchain", "funded"].includes(deal.status)).length}</strong>
        </div>
        <div className="stat-card">
          <span className="label">Контракт</span>
          <code>{shortAddress(ESCROW_ADDRESS)}</code>
        </div>
        <div className="stat-card">
          <span className="label">Текущий dev wallet</span>
          <code>{activeWallet ? shortAddress(activeWallet.address) : "не выбран"}</code>
          {activeWallet && <strong>{activeWallet.balance}</strong>}
        </div>
      </section>

      {error && <div className="alert alert-error">{error}</div>}

      {!contractReady && (
        <div className="alert alert-error">
          Не найден ABI контракта или адрес. Нужны: <code>frontend/src/contracts/SafeDealEscrow.json</code> и <code>VITE_ESCROW_CONTRACT_ADDRESS</code>.
        </div>
      )}

      <section className="panel">
        <div className="section-title">
          <h2>Новая сделка</h2>
          <span className="badge">on-chain first</span>
        </div>
        <form onSubmit={onCreate} className="deal-form">
          <label>
            <span>Seller ID</span>
            <input
              className="input"
              placeholder="например 2"
              value={form.seller_id}
              onChange={(e) => setForm({ ...form, seller_id: e.target.value })}
              required
            />
          </label>
          <label>
            <span>Название</span>
            <input
              className="input"
              placeholder="Дизайн лендинга"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
          </label>
          <label className="wide-field">
            <span>Описание</span>
            <textarea
              className="input"
              placeholder="Кратко опиши условия сделки"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              required
            />
          </label>
          <label>
            <span>Сумма ETH</span>
            <input
              className="input"
              placeholder="0.1"
              value={form.amount}
              onChange={(e) => setForm({ ...form, amount: e.target.value })}
              required
            />
          </label>
          <label>
            <span>Deadline</span>
            <input
              className="input"
              type="datetime-local"
              value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
              required
            />
          </label>
          <button className="primary-button" type="submit" disabled={busyId === "create"}>
            {busyId === "create" ? "Создание..." : "Создать сделку"}
          </button>
        </form>
      </section>

      <section className="panel">
        <div className="section-title">
          <h2>Мои сделки</h2>
          <span className="badge">{deals.length}</span>
        </div>
        {deals.length === 0 ? (
          <div className="empty-state">Сделок пока нет</div>
        ) : (
          <div className="deal-list">
            {deals.map((deal) => (
              <article className="deal-card" key={deal.id}>
                <div className="deal-card-header">
                  <div>
                    <span className="label">Deal #{deal.id}</span>
                    <h3>{deal.title}</h3>
                  </div>
                  <span className={`status-pill ${getStatusClass(deal.status)}`}>{deal.status}</span>
                </div>
                <p className="muted">{deal.description}</p>
                <div className="deal-meta-grid">
                  <div>
                    <span className="label">Сумма</span>
                    <strong>{deal.amount} {deal.currency}</strong>
                  </div>
                  <div>
                    <span className="label">Участники</span>
                    <strong>buyer {deal.buyer_id} / seller {deal.seller_id}</strong>
                  </div>
                  <div>
                    <span className="label">Contract</span>
                    <code>{shortAddress(deal.contract_address)}</code>
                  </div>
                  <div>
                    <span className="label">Contract deal id</span>
                    <strong>{deal.contract_deal_id || "-"}</strong>
                  </div>
                  <div className="wide-field">
                    <span className="label">Tx hash</span>
                    <code>{deal.tx_hash || "-"}</code>
                  </div>
                </div>

                <div className="button-row">
              {(!deal.contract_address || !deal.contract_deal_id) && (
                <button
                  className="warning-button"
                  onClick={() => createOnChainForExistingDeal(deal)}
                  disabled={busyId === `sync-${deal.id}`}
                >
                  {busyId === `sync-${deal.id}` ? "Creating..." : "Create on-chain"}
                </button>
              )}

              <button
                className="primary-button"
                onClick={() => fundOnChain(deal)}
                disabled={busyId === `fund-${deal.id}` || !deal.contract_address}
              >
                {busyId === `fund-${deal.id}` ? "Funding..." : "Fund on-chain"}
              </button>

              <button
                className="secondary-button"
                onClick={() => releaseOnChain(deal)}
                disabled={busyId === `release-${deal.id}` || !deal.contract_address}
              >
                {busyId === `release-${deal.id}` ? "Releasing..." : "Release on-chain"}
              </button>

              <button
                className="secondary-button"
                onClick={() => refundOnChain(deal)}
                disabled={busyId === `refund-${deal.id}` || !deal.contract_address}
              >
                {busyId === `refund-${deal.id}` ? "Refunding..." : "Refund on-chain"}
              </button>

                  <button className="ghost-button" onClick={() => backendFundFallback(deal.id)}>Backend fund</button>
                  <button className="ghost-button" onClick={() => backendReleaseFallback(deal.id)}>Backend release</button>
                  <button className="ghost-button" onClick={() => backendRefundFallback(deal.id)}>Backend refund</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
