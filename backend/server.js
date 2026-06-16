const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');

const dotenv = require('dotenv');
const path = require('path');

dotenv.config();

const app = express();


app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '1mb' }));

app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    limit: 5000, // Increased limit for local testing
    standardHeaders: true,
    legacyHeaders: false,
    message: { status: 'fail', message: 'Too many requests from this IP, please try again later.' }
  })
);

// Serve static files from the project root (parent of backend/)
app.use(express.static(path.join(__dirname, '..')));

const PORT = process.env.PORT || 3000;

const { sequelize } = require('./models');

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
  console.log(`\nLM backend listening on port ${PORT}`);
  console.log(`Static files served from: ${path.join(__dirname, '..')}\n`);
  console.log(`--- Available Localhost URLs ---`);
  console.log(`  http://${host}:${PORT}/home.html          (Admin Panel)`);
  console.log(`  http://${host}:${PORT}/member.html        (Member Portal)`);
  console.log(`  http://${host}:${PORT}/login.html         (Admin Login)`);
  console.log(`  http://${host}:${PORT}/laddingpage.html   (Landing Page)`);
  console.log(`  http://${host}:${PORT}/createaccount.html (Create Account)`);
  console.log(`--------------------------------\n`);
});

