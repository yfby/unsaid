import 'dotenv/config';
import { createServer } from 'http';
import { handleRewrite } from './app';

const port = Number(process.env.PORT ?? 3000);

const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (url.pathname !== '/api/rewrite') {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Not found.' } }));
      return;
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) {
        for (const item of value) headers.append(name, item);
      } else if (value) {
        headers.set(name, value);
      }
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));

    const request = new Request(url, {
      method: req.method ?? 'GET',
      headers,
      body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
    });

    const response = await handleRewrite(request);
    res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    res.end(Buffer.from(await response.arrayBuffer()));
  })().catch(() => {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: { code: 'SERVER_ERROR', message: 'Something went wrong.' } }));
  });
});

server.listen(port, () => {
  console.log(`[unsaid] proxy listening on http://localhost:${port}/api/rewrite`);
});
