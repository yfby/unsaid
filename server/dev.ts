import 'dotenv/config';
import express, {
  type NextFunction,
  type Request as ExpressRequest,
  type Response as ExpressResponse,
} from 'express';
import { handleRewrite } from './app';

const MAX_BODY_BYTES = 32 * 1024;
const port = Number(process.env.PORT ?? 3000);

const app = express();
app.disable('x-powered-by');

// Keep the raw body so handleRewrite owns JSON parsing and size errors.
app.use(express.raw({ type: () => true, limit: MAX_BODY_BYTES }));

function toWebRequest(req: ExpressRequest): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) headers.append(name, item);
    } else if (value) {
      headers.set(name, value);
    }
  }

  const url = new URL(req.originalUrl || req.url, `http://${req.get('host') ?? 'localhost'}`);
  const body =
    Buffer.isBuffer(req.body) && req.body.length > 0 ? req.body.toString('utf8') : undefined;

  return new Request(url, { method: req.method, headers, body });
}

app.all('/api/rewrite', async (req: ExpressRequest, res: ExpressResponse) => {
  const response = await handleRewrite(toWebRequest(req));

  res.status(response.status);
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') res.appendHeader(key, value);
    else res.setHeader(key, value);
  });

  if (response.status === 204 || response.status === 304) {
    res.end();
    return;
  }

  res.send(Buffer.from(await response.arrayBuffer()));
});

app.use((_req: ExpressRequest, res: ExpressResponse) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found.' } });
});

app.use(
  (error: unknown, _req: ExpressRequest, res: ExpressResponse, _next: NextFunction) => {
    const isTooLarge =
      typeof error === 'object' &&
      error !== null &&
      'type' in error &&
      (error as { type?: unknown }).type === 'entity.too.large';

    if (isTooLarge) {
      res.status(413).json({
        error: { code: 'PAYLOAD_TOO_LARGE', message: 'That request is too large.' },
      });
      return;
    }

    // Never log the request body, prompt, or API key.
    console.error('[unsaid] dev server error', {
      name: error instanceof Error ? error.name : 'UnknownError',
    });
    if (!res.headersSent) {
      res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong.' } });
    }
  },
);

app.listen(port, () => {
  console.log(`[unsaid] Express proxy listening on http://localhost:${port}/api/rewrite`);
});
