import axios from 'axios';

const envBase = import.meta.env.VITE_API_BASE_URL;
export const API_BASE_URL = envBase !== undefined ? envBase.trim() : '';

const api = axios.create({
  baseURL: API_BASE_URL,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('cpi_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('cpi_token');
      localStorage.removeItem('cpi_user');
      window.dispatchEvent(new Event('cpi:unauthorized'));
    }
    return Promise.reject(error);
  }
);

export default api;
