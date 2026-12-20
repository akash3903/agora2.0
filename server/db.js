import mongoose from 'mongoose';

// One shared connection. On Vercel the same warm function instance reuses it between requests.
let pending = null;
export function connectDb() {
  if (mongoose.connection.readyState === 1) return Promise.resolve();
  if (!pending) {
    const uri = process.env.MONGO_URI || (process.env.VERCEL ? '' : 'mongodb://127.0.0.1:27017/agora');
    if (!uri) return Promise.reject(new Error('MONGO_URI is not set. Add it in Vercel: Project, Settings, Environment Variables.'));
    pending = mongoose.connect(uri, { serverSelectionTimeoutMS: 8000, maxPoolSize: 5 })
      .catch(e => { pending = null; throw e; });
  }
  return pending;
}
