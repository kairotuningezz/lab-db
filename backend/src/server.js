import { openDb,initialize } from './db.js';
import {makeServer} from './api.js';
const port = Number(process.env.PORT || 3000);
const db = await openDb(process.env.DATABASE_URL);
const server = makeServer(db,process.env.JWT_SECRET,process.env.FRONTEND_ORIGIN || 'http://localhost:'+port);
await initialize(db);
server.listen(port, '127.0.0.1',()=>console.log('Открой http://localhost:'+port));
