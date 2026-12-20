// Copies your local Agora database to MongoDB Atlas (a free cloud database that Vercel can reach).
//   PowerShell:  $env:ATLAS_URI="mongodb+srv://USER:PASSWORD@cluster0.xxxx.mongodb.net/agora"; npm run copy:atlas
// Safe to re-run: each collection in Atlas is emptied and copied again.
// The free Atlas tier holds 512 MB. If your data is bigger, set MAX_BOOKS to copy only the most-downloaded books.
import 'dotenv/config';
import mongoose from 'mongoose';

const { MongoClient } = mongoose.mongo;
const FROM = process.env.SOURCE_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/agora';
const TO = process.env.ATLAS_URI;
const MAX_BOOKS = +process.env.MAX_BOOKS || 0;
if (!TO) { console.error('Set ATLAS_URI first. See the comment at the top of this file.'); process.exit(1); }
if (TO === FROM) { console.error('ATLAS_URI and the local database address are the same. Stopping.'); process.exit(1); }

const src = new MongoClient(FROM), dst = new MongoClient(TO);
try {
  await src.connect(); await dst.connect();
  const sdb = src.db('agora'), ddb = dst.db('agora');

  const mb = (await sdb.command({ dbStats: 1, scale: 1024 * 1024 })).dataSize;
  console.log(`Local data size: about ${Math.round(mb)} MB`);
  if (!MAX_BOOKS && mb > 450 && !process.env.FORCE) {
    console.error('That is close to or over the free Atlas limit (512 MB). Copy only the most popular books instead, for example:\n  $env:MAX_BOOKS="400"; npm run copy:atlas\nor set $env:FORCE="1" to try anyway.');
    process.exit(1);
  }

  let bookFilter = {}, chapterFilter = {};
  if (MAX_BOOKS) {
    const ids = (await sdb.collection('books').find({}, { projection: { _id: 1 } }).sort({ downloads: -1 }).limit(MAX_BOOKS).toArray()).map(b => b._id);
    bookFilter = { _id: { $in: ids } }; chapterFilter = { bookId: { $in: ids } };
    console.log(`Copying the ${ids.length} most-downloaded books only.`);
  }

  const copy = async (name, filter, size) => {
    const col = ddb.collection(name); await col.deleteMany({});
    let batch = [], n = 0;
    for await (const d of sdb.collection(name).find(filter)) {
      batch.push(d);
      if (batch.length >= size) { await col.insertMany(batch, { ordered: false }); n += batch.length; batch = []; process.stdout.write(`\r${name}: ${n}   `); }
    }
    if (batch.length) { await col.insertMany(batch, { ordered: false }); n += batch.length; }
    console.log(`\r${name}: ${n} copied`);
  };
  await copy('philosophers', {}, 500);
  await copy('books', bookFilter, 200);
  await copy('chapters', chapterFilter, 50);

  // keep each philosopher's book count correct for what was actually copied
  const counts = await ddb.collection('books').aggregate([{ $group: { _id: '$philosopherId', n: { $sum: 1 } } }]).toArray();
  await ddb.collection('philosophers').updateMany({}, { $set: { bookCount: 0 } });
  if (counts.length) await ddb.collection('philosophers').bulkWrite(counts.map(c => ({ updateOne: { filter: { _id: c._id }, update: { $set: { bookCount: c.n } } } })));
  console.log('Done. Now set MONGO_URI in Vercel to the same Atlas address and redeploy.');
} catch (e) {
  console.error('Copy failed:', e.message); process.exitCode = 1;
} finally { await src.close(); await dst.close(); }
