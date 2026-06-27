const express = require('express');
const router = express.Router();
const { sequelize } = require('../models');
const bcrypt = require('bcryptjs');

// ─── Ensure settings table exists ────────────────────────────────────────────
async function ensureSettingsTable() {
    await sequelize.query(`
        CREATE TABLE IF NOT EXISTS app_settings (
            id INT AUTO_INCREMENT PRIMARY KEY,
            setting_key VARCHAR(100) NOT NULL UNIQUE,
            setting_value VARCHAR(255) NOT NULL,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        )
    `);
    // Insert default: blur ENABLED (gate is ON)
    await sequelize.query(`
        INSERT IGNORE INTO app_settings (setting_key, setting_value)
        VALUES ('blur_enabled', 'true')
    `);
}
ensureSettingsTable().catch(console.error);

// GET /api/settings/blur — public, returns current blur state
router.get('/blur', async (req, res) => {
    try {
        const [rows] = await sequelize.query(
            `SELECT setting_value FROM app_settings WHERE setting_key = 'blur_enabled' LIMIT 1`
        );
        const blurEnabled = rows.length > 0 ? rows[0].setting_value === 'true' : true;
        res.json({ blurEnabled });
    } catch (e) {
        console.error(e);
        res.json({ blurEnabled: true }); // safe default
    }
});

// POST /api/settings/blur — admin-password-protected toggle
router.post('/blur', async (req, res) => {
    try {
        const { password, blurEnabled } = req.body;
        if (!password || blurEnabled === undefined) {
            return res.json({ status: 'fail', message: 'Missing password or state.' });
        }

        // Verify admin password
        const [admins] = await sequelize.query(
            `SELECT password_hash FROM admins LIMIT 1`
        );
        if (admins.length === 0) {
            return res.json({ status: 'fail', message: 'No admin account found.' });
        }
        const isMatch = await bcrypt.compare(String(password), admins[0].password_hash);
        if (!isMatch) {
            return res.json({ status: 'fail', message: 'Incorrect admin password.' });
        }

        const newValue = blurEnabled ? 'true' : 'false';
        await sequelize.query(
            `UPDATE app_settings SET setting_value = :val WHERE setting_key = 'blur_enabled'`,
            { replacements: { val: newValue } }
        );
        res.json({ status: 'success', blurEnabled });
    } catch (e) {
        console.error(e);
        res.json({ status: 'error', message: 'System error.' });
    }
});

module.exports = router;
