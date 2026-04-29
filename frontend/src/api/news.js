import api from './api';

export async function fetchNews() {
  const res = await api.get('/news');
  return res.data;
}

export async function fetchNewsById(id) {
  const res = await api.get(`/news/${id}`);
  return res.data;
}

export async function createNews(payload) {
  const res = await api.post('/news', payload);
  return res.data;
}

export async function updateNews(id, payload) {
  const res = await api.put(`/news/${id}`, payload);
  return res.data;
}

export async function deleteNews(id) {
  const res = await api.delete(`/news/${id}`);
  return res;
}
