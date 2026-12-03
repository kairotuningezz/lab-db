import test from 'node:test';
import assert from 'node:assert/strict';
import {openDb,initialize} from '../src/db.js';
import {makeServer} from '../src/api.js';
import {SignJWT,decodeJwt} from 'jose';
import bcrypt from 'bcryptjs';
test('Учебный реестр',async t=>{
  const db=await openDb('','memory://');
  const secret='a'.repeat(40);
  const server=makeServer(db,secret,'http://localhost:3000');
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await db.close();});
  let token='';
  async function request(method,path,data,status,access=token){
    const res=await fetch('http://127.0.0.1:'+server.address().port+path,{
      method,headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},
      body:data===undefined?undefined:JSON.stringify(data)
    });
    const result=res.status===204?null:await res.json();
    assert.equal(res.status,status,JSON.stringify(result));return result;
  }
  await t.test('Миграция прежних данных и повторный seed',async()=>{
    await initialize(db);
    await db.exec("INSERT INTO teachers(id,name) VALUES(42,'Старый преподаватель');");
    await initialize(db,true);await initialize(db,true);
    for(const name of ['users','courses','students','enrollments','teachers']){
      const {rows}=await db.query('SELECT count(*) AS n FROM '+name);
      assert.equal(Number(rows[0].n),name==='teachers'?6:5);
    }
    assert.equal((await db.query('SELECT name FROM teachers WHERE id=42')).rows[0].name,'Старый преподаватель');
  });
  const user={email:'Test@example.org',password:'test-password'};
  await t.test('Регистрация, bcrypt, дубликаты, вход, JWT на 30 минут',async()=>{
    await request('POST','/register',{...user,email:'bad'},400);
    await request('POST','/register',{...user,password:'x'},400);
    const created=await request('POST','/api/auth/register',{...user,role:'admin'},201);
    assert.equal(created.role,'user');assert.equal(created.email,'test@example.org');
    const hash=(await db.query('SELECT password_hash FROM users WHERE id=$1',[created.id])).rows[0].password_hash;
    assert.ok(await bcrypt.compare(user.password,hash));
    await request('POST','/api/auth/register',user,409);
    await request('POST','/login',{...user,password:'wrong'},401);
    token=(await request('POST','/api/auth/login',user,200)).token;
    const {exp,iat}=decodeJwt(token);assert.equal(exp-iat,1800);
  });
  await t.test('Профиль, истечение срока, права user и admin',async()=>{
    await request('GET','/profile',undefined,401,'');
    assert.equal((await request('GET','/api/me',undefined,200)).email,'test@example.org');
    const expired=await new SignJWT({}).setProtectedHeader({alg:'HS256'}).setIssuer('campus').setSubject('1').setExpirationTime(1).sign(new TextEncoder().encode(secret));
    await request('GET','/profile',undefined,401,expired);
    await request('GET','/api/me',undefined,401,token+'x');
    await request('GET','/admin/users',undefined,403);
    await db.query("UPDATE users SET role='admin' WHERE email=$1",['test@example.org']);
    const users=await request('GET','/api/admin/users',undefined,200);
    assert.ok(users.every(row=>!('password_hash' in row)));
  });
  await t.test('CRUD двух сущностей, JOIN, поиск и внешние ключи',async()=>{
    const teacher=await request('POST','/api/teachers',{name:'Мария'},201);
    await request('PUT','/api/teachers/'+teacher.id,{name:'Мария Ким'},200);
    assert.equal((await request('GET','/api/teachers/'+teacher.id,undefined,200)).name,'Мария Ким');
    const data={title:'Теория графов',hours:24,teacherId:teacher.id};
    await request('POST','/api/courses',data,401,'');
    await request('POST','/api/courses',{...data,hours:-1},400);
    const c=await request('POST','/api/courses',data,201);
    assert.equal((await request('GET','/api/courses?q='+encodeURIComponent('графов'),undefined,200))[0].teacherName,'Мария Ким');
    await request('PUT','/api/courses/'+c.id,{...data,hours:36},200);
    const e={studentId:1,courseId:c.id,grade:95};
    await request('POST','/api/enrollments',e,201);
    await request('POST','/api/enrollments',e,409);
    assert.ok((await request('GET','/api/students/1/courses',undefined,200)).some(x=>x.id===c.id&&x.grade===95));
    await request('DELETE','/api/teachers/'+teacher.id,undefined,204);
    assert.equal((await request('GET','/api/courses/'+c.id,undefined,200)).teacherId,null);
    await request('DELETE','/api/courses/'+c.id,undefined,401,'');
    await request('DELETE','/api/courses/'+c.id,undefined,204);
    await request('GET','/api/courses/'+c.id,undefined,404);
    assert.equal((await db.query('SELECT id FROM enrollments WHERE course_id=$1',[c.id])).rows.length,0);
  });
});
