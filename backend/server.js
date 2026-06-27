const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { Configuration, OpenAIApi } = require('openai');

const dotenv = require('dotenv');
const fs = require('fs');
const path = require('path');

dotenv.config();

const app = express();

const openai = process.env.OPENAI_API_KEY
  ? new OpenAIApi(new Configuration({ apiKey: process.env.OPENAI_API_KEY }))
  : null;


app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1mb' }));

// Live reload SSE broadcaster
const clients = [];
function broadcastReload() {
  clients.forEach(res => {
    try {
      res.write(`event: reload\ndata: ${JSON.stringify({ timestamp: Date.now() })}\n\n`);
    } catch (e) {
      // ignore closed clients
    }
  });
}

app.get('/__live-reload', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });
  res.flushHeaders();
  res.write('retry: 2000\n\n');
  clients.push(res);
  req.on('close', () => {
    const idx = clients.indexOf(res);
    if (idx !== -1) clients.splice(idx, 1);
  });
});

// Lightweight request timing logger
const logger = require('./logger');
const terminalLayout = require('./terminalLayout');
app.locals.logger = logger;
app.use((req, res, next) => {
  const start = process.hrtime();
  res.on('finish', () => {
    try {
      const diff = process.hrtime(start);
      const ms = (diff[0] * 1e3 + diff[1] / 1e6).toFixed(2);
      // session id: prefer header x-session-id, else partial auth token
      const hdr = req.headers['x-session-id'] || req.headers['x-sessionid'] || '';
      let session = hdr || '';
      if (!session && req.headers.authorization) {
        session = 'tok:' + String(req.headers.authorization).slice(0,12);
      }
      // encrypted/hashed IP
      const ipRaw = req.ip || req.connection && req.connection.remoteAddress || req.socket && req.socket.remoteAddress || '';
      const enc = logger.hashIP(ipRaw);

      logger.log('http_request', { method: req.method, route: req.originalUrl, status: res.statusCode, duration_ms: ms, session, enc_ip: enc });
    } catch (e) {
      // ignore
    }
  });
  next();
});

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 5000, // Increased limit for local testing
    standardHeaders: true,
    legacyHeaders: false,
    message: { status: 'fail', message: 'Too many requests from this IP, please try again later.' }
  })
);

// Broadcast reload after any successful database/write API request
app.use((req, res, next) => {
  const writeMethods = ['POST', 'PUT', 'PATCH', 'DELETE'];
  if (!writeMethods.includes(req.method)) return next();

  const startBroadcast = res._broadcastReload;
  res._broadcastReload = true;

  res.on('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300 && res._broadcastReload) {
      console.log(`API write completed (${req.method} ${req.originalUrl}), broadcasting reload.`);
      broadcastReload();
    }
  });

  next();
});

// Serve static files from the project root (parent of backend/)
app.use(express.static(path.join(__dirname, '..')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Inject live reload script into served HTML pages
app.use((req, res, next) => {
  const accept = req.headers.accept || '';
  if (accept.includes('text/html') && req.method === 'GET') {
    const originalSend = res.send.bind(res);
    res.send = function (body) {
      if (typeof body === 'string' && body.includes('</body>')) {
        body = body.replace('</body>', `
<script>
  const evtSource = new EventSource('/__live-reload');
  evtSource.addEventListener('reload', () => {
    console.log('Live reload triggered. Refreshing page...');
    window.location.reload();
  });
</script>
</body>`);
      }
      return originalSend(body);
    };
  }
  next();
});

const PORT = process.env.PORT || 3000;

const { sequelize } = require('./models');

// Watch for frontend file changes and broadcast reload events
const watchPaths = [path.join(__dirname, '..', 'login.html'), path.join(__dirname, '..', 'member.html'), path.join(__dirname, '..', 'home.html'), path.join(__dirname, '..', 'style'), path.join(__dirname, '..', 'utils')];
watchPaths.forEach(watchPath => {
  if (fs.existsSync(watchPath)) {
    fs.watch(watchPath, { recursive: true }, (eventType, filename) => {
      if (!filename) return;
      const ext = path.extname(filename).toLowerCase();
      if (['.html', '.js', '.css'].includes(ext)) {
        console.log(`Detected change in ${filename}, broadcasting reload.`);
        broadcastReload();
      }
    });
  }
});

sequelize
  .authenticate()
  .then(() => console.log('MySQL connected'))
  .catch((err) => {
    console.error('MySQL connection error:', err);
    process.exit(1);
  });

// Auto-create tables for first run
// NOTE: for production, replace with migrations.
sequelize
  .sync()
  .then(() => console.log('MySQL tables synced'))
  .catch((err) => console.error('MySQL sync error:', err));


app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

// AI assistant proxy route.
// POST /api/ai/assistant { message, session }
app.post('/api/ai/assistant', async (req, res) => {
  try {
    const { message, session } = req.body || {};
    const prompt = `You are a helpful assistant for a loan management portal. The user said: "${String(message).slice(0, 1000)}". Respond clearly and politely with guidance about loans, repayments, account status, or member actions.`;

    if (openai) {
      const completion = await openai.createChatCompletion({
        model: 'gpt-3.5-turbo',
        messages: [
          { role: 'system', content: 'You are a member support assistant for a loan management application.' },
          { role: 'user', content: prompt }
        ],
        max_tokens: 250,
        temperature: 0.7
      });

      const aiReply = completion.data.choices?.[0]?.message?.content?.trim();
      if (aiReply) {
        return res.json({ reply: aiReply });
      }
    }

    // Fallback mock reply when OpenAI is not configured or returns no reply.
    const reply = `Mock assistant reply: I received your message "${String(message).slice(0,200)}". Ask me about your loans, repayments, or account status and I'll assist.`;
    return res.json({ reply });
  } catch (err) {
    console.error('AI assistant proxy error:', err);
    return res.status(500).json({ message: 'AI proxy error' });
  }
});

// Redirect root to member.html
app.get('/', (req, res) => {
  res.redirect('/member.html');
});

// Member/Loan/Repayment routes
app.use('/api', require('./routes/api'));

app.use((req, res) => {
  res.status(404).json({ message: 'Not found' });
});

const os = require('os');

/**
 * Pick one preferred IPv4 address:
 * - Prefer the first non-loopback (non-127.x.x.x) address found.
 * - Fall back to 127.0.0.1 if none found.
 */
function getPreferredIP() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return '127.0.0.1';
}

app.listen(PORT, () => {
  const host = getPreferredIP();
  const banner = [
    '',
    `LM backend listening on port ${PORT}`,
    `Static files served from: ${path.join(__dirname, '..')}`,
    '',
    '--- Available Localhost URLs ---',
    `  http://${host}:${PORT}/home.html          (Admin Panel)`,
    `  http://${host}:${PORT}/member.html        (Member Portal)`,
    `  http://${host}:${PORT}/login.html         (Admin Login)`,
    `  http://${host}:${PORT}/laddingpage.html   (Landing Page)`,
    `  http://${host}:${PORT}/createaccount.html (Create Account)`,
    '--------------------------------',
    ''
  ];

  banner.forEach(line => console.log(line));
  terminalLayout.setBanner(banner);
});

