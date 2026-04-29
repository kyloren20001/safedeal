import api from './api';

export async function postComment(newsId, content) {
  const res = await api.post(`/news/${newsId}/comments`, { content });
  return res.data;
}

export async function updateComment(newsId, commentId, content) {
  const res = await api.put(`/news/${newsId}/comments/${commentId}`, { content });
  return res.data;
}

export async function deleteComment(newsId, commentId) {
  return api.delete(`/news/${newsId}/comments/${commentId}`);
}
