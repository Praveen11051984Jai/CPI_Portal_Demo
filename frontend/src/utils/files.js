import api from '../api/client';

export async function openProtectedFile(url, onError) {
  if (!url) return;
  try {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    const res = await api.get(url, { responseType: 'blob' });
    const blobUrl = URL.createObjectURL(res.data);
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  } catch (err) {
    onError?.(err.response?.data?.detail || 'Could not open protected file');
  }
}
