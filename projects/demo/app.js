'use strict';
const el = id => document.getElementById(id);
const tabs = [...document.querySelectorAll('.tabs button')];
const preview = document.querySelector('canvas');
const source = document.createElement('canvas');
source.width = preview.width;
source.height = preview.height;
const cases = [
  ['第 10 题 · 案例回放','题干和 D 项被截断','首轮智果对照原页，发现题干末尾和 D 项都在裁框外。本页用重绘样题测量墨迹边界，尺寸可随字体变化。','向右扩框 →','四个选项已齐','历史二轮复核判为完整。找回 D 只说明它出现在原卷，正确答案需要老师核实。'],
  ['邻题检测 · 模拟','模型判完整，框内却有第 11 题','第 10 题的选项确实齐全，但下一题也在框里。本地版面检查应拦截这个结果。','收紧下沿 →','第 11 题已移出','对照裁框检查题干和选项。原项目的这类早期案例手动补传复核。'],
  ['跨页续问 · 模拟','解答与续问在同一行','如果直接删掉最后一行，就会把第（2）问一起删掉。试试生成学生版。','尝试生成学生版 →','转人工，暂停导出','解答与题干共用一行，无法按整行安全裁除。请老师核对原页并手工划分。'],
  ['跨页续问 · 模拟','参考解答独占一行','已知解答起始行位置，裁掉这一行，保留上方两问。','生成学生版 →','两问保留，解答已裁掉','下载的 PNG 只包含实线框内的像素。这里用的是预先标注的行位置，真实试卷仍需老师检查。']
];
let current = 0;
function drawPage(i) {
  const ctx = source.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0,0,1195,480);
  ctx.fillStyle = '#1a2b2a';
  ctx.font = 'bold 38px sans-serif';
  if (i < 2) {
    ctx.fillText('10. 已知数列  2，4，6，8，…  是等差数列，',40,90);
    ctx.fillText('若首项为 2，公差为 2，则这个数列的第 5 项为',40,170);
    ctx.fillText('（        ）',970,170);
    ['A.   8','B.   10','C.   12','D.   14'].forEach((s,j)=>ctx.fillText(s,65+j*300,273));
    ctx.fillText('11. 求该数列前五项的和。',40,425);
  } else {
    ctx.fillText('74. 设直线 y = 2x + 3。',40,85);
    ctx.fillText('（1）求直线与纵轴的交点。',40,160);
    ctx.fillText('续第 74 题',40,245);
    ctx.fillText('（2）当 y = 7 时，求 x 的值。',40,307);
    ctx.fillText('解：x = 2',i===2?730:40,i===2?307:425);
  }
}
function render(i, done=false) {
  current=i;
  const [tag,first,reason,action,result,summary]=cases[i];
  tabs.forEach((t,j)=>t.setAttribute('aria-pressed',String(i===j)));
  drawPage(i);
  const plan=planCrop(source.getContext('2d').getImageData(0,0,1195,480),{
    initialWidth:i===0?900:1195, inlineAnswer:i===2, firstExcludedRow:350, expectedLines:i<2?3:4
  });
  const ok=done && plan.action==='preview';
  const w=ok?plan.width:(i===0?900:1195);
  const h=ok?plan.height:(i===0?340:480);
  const ctx=preview.getContext('2d');
  ctx.drawImage(source,0,0);
  ctx.fillStyle='rgba(230,112,64,.15)';
  ctx.fillRect(w,0,1195-w,h);
  ctx.fillStyle='rgba(19,46,44,.12)';
  ctx.fillRect(0,h,1195,480-h);
  ctx.strokeStyle=ok?'#168061':'#cc5325';
  ctx.lineWidth=6;
  ctx.strokeRect(3,3,w-6,h-6);
  el('dims').textContent=w+' × '+h+' px';
  el('label').textContent=ok?'重裁范围':'初始范围';
  el('tag').textContent=tag;
  el('state').textContent=done?(ok?result:'转人工，暂停导出'):first;
  el('detail').textContent=done&&!ok&&i!==2?'文字行数或间距异常，请核对原页。':done?summary:reason;
  el('run').textContent=done?'下一个案例 →':action;
  el('run').onclick=()=>done?render((i+1)%cases.length):render(i,true);
  const save=el('save');
  save.hidden=!ok;
  save.removeAttribute('href');
  if (ok) {
    const crop=document.createElement('canvas');
    crop.width=w;
    crop.height=h;
    crop.getContext('2d').drawImage(source,0,0,w,h,0,0,w,h);
    save.href=crop.toDataURL('image/png');
    save.download='review-case-'+(i+1)+'.png';
  }
}
tabs.forEach((t,i)=>t.onclick=()=>render(i));
el('reset').onclick=()=>render(current);
render(0);



