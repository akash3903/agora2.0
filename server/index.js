// Local development: serves the website and the API on one port. (Vercel uses api/index.js instead.)
import 'dotenv/config';
import express from 'express';
import app from './app.js';
import { connectDb } from './db.js';

const local = express();
local.use(express.static('public'));
local.use(app);
const port = process.env.PORT || 3000;
local.listen(port, () => console.log('Agora running on port ' + port));
connectDb().then(() => console.log('MongoDB connected')).catch(e => console.error('MongoDB connection failed:', e.message));
