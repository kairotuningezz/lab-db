import {openDb, initialize} from './db.js';
const db = await openDb(process.env.DATABASE_URL);
try { await initialize(db,true); console.log('Схема и учебные данные готовы.'); }
finally { await db.close(); }
