import {pct,safe,displayDate} from './core.js';
import {approvedTotal} from './points.js';
import {strengthAt,summarize,discrepancies} from './summary.js';
import {summaryTable,discrepancyTable} from './report-export.js';
export function buildFullData({classes,assignments,profiles,entries,strengths,days,start,end,school,emis,generatedBy,points=[],monthlyCap=null}){
 const daily=days.map(date=>{
  const records=classes.map(c=>{const e=entries.find(x=>x.date===date&&x.class_id===c.id);return {cls:c,entry:e,strength:strengthAt(c,date,strengths,entries)};});
  const recorded=records.filter(r=>r.entry);
  const present=recorded.reduce((n,r)=>n+r.entry.present,0),enrollment=recorded.reduce((n,r)=>n+r.entry.strength_snapshot,0);
  return {date,records,percent:enrollment?pct(present,enrollment):null,missing:records.filter(r=>!r.entry||r.strength===null).map(r=>r.cls.label_ur)};
 });
 const classRows=classes.map(cls=>{const found=daily.map(d=>d.records.find(r=>r.cls.id===cls.id));const recorded=found.filter(r=>r.entry),p=recorded.reduce((n,r)=>n+r.entry.present,0),e=recorded.reduce((n,r)=>n+r.entry.strength_snapshot,0);return {cls,percent:e?pct(p,e):null,grid:found.map(r=>r.entry?pct(r.entry.present,r.entry.strength_snapshot):null),missing:found.length-recorded.length};});
 const ranked=classRows.filter(r=>r.percent!==null).sort((a,b)=>b.percent-a.percent);
 const sumPresent=daily.reduce((n,d)=>n+d.records.reduce((m,r)=>m+(r.entry?.present||0),0),0),sumEnrollment=daily.reduce((n,d)=>n+d.records.reduce((m,r)=>m+(r.entry?.strength_snapshot||0),0),0);
 const block=[{label:`${start} — ${end}`,start,end}];
 const incharges=summarize(classes,assignments,profiles,entries,strengths,days,block);
 const gaps=discrepancies(entries,assignments,profiles,classes);
 const checks={verified:entries.filter(e=>e.verification==='verified').length,corrected:entries.filter(e=>e.verification==='corrected').length,notChecked:entries.filter(e=>e.verification==='not_checked').length};
 const pointTotals=profiles.filter(p=>p.role==='teacher').map(p=>({name:p.full_name,total:approvedTotal(points.filter(x=>x.profile_id===p.id),monthlyCap)}));
 return {start,end,school,emis,generatedBy,daily,classRows,best:ranked.slice(0,5),worst:ranked.slice(-5).reverse(),average:pct(sumPresent,sumEnrollment),missing:daily.flatMap(d=>d.missing.map(c=>`${displayDate(d.date)} ${c}`)),incharges,gaps,checks,pointTotals,pointsAvailable:points.length>0};
}
const table=(heads,rows)=>`<table><thead><tr>${heads.map(h=>`<th>${safe(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(v=>`<td>${safe(v??'—')}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export function fullReportHTML(r){const title=`${safe(r.school)} · EMIS ${safe(r.emis)}`;const cover=`<section class="page cover"><h1>${title}</h1><h2>مکمل حاضری رپورٹ / Full attendance report</h2><p>${displayDate(r.start)} — ${displayDate(r.end)}</p><p>Generated ${new Date().toLocaleString('en-GB',{timeZone:'Asia/Karachi'})} · ${safe(r.generatedBy)}</p>${r.missing.length?`<div class="stamp">INCOMPLETE — ${r.missing.length} missing class-days</div>`:'<p>Complete ✓</p>'}</section>`;
 const summary=`<section class="page"><h2>School summary</h2><p>Working days: ${r.daily.length} · School attendance: ${r.average}% · Missing entries: ${r.missing.length}</p>${table(['Date','Attendance %','Missing classes'],r.daily.map(d=>[displayDate(d.date),d.percent===null?'—':d.percent+'%',d.missing.join('، ')||'—']))}<h3>Best five</h3>${table(['Class','Average %'],r.best.map(x=>[x.cls.label_ur,x.percent]))}<h3>Lowest five</h3>${table(['Class','Average %'],r.worst.map(x=>[x.cls.label_ur,x.percent]))}</section>`;
 // Split long periods into 7-day landscape grids to keep every column readable on A4.
 const chunks=[];for(let i=0;i<r.daily.length;i+=7)chunks.push(r.daily.slice(i,i+7));
 const grids=chunks.map((chunk,i)=>`<section class="page wide"><h2>Class-wise daily attendance ${i+1}/${chunks.length}</h2>${table(['Class','Period %',...chunk.map(d=>displayDate(d.date))],r.classRows.map(x=>[x.cls.label_ur,x.percent===null?'—':x.percent+'%',...chunk.map(d=>{const index=r.daily.indexOf(d);return x.grid[index]===null?'—':x.grid[index]+'%';})]))}</section>`).join('');
 const form2=`<section class="page wide"><h2>Incharge summary</h2>${summaryTable(r.incharges,[{label:`${r.start} — ${r.end}`}])}</section>`;
 const verification=`<section class="page wide"><h2>Verification</h2><p>Verified: ${r.checks.verified} · Corrected: ${r.checks.corrected} · Not checked: ${r.checks.notChecked}</p>${discrepancyTable(r.gaps)}</section>`;
 const points=`<section class="page"><h2>Teacher points totals</h2>${r.pointsAvailable?table(['Teacher','Approved points'],r.pointTotals.map(x=>[x.name,x.total])):'<p>Not available until the points workflow is in use.</p>'}<h2>Principal signature</h2><p style="margin-top:55px">___________________________</p></section>`;
 return `<!doctype html><html lang="ur" dir="rtl"><head><meta charset="utf-8"><title>Full report ${r.start} — ${r.end}</title><style>@font-face{font-family:Urdu;src:url("${new URL(`${import.meta.env.BASE_URL}print-font.woff2`,location.origin).href}") format("woff2")}@page{size:A4 portrait;margin:12mm;@bottom-left{content:"${safe(r.start)} — ${safe(r.end)}";font:9px sans-serif}@bottom-right{content:"Page " counter(page);font:9px sans-serif}}@page wide{size:A4 landscape;margin:10mm;@bottom-left{content:"${safe(r.start)} — ${safe(r.end)}";font:9px sans-serif}@bottom-right{content:"Page " counter(page);font:9px sans-serif}}body{font:11px Urdu,serif;color:#111}h1{text-align:center;font-size:23px}h2{font-size:17px}.page{break-after:page;page-break-after:always}.page:last-child{break-after:auto}.wide{page:wide}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:8px 0}td,th{border:1px solid #333;padding:3px;overflow-wrap:anywhere;text-align:center}th{background:#eee}.cover{text-align:center;padding-top:28mm}.stamp{border:3px solid #a22;color:#a22;padding:12px;margin:20px}footer{position:fixed;bottom:0;font-size:9px}.controls{position:fixed;top:0;left:0}@media print{.controls{display:none}}</style></head><body><button class="controls" onclick="window.print()">Print / Save PDF</button>${cover}${summary}${grids}${form2}${verification}${points}<footer>${safe(r.start)} — ${safe(r.end)} · ${title}</footer></body></html>`;
}
export function printFullReport(report){const uri=URL.createObjectURL(new Blob([fullReportHTML(report)],{type:'text/html'}));if(!window.open(uri,'_blank'))throw Error('Allow pop-ups to print');setTimeout(()=>URL.revokeObjectURL(uri),60000);}
export async function exportFullReport(r){const XLSX=await import('xlsx');const wb=XLSX.utils.book_new();function sheet(name,data){XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(data),name);}
 sheet('Cover',[['School',r.school],['EMIS',r.emis],['From',r.start],['To',r.end],['Generated by',r.generatedBy],['Missing class-days',r.missing.length]]);
 sheet('School summary',[['Date','Attendance %','Missing'],...r.daily.map(d=>[d.date,d.percent,d.missing.join('، ')])]);
 sheet('Class daily grid',[['Class','Period %',...r.daily.map(d=>d.date)],...r.classRows.map(x=>[x.cls.label_ur,x.percent,...x.grid])]);
 sheet('Incharge summary',[['Name','Classes','Enrollment','Assembly','Assembly %','Class','Class %'],...r.incharges.map(g=>[g.name,g.classes.map(c=>c.label_ur).join('، '),g.enrollment,g.blocks[0].assembly.count,g.blocks[0].assembly.percent,g.blocks[0].class.count,g.blocks[0].class.percent])]);
 sheet('Verification',[['Verified',r.checks.verified],['Corrected',r.checks.corrected],['Not checked',r.checks.notChecked],[],['Teacher','Checked','Verified','Corrected','Avg gap %'],...r.gaps.map(g=>[g.name,g.checked,g.verified,g.corrected,g.averageGap])]);
 sheet('Corrections',[['Date','Teacher','Class','Reported','Counted','Gap %'],...r.gaps.flatMap(g=>g.corrections.map(c=>[c.date,g.name,c.cls,c.reported,c.counted,c.gap]))]);
 sheet('Teacher points',[['Teacher','Approved points'],...r.pointTotals.map(x=>[x.name,r.pointsAvailable?x.total:'Not available'])]);
 XLSX.writeFile(wb,`full-report-${r.start}-${r.end}.xlsx`);
}
