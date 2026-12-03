const el = id => document.getElementById(id);
const edit = el('editForm').elements;
const auth = el('authForm').elements;
const token = () => sessionStorage.getItem('campusToken');
let revision = 0;
function notify(message='') {
  el('notice').textContent = message;
  el('notice').hidden = !message;
}
async function api(path, method='GET', data) {
  const headers = {};
  if (token()) headers.Authorization = 'Bearer '+token();
  if (data) headers['Content-Type']='application/json';
  const r = await fetch('/api/'+path,{method,headers,body:data?JSON.stringify(data):undefined});
  if (r.status===204) return;
  const result = await r.json();
  if (!r.ok) {
    if (r.status===401 && token()) { sessionStorage.removeItem('campusToken'); el('account').textContent='Войти'; }
    throw Error(r.status+' · '+result.error);
  }
  return result;
}
function part() { return (location.hash.slice(1)||'courses').split('/'); }
function action(parent,label,cls,handler) {
  const b=document.createElement('button');
  b.textContent=label; b.className=cls;
  b.onclick=()=>Promise.resolve().then(handler).catch(e=>notify(e.message)); parent.append(b);
}
function show(name) {
  for(const item of ['catalog','auth','profile','editor']) el(item).hidden=item!==name;
}
async function render() {
  const version=++revision;
  const [page,mode,id] = part();
  const current=()=>version===revision;
  notify();
  el('account').textContent=token()?'Профиль':'Войти';
  for (const a of document.querySelectorAll('nav a')) {
    if(a.hash==='#'+page) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
  }
  if(page==='auth') {
    show('auth'); const reg=mode==='register';
    el('authTitle').textContent=reg?'Регистрация':'Вход';
    el('submitAuth').textContent=reg?'Зарегистрироваться':'Войти';
    el('switchAuth').textContent=reg?'Уже есть аккаунт? Войти':'Создать аккаунт';
    auth.password.autocomplete=reg?'new-password':'current-password';
    auth.password.minLength=reg?8:1; return;
  }
  if(page==='profile') {
    show('profile'); el('identity').textContent='';
    const me=await api('me');
    if(current()) el('identity').textContent=me.email+' · '+(me.role==='admin'?'Администратор':'Пользователь');return;
  }
  if(!['courses','teachers'].includes(page)){location.hash='courses';return;}
  const course=page==='courses';
  if(mode==='new'||mode==='edit') {
    if(!token()){location.hash='auth';return;}
    show('editor'); el('editForm').reset(); el('editForm').querySelector('button').disabled=true;
    el('back').href='#'+page; el('editTitle').textContent=(mode==='new'?'Добавить':'Изменить')+(course?' курс':' преподавателя');
    el('courseFields').hidden=!course;
    el('nameLabel').firstChild.textContent=course?'Название':'Имя'; edit.name.maxLength=course?150:120;
    const [teachers,row]=await Promise.all([course?api('teachers'):[],mode==='edit'?api(page+'/'+id):{}]);
    if(!current())return;
    edit.teacher.replaceChildren(new Option('Не назначен',''));
    for(const t of teachers)edit.teacher.add(new Option(t.name,String(t.id)));
    edit.name.value=(course?row.title:row.name)||''; edit.description.value=row.description||'';
    edit.hours.value=row.hours??''; edit.teacher.value=row.teacherId??'';
    el('editForm').querySelector('button').disabled=false; return;
  }
  show('catalog'); el('title').textContent=course?'Каталог курсов':'Преподаватели';
  el('add').textContent=course?'+ Добавить курс':'+ Добавить преподавателя';
  el('add').onclick=()=>{location.hash=token()?page+'/new':'auth';};
  el('list').textContent='Загрузка…';
  const rows=await api(page+'?q='+encodeURIComponent(el('search').value));
  if(!current())return;
  el('list').replaceChildren();
  if(!rows.length)el('list').textContent='Записей не найдено';
  for(const r of rows) {
    const item=document.createElement('article'); item.className='row';
    const details=document.createElement('div'), heading=document.createElement('h2');
    heading.textContent=course?r.title:r.name; details.append(heading);item.append(details);
    if(course){
      const meta=document.createElement('p');meta.textContent=[r.teacherName||'Преподаватель не назначен',r.hours==null?'':r.hours+' ч'].filter(Boolean).join(' · ');
      details.append(meta);
      if(r.description){const p=document.createElement('p');p.textContent=r.description;details.append(p);}
    }
    if(token()){
      const acts=document.createElement('div');acts.className='actions';item.append(acts);
      action(acts,'Изменить','secondary',()=>{location.hash=page+'/edit/'+r.id;});
      action(acts,'Удалить','danger',async()=>{if(confirm('Удалить «'+heading.textContent+'»?')){await api(page+'/'+r.id,'DELETE');await render();}});
    }
    el('list').append(item);
  }
}
function refresh(){render().catch(e=>notify(e.message));}
window.addEventListener('hashchange',()=>{el('search').value='';refresh();});
el('account').onclick=()=>{location.hash=token()?'profile':'auth';};
el('logout').onclick=()=>{sessionStorage.removeItem('campusToken');location.hash='courses';};
el('switchAuth').onclick=()=>{location.hash=part()[1]==='register'?'auth':'auth/register';};
el('search').oninput=refresh;
function submit(id,handler){
  el(id).onsubmit=async event=>{
    event.preventDefault(); const button=el(id).querySelector('button');button.disabled=true;notify();
    try{await handler();}catch(e){notify(e.message);}finally{button.disabled=false;}
  };
}
submit('authForm',async()=>{
  const data={email:auth.email.value,password:auth.password.value};
  if(part()[1]==='register')await api('auth/register','POST',data);
  const {token:jwt}=await api('auth/login','POST',data);
  sessionStorage.setItem('campusToken',jwt);auth.password.value='';location.hash='courses';
});
submit('editForm',async()=>{
  const [page,mode,id]=part();
  const data=page==='courses'?{title:edit.name.value,description:edit.description.value,hours:edit.hours.value?Number(edit.hours.value):null,teacherId:edit.teacher.value?Number(edit.teacher.value):null}:{name:edit.name.value};
  await api(page+(mode==='edit'?'/'+id:''),mode==='edit'?'PUT':'POST',data);location.hash=page;
});
refresh();
