import {cp,writeFile} from 'node:fs/promises';
const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
if (clientId && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
  throw Error('GOOGLE_CLIENT_ID không đúng định dạng.');
}
if (process.env.VERCEL_ENV === 'production' && !clientId) throw Error('Thiếu GOOGLE_CLIENT_ID trong Vercel.');
await cp(new URL('./public/',import.meta.url),new URL('./dist/',import.meta.url),{recursive:true});
await writeFile(new URL('./dist/config.js',import.meta.url), 'export const clientId = ' + JSON.stringify(clientId) + ';\n');
