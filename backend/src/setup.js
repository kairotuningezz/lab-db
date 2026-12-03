import { readFile, writeFile } from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
const sample = await readFile('.env.example','utf8');
try {
  await writeFile('.env',sample.replace('JWT_SECRET=','JWT_SECRET='+randomBytes(48).toString('hex')),{flag:'wx',mode:0o600});
  console.log('Создан .env с индивидуальным секретом JWT.');
} catch (e) {
  if (e.code!=='EEXIST') throw e;
  console.log('Используется существующий .env.');
}
