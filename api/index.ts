import express, { type NextFunction, type Request, type Response } from 'express';
import { createApiRouter } from '../server/routes.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

// Restore original /api/* path when Vercel rewrites /api/(.*) -> /api/index?__path=/$1
app.use((req: Request, _res: Response, next: NextFunction) => {
  const urlObj = new URL(req.url || '/', 'http://localhost');
  const rewrittenPath = urlObj.searchParams.get('__path');
  if (rewrittenPath !== null) {
    urlObj.searchParams.delete('__path');
    const cleanPath = rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`;
    const normalizedPath = cleanPath === '/' ? '' : cleanPath;
    const remainingQuery = urlObj.searchParams.toString();
    req.url = `/api${normalizedPath}${remainingQuery ? `?${remainingQuery}` : ''}`;
  }
  next();
});

const apiRouter = createApiRouter();
app.use('/api', apiRouter);
app.use('/', apiRouter);

app.use((req: Request, res: Response) => {
  res.status(404).json({
    error: `مسیر درخواستی API یافت نشد (${req.method} ${req.path}).`,
  });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled serverless API error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'خطای داخلی سرور رخ داد.' });
  }
});

export default app;
