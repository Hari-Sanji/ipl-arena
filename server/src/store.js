// Storage layer. Uses MongoDB when MONGODB_URI is set; otherwise falls back to
// JSON files in server/.data so the app runs locally with zero setup.
// Both backends expose the same small API, with documents keyed by a string _id.

import fs from 'node:fs';
import path from 'node:path';
import { MongoClient } from 'mongodb';
import { config } from './config.js';

const matches = (doc, filter = {}) =>
  Object.entries(filter).every(([k, v]) => {
    const val = k.split('.').reduce((o, p) => (o == null ? o : o[p]), doc);
    if (v && typeof v === 'object' && '$in' in v) return v.$in.includes(val);
    if (v && typeof v === 'object' && '$ne' in v) return val !== v.$ne;
    return val === v;
  });

const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

function sortDocs(docs, sort) {
  if (!sort) return docs;
  const keys = Object.entries(sort);
  return docs.sort((a, b) => {
    for (const [k, dir] of keys) {
      if (a[k] < b[k]) return -dir;
      if (a[k] > b[k]) return dir;
    }
    return 0;
  });
}

class FileCollection {
  constructor(name) {
    this.file = path.join(config.dataDir, `${name}.json`);
    this.docs = new Map();
    if (fs.existsSync(this.file)) {
      for (const d of JSON.parse(fs.readFileSync(this.file, 'utf8'))) this.docs.set(d._id, d);
    }
    this.timer = null;
  }
  persist() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 200);
  }
  flush() {
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify([...this.docs.values()]));
    fs.renameSync(tmp, this.file);
  }
  async find(filter = {}, { sort, limit } = {}) {
    let out = [...this.docs.values()].filter((d) => matches(d, filter));
    out = sortDocs(out, sort);
    if (limit) out = out.slice(0, limit);
    return clone(out);
  }
  async findOne(filter = {}) {
    for (const d of this.docs.values()) if (matches(d, filter)) return clone(d);
    return null;
  }
  async insertOne(doc) {
    if (this.docs.has(doc._id)) throw Object.assign(new Error('Duplicate key'), { code: 11000 });
    this.docs.set(doc._id, clone(doc));
    this.persist();
  }
  async replaceOne(filter, doc, { upsert } = {}) {
    const existing = await this.findOne(filter);
    if (!existing && !upsert) return { matchedCount: 0 };
    this.docs.set(doc._id, clone(doc));
    this.persist();
    return { matchedCount: existing ? 1 : 0 };
  }
  async updateOne(filter, set) {
    for (const [id, d] of this.docs) {
      if (matches(d, filter)) {
        this.docs.set(id, { ...d, ...clone(set) });
        this.persist();
        return { matchedCount: 1 };
      }
    }
    return { matchedCount: 0 };
  }
  async deleteOne(filter) {
    for (const [id, d] of this.docs) {
      if (matches(d, filter)) {
        this.docs.delete(id);
        this.persist();
        return { deletedCount: 1 };
      }
    }
    return { deletedCount: 0 };
  }
  async deleteMany(filter = {}) {
    let n = 0;
    for (const [id, d] of this.docs) if (matches(d, filter)) this.docs.delete(id) && n++;
    this.persist();
    return { deletedCount: n };
  }
  async countDocuments(filter = {}) {
    return [...this.docs.values()].filter((d) => matches(d, filter)).length;
  }
  async insertMany(docs) {
    for (const d of docs) this.docs.set(d._id, clone(d));
    this.persist();
  }
}

class MongoCollection {
  constructor(col) {
    this.col = col;
  }
  find(filter = {}, { sort, limit } = {}) {
    let c = this.col.find(filter);
    if (sort) c = c.sort(sort);
    if (limit) c = c.limit(limit);
    return c.toArray();
  }
  findOne(filter = {}) {
    return this.col.findOne(filter);
  }
  insertOne(doc) {
    return this.col.insertOne(doc);
  }
  insertMany(docs) {
    return docs.length ? this.col.insertMany(docs) : null;
  }
  replaceOne(filter, doc, opts = {}) {
    return this.col.replaceOne(filter, doc, opts);
  }
  updateOne(filter, set) {
    return this.col.updateOne(filter, { $set: set });
  }
  deleteOne(filter) {
    return this.col.deleteOne(filter);
  }
  deleteMany(filter = {}) {
    return this.col.deleteMany(filter);
  }
  countDocuments(filter = {}) {
    return this.col.countDocuments(filter);
  }
}

const cols = {};
let client = null;
let db = null;
export let storageKind = 'file';

export async function connectStore() {
  if (config.mongoUri) {
    client = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
    await client.connect();
    db = client.db(config.mongoDb);
    storageKind = 'mongodb';
    await Promise.all([
      db.collection('users').createIndex({ usernameLower: 1 }, { unique: true }),
      db.collection('rooms').createIndex({ status: 1 }),
      db.collection('auctions').createIndex({ completedAt: -1 }),
      db.collection('players').createIndex({ name: 1 }),
    ]);
  }
  console.log(`[store] using ${storageKind === 'mongodb' ? `MongoDB (${config.mongoDb})` : `local files in ${config.dataDir}`}`);
}

export function collection(name) {
  if (!cols[name]) cols[name] = db ? new MongoCollection(db.collection(name)) : new FileCollection(name);
  return cols[name];
}

export function flushAll() {
  for (const c of Object.values(cols)) if (c.flush) c.flush();
}
