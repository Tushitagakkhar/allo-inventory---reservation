// Local development only — Vercel uses api/index.ts in production
import app from './api/index.js';

const PORT = parseInt(process.env.PORT || '3000', 10);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Allo Dev Server] http://localhost:${PORT}`);
});
