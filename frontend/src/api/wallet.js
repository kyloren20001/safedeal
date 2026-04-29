import api from "./api";

export async function walletChallenge(address) {
  const res = await api.post("/wallet/challenge", { address });
  return res.data;
}

export async function walletVerify(address, signature, chain_id) {
  const res = await api.post("/wallet/verify", { address, signature, chain_id });
  return res.data;
}

export async function myWallets() {
  const res = await api.get("/wallet/me");
  return res.data;
}
