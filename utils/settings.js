import Settings from '../models/Settings.js';

export const DEFAULT_SETTINGS = { gymName: 'Physical Fitness', graceDays: 30 };

// Se guarda en memoria para no consultar la base en cada pedido.
let cache = null;

export const getSettings = async () => {
  if (cache) return cache;
  const doc = await Settings.findOne({ key: 'general' }).lean();
  cache = { ...DEFAULT_SETTINGS, ...(doc ? { gymName: doc.gymName, graceDays: doc.graceDays } : {}) };
  return cache;
};

export const updateSettings = async (changes) => {
  const doc = await Settings.findOneAndUpdate(
    { key: 'general' },
    { $set: changes },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).lean();
  cache = { gymName: doc.gymName, graceDays: doc.graceDays };
  return cache;
};
