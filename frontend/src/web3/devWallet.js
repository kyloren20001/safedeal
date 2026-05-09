import { ethers } from "ethers";
import { DEFAULT_CHAIN_RPC_URL } from "./network";

const STORAGE_KEY = "safedeal_dev_private_key";

export function getStoredDevPrivateKey() {
  return window.localStorage.getItem(STORAGE_KEY) || "";
}

export function setStoredDevPrivateKey(privateKey) {
  const normalized = String(privateKey || "").trim();
  if (!normalized) {
    window.localStorage.removeItem(STORAGE_KEY);
    return "";
  }

  const withPrefix = normalized.startsWith("0x") ? normalized : `0x${normalized}`;
  new ethers.Wallet(withPrefix);
  window.localStorage.setItem(STORAGE_KEY, withPrefix);
  return withPrefix;
}

export function clearStoredDevPrivateKey() {
  window.localStorage.removeItem(STORAGE_KEY);
}

export function getDevProvider() {
  return new ethers.JsonRpcProvider(import.meta.env.VITE_CHAIN_RPC_URL || DEFAULT_CHAIN_RPC_URL);
}

export function getStoredDevWallet() {
  const privateKey = getStoredDevPrivateKey();
  if (!privateKey) {
    return null;
  }

  return new ethers.Wallet(privateKey, getDevProvider());
}
