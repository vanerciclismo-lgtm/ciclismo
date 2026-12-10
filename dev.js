// Servidor local de desenvolvimento: serve o front (public/) e a API.
import express from 'express';
import { fileURLToPath } from 'node:url';
import app from './server/app.js';

const port = Number(process.env.PORT) || 3000;
const site = express();
site.disable('x-powered-by');
site.use(app);
site.use(express.static(fileURLToPath(new URL('./public', import.meta.url)), { extensions: ['html'] }));
site.listen(port, () => console.log(`FB Cycling rodando em http://localhost:${port}`));
