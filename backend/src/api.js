import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';

function fail(status, message) {
  throw Object.assign(new Error(message), {status});
}
async function body(req) {
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 16384) fail(400,'Слишком большой запрос');
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail(400,'Нужен корректный JSON'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400,'Ожидается объект');
  return data;
}
function string(v, max, label) {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) fail(400,'Проверьте поле «'+label+'»');
  return v.trim();
}
function integer(v, label) {
  if (!Number.isInteger(v) || v < 1 || v > 2147483647) fail(400,'Проверьте поле «'+label+'»');
  return v;
}
function pathId(v) {
  if (!/^\d+$/.test(v)) fail(400,'Некорректный id');
  return integer(Number(v),'id');
}
const courseSelect = 'SELECT c.id,c.title,c.description,c.hours,c.teacher_id AS "teacherId",t.name AS "teacherName" FROM courses c LEFT JOIN teachers t ON t.id=c.teacher_id';
const courseFields = 'id,title,description,hours,teacher_id AS "teacherId"';
const views = {
  '/':['index.html','text/html'], '/app.js':['app.js','text/javascript'], '/style.css':['style.css','text/css']
};
export function makeServer(db, secret, origin) {
  if (!secret || Buffer.byteLength(secret)<32) throw new Error('JWT_SECRET должен содержать минимум 32 байта');
  const key = new TextEncoder().encode(secret);
  const query = async (sql,params=[]) => (await db.query(sql,params)).rows;
  async function one(sql,params) {
    const [row] = await query(sql,params);
    return row ?? fail(404,'Запись не найдена');
  }
  async function authorize(req) {
    let payload;
    try {
      const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
      if (!match) throw Error();
      ({payload} = await jwtVerify(match[1],key,{algorithms:['HS256'],issuer:'campus',requiredClaims:['sub','exp']}));
    } catch { fail(401,'Войдите в аккаунт. Токен отсутствует или истёк'); }
    const [user] = await query('SELECT id,email,role FROM users WHERE id=$1',[payload.sub]);
    return user ?? fail(401,'Аккаунт недоступен');
  }
  return createServer(async (req,res) => {
    function send(status, data) {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    }
    try {
      const url = new URL(req.url,'http://localhost');
      const path = url.pathname, method = req.method;
      if (req.headers.origin === origin) {
        res.setHeader('Access-Control-Allow-Origin',origin);
        res.setHeader('Vary','Origin');
        res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,DELETE,OPTIONS');
      }
      if (method === 'OPTIONS') { res.writeHead(204); return res.end(); }
      if (method === 'GET' && Object.hasOwn(views,path)) {
        const [file,mime] = views[path];
        const bytes = await readFile(new URL('../../frontend/'+file,import.meta.url));
        res.writeHead(200,{'Content-Type':mime+'; charset=utf-8'});
        return res.end(bytes);
      }
      if (method==='POST' && ['/api/auth/register','/api/auth/login','/register','/login'].includes(path)) {
        const data = await body(req);
        const email = string(data.email,254,'Email').toLowerCase();
        const password = data.password;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@.]+$/.test(email) || typeof password!=='string' ||
            !password.length || Buffer.byteLength(password)>72) fail(400,'Проверьте email и пароль (до 72 байт)');
        if (path.endsWith('/register')) {
          if (password.length < 8) fail(400,'Пароль должен содержать минимум 8 символов');
          const hash = await bcrypt.hash(password,10);
          return send(201,await one('INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id,email,role',[email,hash]));
        }
        const [user] = await query('SELECT id,password_hash FROM users WHERE email=$1',[email]);
        if (!user || !(await bcrypt.compare(password,user.password_hash))) fail(401,'Неверный email или пароль');
        const token = await new SignJWT({}).setProtectedHeader({alg:'HS256'}).setSubject(String(user.id))
          .setIssuer('campus').setIssuedAt().setExpirationTime('30m').sign(key);
        return send(200,{token});
      }
      if (method==='GET' && ['/api/me','/profile'].includes(path)) return send(200,await authorize(req));
      if (method==='GET' && ['/api/admin/users','/admin/users'].includes(path)) {
        if ((await authorize(req)).role !== 'admin') fail(403,'Доступ только для администратора');
        return send(200,await query('SELECT id,email,role FROM users ORDER BY id'));
      }
      if (method==='GET' && path==='/api/students') return send(200,await query('SELECT id,name FROM students ORDER BY name,id'));
      const student = /^\/api\/students\/(\d+)\/courses$/.exec(path);
      if (method==='GET' && student) {
        const id = pathId(student[1]);
        await one('SELECT id FROM students WHERE id=$1',[id]);
        return send(200,await query('SELECT c.id,c.title,c.description,c.hours,c.teacher_id AS "teacherId",e.grade FROM enrollments e JOIN courses c ON c.id=e.course_id WHERE e.student_id=$1 ORDER BY c.title',[id]));
      }
      if (method==='POST' && path==='/api/enrollments') {
        await authorize(req);
        const d = await body(req);
        if (d.grade!=null && (!Number.isInteger(d.grade)||d.grade<0||d.grade>100)) fail(400,'Оценка от 0 до 100');
        return send(201,await one('INSERT INTO enrollments(student_id,course_id,grade) VALUES($1,$2,$3) RETURNING id,student_id AS "studentId",course_id AS "courseId",grade',[integer(d.studentId,'Студент'),integer(d.courseId,'Курс'),d.grade??null]));
      }
      const route = /^\/api\/(courses|teachers)(?:\/([^/]+))?$/.exec(path);
      if (!route) fail(404,'Маршрут не найден');
      const table = route[1], course = table==='courses';
      const id = route[2]===undefined ? null : pathId(route[2]);
      const select = course ? courseSelect : 'SELECT id,name FROM teachers';
      if (method==='GET') {
        if (id) return send(200,await one(select+(course?' WHERE c.id=$1':' WHERE id=$1'),[id]));
        const term = url.searchParams.get('q') || '';
        return send(200,await query(select+' WHERE '+(course?'c.title':'name')+" ILIKE '%' || $1 || '%' ORDER BY "+(course?'c.title,c.id':'name,id'),[term]));
      }
      if (!((id && ['PUT','DELETE'].includes(method)) || (!id && method==='POST'))) fail(404,'Маршрут не найден');
      await authorize(req);
      if (method==='DELETE') {
        await one('DELETE FROM '+table+' WHERE id=$1 RETURNING id',[id]);
        res.writeHead(204); return res.end();
      }
      const d = await body(req);
      let fields, values;
      if (course) {
        if (d.description!=null && (typeof d.description!=='string' || d.description.length>2000)) fail(400,'Описание до 2000 символов');
        fields = ['title','description','hours','teacher_id'];
        values = [string(d.title,150,'Название'),d.description??null,d.hours==null?null:integer(d.hours,'Часы'),d.teacherId==null?null:integer(d.teacherId,'Преподаватель')];
      } else {
        fields = ['name']; values = [string(d.name,120,'Имя')];
      }
      const params = fields.map((_,i)=>'$'+(i+1));
      const sql = id ? 'UPDATE '+table+' SET '+fields.map((f,i)=>f+'='+params[i]).join(',')+' WHERE id=$'+(values.length+1)
        : 'INSERT INTO '+table+'('+fields.join(',')+') VALUES('+params.join(',')+')';
      if (id) values.push(id);
      return send(id ? 200 : 201, await one(sql+' RETURNING '+(course?courseFields:'id,name'),values));
    } catch (error) {
      if (error.code==='23505') return send(409,{error:'Такой email или запись на курс уже существует'});
      if (error.code==='23503') return send(400,{error:'Связанная запись отсутствует'});
      return send(error.status || 500,{error:error.status ? error.message : 'Ошибка сервера или связи с базой'});
    }
  });
}
