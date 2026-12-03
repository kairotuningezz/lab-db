import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export async function openDb(url, path = './pgdata') {
  if (!url) return new PGlite(path);
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 10000 });
  pool.on('error', () => console.error('Соединение с PostgreSQL прервано'));
  return {
    query: (sql, args) => pool.query(sql,args),
    close: () => pool.end(),
    async exec(sql) {
      const client = await pool.connect();
      try { await client.query(sql); }
      catch (error) { await client.query('ROLLBACK'); throw error; }
      finally { client.release(); }
    }
  };
}
export async function initialize(db, seed = false) {
  const load = name => readFile(new URL('../sql/'+name+'.sql',import.meta.url),'utf8');
  await db.exec('BEGIN;\n'+await load('schema')+'\n'+(seed ? await load('seed') : '')+'\nCOMMIT;');
}
