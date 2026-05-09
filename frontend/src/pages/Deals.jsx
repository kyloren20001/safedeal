//frontend\src\pages\Deals.jsx
import React, { useEffect, useMemo, useState } from "react";
import { ethers } from "ethers";
import api from "../api/api";
import { createDeal, listDeals, refundDeal, releaseDeal, fundDeal } from "../api/deals";
import { getApiErrorMessage } from "../api/errors";
import { DEFAULT_CHAIN_ID, ensureBrowserWalletNetwork } from "../web3/network";
import { getStoredDevWallet } from "../web3/devWallet";
import escrowAbi from "../contracts/SafeDealEscrow.json";

const ESCROW_ADDRESS = import.meta.env.VITE_ESCROW_CONTRACT_ADDRESS || "";
const EXPECTED_CHAIN_ID = Number(import.meta.env.VITE_CHAIN_ID || DEFAULT_CHAIN_ID);
export default function Deals() {
  const [deals, setDeals] = useState([]);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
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
  }, []);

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
    <div style={{ padding: 24 }}>
      <h1>SafeDeal Escrow</h1>

      {error && <p style={{ color: "crimson" }}>{error}</p>}

      {!contractReady && (
        <p style={{ color: "crimson" }}>
          Не найден ABI контракта или адрес. Нужны: <code>frontend/src/contracts/SafeDealEscrow.json</code> и <code>VITE_ESCROW_CONTRACT_ADDRESS</code>.
        </p>
      )}

      <form onSubmit={onCreate} style={{ display: "grid", gap: 8, maxWidth: 520, marginTop: 16 }}>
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
        <button type="submit" disabled={busyId === "create"}>
          {busyId === "create" ? "Creating..." : "Create Deal"}
        </button>
      </form>

      <h3 style={{ marginTop: 24 }}>Мои сделки</h3>
      <ul style={{ listStyle: "none", padding: 0 }}>
        {deals.map((d) => (
          <li
            key={d.id}
            style={{
              background: "#fff",
              border: "1px solid #ddd",
              padding: 12,
              marginBottom: 10,
              borderRadius: 8,
            }}
          >
            <div>
              <strong>#{d.id}</strong> {d.title} - {d.amount} {d.currency}
            </div>
            <div>status: {d.status}</div>
            <div>buyer: {d.buyer_id}, seller: {d.seller_id}</div>
            <div>contract_address: {d.contract_address || "-"}</div>
            <div>contract_deal_id: {d.contract_deal_id || "-"}</div>
            <div>tx_hash: {d.tx_hash || "-"}</div>

            <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              {(!d.contract_address || !d.contract_deal_id) && (
                <button
                  onClick={() => createOnChainForExistingDeal(d)}
                  disabled={busyId === `sync-${d.id}`}
                  style={{ background: "#ffa500" }}
                >
                  {busyId === `sync-${d.id}` ? "Creating..." : "Create on-chain"}
                </button>
              )}

              <button
                onClick={() => fundOnChain(d)}
                disabled={busyId === `fund-${d.id}` || !d.contract_address}
              >
                {busyId === `fund-${d.id}` ? "Funding..." : "Fund on-chain"}
              </button>

              <button
                onClick={() => releaseOnChain(d)}
                disabled={busyId === `release-${d.id}` || !d.contract_address}
              >
                {busyId === `release-${d.id}` ? "Releasing..." : "Release on-chain"}
              </button>

              <button
                onClick={() => refundOnChain(d)}
                disabled={busyId === `refund-${d.id}` || !d.contract_address}
              >
                {busyId === `refund-${d.id}` ? "Refunding..." : "Refund on-chain"}
              </button>

              <button onClick={() => backendFundFallback(d.id)}>Backend fund fallback</button>
              <button onClick={() => backendReleaseFallback(d.id)}>Backend release fallback</button>
              <button onClick={() => backendRefundFallback(d.id)}>Backend refund fallback</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
