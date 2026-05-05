// api.js
import axios from 'axios';

const isDev = import.meta.env.MODE === 'development';
const API_BASE = import.meta.env.VITE_API_BASE || "http://localhost:8000";

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
});

export default api;
