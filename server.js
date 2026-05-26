/**
 * Custom server for Next.js running under
 * CloudLinux Node.js Selector / Phusion Passenger (cPanel on vh.pl).
 *
 * Phusion Passenger sets process.env.PORT (and binds the socket).
 * We start Next.js in production mode and let Passenger proxy requests to it.
 *
 * Usage in cPanel "Setup Node.js App":
 *   - Application root:  ~/chillinlodz   (or wherever you uploaded the files)
 *   - Application URL:   chillinlodz.pl
 *   - Startup file:      server.js
 *   - Node version:      20.x (or newest 18.17+)
 *
 * After "Run NPM Install" in the panel, open the cPanel Terminal,
 * `cd` into the app directory, run `npm run build`, then click "Restart".
 */

const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');

const dev = process.env.NODE_ENV !== 'production';
const hostname = '0.0.0.0';
const port = parseInt(process.env.PORT, 10) || 3000;

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare()
  .then(() => {
    createServer((req, res) => {
      try {
        const parsedUrl = parse(req.url, true);
        handle(req, res, parsedUrl);
      } catch (err) {
        console.error('Error handling request:', req.url, err);
        res.statusCode = 500;
        res.end('Internal Server Error');
      }
    }).listen(port, () => {
      console.log(`> Next.js ready on http://${hostname}:${port}`);
    });
  })
  .catch((err) => {
    console.error('Failed to start Next.js:', err);
    process.exit(1);
  });
