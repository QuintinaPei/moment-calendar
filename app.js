'use strict';
const $ = selector => document.querySelector(selector);
const el = (tag, cls, value) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (value) node.textContent = value;
  return node;
};
const icon = name => `<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const pad = n => String(n).padStart(2, '0');
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}`;
}
const dateOf = key => new Date(key+'T12:00:00');
const weekdays = [...'一二三四五六日'];
const longDate = key => {
  const d = dateOf(key);
  return `${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日 · 周${weekdays[(d.getDay()+6)%7]}`;
};
const demoDays = [1,3,6,7,10,13,16,18,21];
const captions = ['海风刚刚好','慢慢吃一顿早餐','遇见一只晒太阳的小猫','路边的小花也开了','下班时抬头看见的天空','去草地上发会儿呆','今天吃到了草莓蛋糕','坐电车去看海','湖面像一面镜子'];
const tapes = ['#f8dfa1','#c2d5f4','#f7c1b4','#f4daa4','#d2c5ec','#f8d7a0','#f1c2bc','#c2debf','#c5dbef'];
const styles = [-6,4,-4,5,-5,4,-5,5,-4];
const stickers = ['star','','heart','','','smile','','star',''];
let month = today().slice(0,7), album = false, records = new Map(), showDemo = false;
let db, version = 0, timer, busy = false, editSession = 0;
const dialog = $('dialog');
const panel = $('#panel');
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('show');
  clearTimeout(timer);
  timer = setTimeout(()=>$('#toast').classList.remove('show'), 2600);
}
function error(message) {
  if (dialog.open) $('#error').textContent = message;
  else toast(message);
}
function modal(title, html) {
  editSession++;
  $('#title').textContent = title;
  panel.innerHTML = html;
  $('#error').textContent = '';
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function lock(value) {
  busy = value;
  $('#close').disabled = value;
  for (const node of panel.querySelectorAll('button,textarea')) node.disabled = value;
}
$('#close').onclick = () => dialog.close();
dialog.oncancel = e => { if (busy) e.preventDefault(); };
dialog.onclick = e => { if (e.target === dialog && !busy) dialog.close(); };
dialog.onclose = () => {
  editSession++;
  panel.replaceChildren();
  $('#file').onchange = null;
};

// A single transaction saves both the day's photo and the dismissal of the examples.
function openDB() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open('moment-calendar-v1',1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('days',{keyPath:'date'});
      req.result.createObjectStore('prefs');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function transaction(mode, run) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(['days','prefs'],mode);
    tx.onabort = () => reject(tx.error);
    let result;
    try { result = run(tx.objectStore('days'),tx.objectStore('prefs')); }
    catch(e) { tx.abort(); reject(e); return; }
    tx.oncomplete = () => resolve(result.map(request=>request.result));
  });
}
async function refresh() {
  const pending = ++version;
  const range = IDBKeyRange.bound(month+'-01',month+'-31');
  try {
    const [rows,hidden,count] = db ? await transaction('readonly',(days,prefs) =>
      [days.getAll(range),prefs.get('hidden'),days.count()]) : [[],false,0];
    if (pending !== version) return;
    showDemo = !hidden && !count && month === today().slice(0,7);
    records = new Map(rows.map(r=>[r.date,r]));
    if (showDemo) demoDays.forEach((d,i) => {
      const date = month+'-'+pad(d);
      records.set(date,{date,sample:i,caption:captions[i]});
    });
    render();
  } catch { error('读取失败，请刷新页面重试'); }
}
async function write(update,message,target) {
  if (!db) return error('无法保存，请在允许网站存储的浏览器中打开');
  lock(true);
  try {
    await transaction('readwrite',(days,prefs)=>{
      prefs.put(true,'hidden');
      update(days);
      return [];
    });
    if (target) month = target.slice(0,7);
    if (dialog.open) dialog.close();
    await refresh();
    toast(message);
  } catch { error('保存失败，请检查浏览器的存储空间后重试'); }
  finally { lock(false); }
}
function picture(record,large=false) {
  let photo;
  if (record.sample !== undefined) {
    const i = record.sample;
    photo = el('span','sample');
    photo.style.setProperty('--x',[0.5,50,99.5][i%3]+'%');
    photo.style.setProperty('--y',[0.5,50,99.5][Math.floor(i/3)]+'%');
    photo.setAttribute('role','img');
    photo.setAttribute('aria-label',record.caption);
  } else {
    photo = el('img');
    photo.src = large ? record.image : record.thumb;
    photo.alt = record.caption || record.date;
  }
  if (large) {
    photo.classList.add('preview');
    return photo;
  }
  const i = record.sample ?? (Number(record.date.slice(-2))*7)%9;
  const frame = el('span','print');
  frame.style.setProperty('--tilt',styles[i]+'deg');
  frame.style.setProperty('--tape',tapes[i]);
  frame.append(photo);
  if (stickers[i]) {
    const sticker = el('span','decoration');
    sticker.innerHTML = icon(stickers[i]);
    sticker.firstChild.classList.add('sticker');
    frame.append(sticker.firstChild);
  }
  return frame;
}
function render() {
  const first = dateOf(month+'-01'), year = first.getFullYear(), m = first.getMonth();
  const now = today();
  $('#month').textContent = first.toLocaleString('en-US',{month:'long'});
  $('#year').textContent = year;
  $('#pick').setAttribute('aria-label',`${year}年${m+1}月，选择年月`);
  $('#previous').disabled = month==='1000-01';
  $('#next').disabled = month==='9999-12';
  $('#count').textContent = showDemo ? '示例日历' : `本月已记录 ${records.size} 天`;
  $('#hideDemo').hidden = !showDemo;
  $('#monthView').setAttribute('aria-pressed',!album);
  $('#albumView').setAttribute('aria-pressed',album);
  const grid = $('#grid'), photos = $('#photos');
  $('#week').hidden = grid.hidden = album;
  photos.hidden = !album;
  grid.replaceChildren();
  photos.replaceChildren();
  if (album) {
    for (const record of [...records.values()].reverse()) {
      const card = el('button','card');
      card.append(picture(record),el('small','',longDate(record.date)),el('span','',record.caption || '这一天'));
      card.onclick = ()=>view(record);
      photos.append(card);
    }
    if (!records.size) {
      const blank = el('div','blank');
      blank.innerHTML='<img src="camera.svg" alt=""><p>这个月还没有照片</p><button class="secondary">去日历选一天</button>';
      blank.querySelector('button').onclick = ()=>switchView(false);
      photos.append(blank);
    }
    return;
  }
  const offset = (first.getDay()+6)%7;
  const length = new Date(year,m+1,0).getDate();
  const cells = Math.ceil((offset+length)/7)*7;
  for (let i=0; i<cells; i++) {
    const d = i-offset+1;
    const outside = d<1 || d>length;
    const day = el(outside?'div':'button','day');
    day.append(el('span','num',new Date(year,m,d).getDate()));
    grid.append(day);
    if (outside) { day.classList.add('out'); continue; }
    const key = month+'-'+pad(d);
    const r = records.get(key);
    day.setAttribute('aria-label',longDate(key)+(r ? (showDemo?'，示例，':'，')+r.caption : '，添加照片'));
    if (key===now) {day.classList.add('today'); day.setAttribute('aria-current','date');}
    if (r) day.append(picture(r));
    else { day.classList.add('empty'); day.insertAdjacentHTML('beforeend',icon('camera')); }
    day.onclick = ()=>r ? view(r) : edit(key);
    day.ondragover = e=>{ e.preventDefault(); day.classList.add('highlight'); };
    day.ondragleave = ()=>day.classList.remove('highlight');
    day.ondrop = e=>{
      e.preventDefault();
      day.classList.remove('highlight');
      if(e.dataTransfer.files[0]) edit(key,e.dataTransfer.files[0]);
    };
  }
  if (cells-offset-length>=2) grid.append($('#cat').content.cloneNode(true));
}
function changeMonth(step) {
  const d = dateOf(month+'-01');
  d.setMonth(d.getMonth()+step);
  if(d.getFullYear()<1000 || d.getFullYear()>9999) return;
  month = d.getFullYear()+'-'+pad(d.getMonth()+1);
  refresh();
}
function switchView(value) { album = value; render(); }
$('#previous').onclick = ()=>changeMonth(-1);
$('#next').onclick = ()=>changeMonth(1);
$('#today').onclick = ()=>{ month = today().slice(0,7); album = false; refresh(); };
$('#monthView').onclick = ()=>switchView(false);
$('#albumView').onclick = ()=>switchView(true);
$('#add').onclick = async ()=>{
  const key = today();
  month = key.slice(0,7);
  await refresh();
  records.has(key) && !showDemo ? view(records.get(key)) : edit(key);
};
$('#hideDemo').onclick = ()=>write(()=>{},'示例已隐藏，点选日期开始记录');
$('#pick').onclick = ()=>{
  let year = Number(month.slice(0,4));
  modal('选择年月',`<div class="row"><button aria-label="上一年" id="prevYear">${icon('left')}</button><strong></strong><button aria-label="下一年" id="nextYear">${icon('right')}</button></div><div id="months"></div>`);
  function drawYear() {
    $('#panel strong').textContent = year+' 年';
    $('#prevYear').disabled = year===1000;
    $('#nextYear').disabled = year===9999;
    $('#months').replaceChildren();
    for(let i=1;i<=12;i++){
      const key = year+'-'+pad(i);
      const b = el('button',month===key?'selected':'',i+' 月');
      b.onclick=()=>{month=key; dialog.close(); refresh();};
      $('#months').append(b);
    }
  }
  $('#prevYear').onclick=()=>{year--;drawYear();};
  $('#nextYear').onclick=()=>{year++;drawYear();};
  drawYear();
};

function view(record) {
  const demo = record.sample !== undefined;
  modal(longDate(record.date),`<p id="caption"></p>
    ${demo?'<p class="tip">这是示例照片。保存第一张自己的照片后，所有示例会自动隐藏。</p>':''}
    <div class="row">${demo?'<button id="clear">隐藏全部示例</button>':'<button id="remove">删除</button><button id="download" class="secondary">下载照片</button>'}
    <button class="primary" id="edit">${demo?'记录这一天':'编辑'}</button></div>`);
  panel.prepend(picture(record,true));
  $('#caption').textContent = record.caption;
  $('#edit').onclick = ()=>edit(record.date);
  if (demo) {
    $('#clear').onclick = $('#hideDemo').onclick;
  } else {
    $('#download').onclick = ()=>download(record.image,record.date+'.jpg');
    $('#remove').onclick = ()=>{
      modal('删除这条 Moment？','<p>这一天的照片和文字会一起删除，无法撤销。</p><div class="row"><button class="secondary">取消</button><button class="danger">确认删除</button></div>');
      $('.secondary').onclick = ()=>view(record);
      $('.danger').onclick = ()=>write(days=>days.delete(record.date),'已删除这条记录');
    };
  }
}
async function processImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = el('canvas');
  const ctx = canvas.getContext('2d');
  function jpeg(size,quality) {
    const ratio = Math.min(1,size/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width = Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height = Math.max(1,Math.round(image.naturalHeight*ratio));
    ctx.fillStyle='#fff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',quality);
  }
  return {image:jpeg(1920,.88),thumb:jpeg(440,.82)};
}
function edit(date, dropped) {
  const existing = !showDemo && records.get(date);
  let photo = existing || null;
  modal(longDate(date),`<button id="upload"><img src="camera.svg" alt=""><strong>选择照片</strong><small>也可以把照片拖到这里</small></button>
    <div id="chosen" hidden><img class="preview" alt="照片预览"><button id="replace">更换照片</button></div>
    <textarea rows="2" maxlength="200" placeholder="写下这一天的小事…（选填）" aria-label="记录文字"></textarea>
    <div class="row"><span class="tip">${icon('lock')} 仅保存在此浏览器</span><button class="primary" id="save">保存 Moment</button></div>`);
  const session = editSession;
  const file = $('#file'), save = $('#save'), input = $('textarea');
  input.value = existing?.caption || '';
  function preview() {
    $('#upload').hidden = !!photo;
    $('#chosen').hidden = !photo;
    if (photo) $('#chosen img').src = photo.image;
    save.disabled = !photo;
  }
  async function choose(selected) {
    if (!selected || busy) return;
    $('#error').textContent = '';
    const url = URL.createObjectURL(selected);
    lock(true);
    save.textContent = '处理中…';
    try {
      photo = await processImage(url);
    } catch { error('照片无法读取，请尝试 JPG、PNG 或 WebP 格式'); }
    finally {
      URL.revokeObjectURL(url);
      lock(false);
      save.textContent = '保存 Moment';
      if (session===editSession) preview();
    }
  }
  file.value = '';
  file.onchange = ()=>{choose(file.files[0]); file.value='';};
  $('#upload').onclick = $('#replace').onclick = ()=>file.click();
  save.onclick = ()=>{
    if (!photo || busy) return;
    const r = {date,image:photo.image,thumb:photo.thumb,caption:input.value.trim()};
    write(days=>days.put(r),'这一天已收进日历',date);
  };
  preview();
  if (dropped) choose(dropped);
  dialog.ondragover = e=>e.preventDefault();
  dialog.ondrop = e=>{e.preventDefault(); if(session===editSession) choose(e.dataTransfer.files[0]);};
}
function download(url,name) {
  const link = el('a');
  link.href=url;
  link.download=name;
  link.click();
}
function settings() {
  modal('照片与备份',`<p class="tip">照片会压缩后保存在当前设备的浏览器中，不会上传到 GitHub，也不会自动同步。清除网站数据、更换浏览器或设备前，请先导出备份，并妥善保管。</p>
    <button class="option" id="export">导出全部记录</button>
    <button class="option" id="import">从备份恢复</button>
    <p class="tip">恢复时只补充空白日期，保留已有的照片。备份中不含示例。</p>`);
  $('#export').onclick = async ()=>{
    if (!db) return error('无法访问浏览器存储');
    lock(true);
    try {
      const [dates] = await transaction('readonly',days=>[days.getAllKeys()]);
      if (!dates.length) return error('还没有自己的记录可导出');
      const parts=['{"format":"moment-calendar-1","days":['];
      for (const date of dates) {
        const [record] = await transaction('readonly',days=>[days.get(date)]);
        if (!record) throw Error();
        if (parts.length>1) parts.push(',');
        parts.push(new Blob([JSON.stringify({date,caption:record.caption,image:record.image})]));
      }
      parts.push(']}');
      const url = URL.createObjectURL(new Blob(parts,{type:'application/json'}));
      download(url,'Moment-'+today()+'.json');
      setTimeout(()=>URL.revokeObjectURL(url),60000);
      dialog.close();
    } catch { error('导出失败，请检查可用空间后重试'); }
    finally { lock(false); }
  };
  $('#import').onclick=()=>{ $('#backup').value=''; $('#backup').click(); };
}
$('#more').onclick = $('.privacy').onclick = settings;
$('#backup').onchange = async e=>{
  const file = e.target.files[0];
  if (!file || !db) return;
  lock(true);
  const rows = [];
  try {
    const data = JSON.parse(await file.text());
    if (data.format!=='moment-calendar-1' || !Array.isArray(data.days)) throw Error();
    const [keys] = await transaction('readonly',days=>[days.getAllKeys()]);
    const known = new Set(keys);
    for (const {date,image,caption} of data.days) {
      if(typeof date!=='string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(date) ||
        isNaN(dateOf(date)) || dateOf(date).getDate()!==Number(date.slice(-2)) ||
        typeof caption!=='string' || typeof image!=='string' || !image.startsWith('data:image/jpeg;base64,')) throw Error();
      if (known.has(date)) continue;
      known.add(date);
      const {thumb} = await processImage(image);
      rows.push({date,caption:caption.slice(0,200),image,thumb});
    }
  } catch { return error('无法读取备份，请选择由 Moment 导出的完整 JSON 文件'); }
  finally { lock(false); }
  if(!rows.length) return error('没有需要补充的日期');
  modal('恢复记录',`<p>将补充 ${rows.length} 天的照片和文字，已有记录保持不变。</p><div class="row"><button class="secondary">取消</button><button class="primary" id="restore">确认恢复</button></div>`);
  $('#panel .secondary').onclick = settings;
  $('#restore').onclick=()=>write(days=>rows.forEach(r=>days.add(r)),`已恢复 ${rows.length} 条记录`,rows[rows.length-1].date);
};
for(let i=0;i<16;i++) $('.binding').append(el('i'));
weekdays.forEach(d=>$('#week').append(el('span','','周'+d)));
window.addEventListener('focus',()=>{ if(db && !dialog.open && !busy) refresh(); });
openDB().then(database=>{ db=database; refresh(); }).catch(()=>{
  refresh();
  $('.privacy').textContent='无法访问本地存储';
  error('请允许浏览器存储网站数据');
});

