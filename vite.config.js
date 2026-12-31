import react from '@vitejs/plugin-react'; export default { plugins: [react()], server: { host: true, proxy: { '/api': 'http://127.0.0.1:5001' } } };
