import api from "./api";

export async function createDeal(payload) {
  const res = await api.post("/deals", payload);
  return res.data;
}

export async function listDeals() {
  const res = await api.get("/deals");
  return res.data;
}

export async function fundDeal(id, payload = {}) {
  const res = await api.post(`/deals/${id}/fund`, payload);
  return res.data;
}

export async function releaseDeal(id, payload = {}) {
  const res = await api.post(`/deals/${id}/release`, payload);
  return res.data;
}

export async function refundDeal(id, payload = {}) {
  const res = await api.post(`/deals/${id}/refund`, payload);
  return res.data;
}
