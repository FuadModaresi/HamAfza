import express, { type NextFunction, type Request, type Response } from 'express';
import { createApiRouter } from '../server/routes.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '1mb' }));

const apiRouter = createApiRouter();
app.use('/api', apiRouter);
app.use('/', apiRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'مسیر درخواستی API یافت نشد.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled serverless API error:', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'خطای داخلی سرور رخ داد.' });
  }
});

export default app;
