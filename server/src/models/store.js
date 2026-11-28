import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import mongoose from 'mongoose';

const collections = ['users', 'repositories', 'workflows', 'decisions', 'actions', 'approvals', 'auditLogs', 'issues'];
const empty = () => Object.fromEntries(collections.map(name => [name, []]));
const copy = value => structuredClone(value);

export async function openStore(config) {
  if (config.mongoUri) return openMongo(config.mongoUri);

  let state = empty();
  let pending = Promise.resolve();
  if (config.file) {
    try {
      state = { ...state, ...JSON.parse(await readFile(config.file, 'utf8')) };
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return {
    read: async () => copy(state),
    change(callback) {
      const operation = pending.then(async () => {
        const next = copy(state);
        const result = callback(next);
        if (config.file) {
          await mkdir(dirname(config.file), { recursive: true });
          const temporary = config.file + '.tmp';
          await writeFile(temporary, JSON.stringify(next), { mode: 0o600 });
          await rename(temporary, config.file);
        }
        state = next;
        return copy(result);
      });
      pending = operation.catch(() => {});
      return operation;
    },
    close: async () => { await pending; },
  };
}

async function openMongo(uri) {
  const connection = await mongoose.createConnection(uri, { serverSelectionTimeoutMS: 8000 }).asPromise();
  const models = Object.fromEntries(collections.map(name => {
    const schema = new mongoose.Schema({ _id: String }, { strict: false, versionKey: false });
    if (name === 'users') schema.index({ email: 1 }, { unique: true });
    if (name === 'workflows') schema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true });
    if (name === 'actions') schema.index({ idempotencyKey: 1 }, { unique: true });
    if (name === 'auditLogs') schema.index({ sequence: 1 }, { unique: true });
    return [name, connection.model(name, schema, name)];
  }));
  const gate = connection.model('StoreVersion', new mongoose.Schema({ _id: String, revision: Number }), 'storeVersion');

  try {
    for (const model of [...Object.values(models), gate]) await model.init();
    await gate.updateOne({ _id: 'gateway' }, { $setOnInsert: { revision: 0 } }, { upsert: true });
  } catch (error) {
    await connection.close();
    throw error;
  }

  async function load(session) {
    const state = empty();
    for (const [name, model] of Object.entries(models)) {
      state[name] = (await model.find().session(session).lean()).map(({ _id, ...entry }) => ({ ...entry, id: _id }));
    }
    state.auditLogs.sort((a, b) => a.sequence - b.sequence);
    state.decisions.sort((a, b) => a.position - b.position);
    state.actions.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    return state;
  }

  const transactionOptions = { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } };
  return {
    read: () => connection.transaction(load, transactionOptions),
    change: callback => connection.transaction(async session => {
      await gate.updateOne({ _id: 'gateway' }, { $inc: { revision: 1 } }, { session });
      const previous = await load(session);
      const next = copy(previous);
      const result = callback(next);
      for (const [name, model] of Object.entries(models)) {
        const old = new Map(previous[name].map(entry => [entry.id, JSON.stringify(entry)]));
        const updates = next[name].filter(entry => JSON.stringify(entry) !== old.get(entry.id));
        if (updates.length) {
          await model.bulkWrite(updates.map(({ id, ...entry }) => ({
            replaceOne: { filter: { _id: id }, replacement: { _id: id, ...entry }, upsert: true },
          })), { session });
        }
      }
      return result;
    }, transactionOptions),
    close: () => connection.close(),
  };
}
