// 내 PC에서 실행하는 서버: npm start
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import jobs from './api/jobs.js';
import config from './api/config.js';

if (existsSync('.env')) process.loadEnvFile('.env');

const FILES = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/certs.js': ['certs.js', 'text/javascript'],
  '/app.js': ['app.js', 'text/javascript'],
  '/supabase.js': ['supabase.js', 'text/javascript'],
  '/gov-logo.png': ['gov-logo.png', 'image/png'],
};
const port = process.env.PORT || 3000;

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/jobs') return jobs(req, res);
  if (pathname === '/api/config') return config(req, res);
  const file = FILES[pathname];
  if (!file) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', `${file[1]}; charset=utf-8`);
  res.end(await readFile(new URL(`./public/${file[0]}`, import.meta.url)));
}).listen(port, () => console.log(`http://localhost:${port} 에서 열어 보세요. 끝내려면 Ctrl+C를 누르세요.`));
