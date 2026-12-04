const { existsSync } = require('node:fs');
const { join } = require('node:path');
const { spawn } = require('node:child_process');
const root = join(__dirname, '..');
const port = process.env.STREAMLIT_PORT || '8513';
if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('Choose a valid STREAMLIT_PORT.');
if ((process.env.SESSION_SECRET || '').length < 32) throw new Error('Set the same SESSION_SECRET in .env.local for the portal and chart service.');
const localPython = join(root, '.vercel', 'streamlit-venv', 'bin', 'python');
const python = existsSync(localPython) ? localPython : 'python3';
const child = spawn(python, ['-m', 'uvicorn', 'api.facilitator_charts:app', '--host', '127.0.0.1', '--port', port], {
  cwd: root, stdio: 'inherit', env: { ...process.env, VERCEL_ENV: process.env.VERCEL_ENV || 'preview', ATTENOR_ASSESSMENT_PREVIEW: process.env.ATTENOR_ASSESSMENT_PREVIEW ?? '1' }
});
process.on('SIGINT', () => child.kill('SIGINT'));
child.on('error', error => { console.error(error.message); process.exitCode = 1; });
child.on('exit', code => { process.exitCode = code || 0; });
