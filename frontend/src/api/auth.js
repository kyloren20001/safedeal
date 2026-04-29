import api from './api';

export async function login(email, password) {
  const res = await api.post('/auth/login', { email, password });
  return res.data;
}

export async function logout() {
  const res = await api.post('/auth/logout');
  return res.data;
}

export async function whoami() {
  const res = await api.get('/debug/whoami');
  return res.data;
}

// new:
export async function register(payload) {
  const res = await api.post('/register', payload);
  return res.data;
}

