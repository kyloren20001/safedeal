// api.js
import axios from 'axios';

const isDev = import.meta.env.MODE === 'development';
const API_BASE = isDev ? '' : import.meta.env.VITE_API_BASE || '';

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

export default api;
