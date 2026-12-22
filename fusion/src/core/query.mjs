// Build on the frozen classroom index without mutating its vocabulary or scores.
import {campusRules} from './campus-rules.mjs';

const campusPattern=source=>new RegExp(source,'i');
const campusPhrases=campusRules.campusPhrases.map(([a,b,name])=>[campusPattern(a),campusPattern(b),name]);
const campusRoles=campusRules.roles.map(([id,trigger,unit,label])=>({
  id, trigger:campusPattern(trigger), unit:campusPattern('\\b\\d[\\d,]* '+unit+'\\b'), label
}));
const campusEvents=campusRules.events.map(pair=>pair.map(campusPattern));
const campusFlags=Object.fromEntries(Object.entries(campusRules)
  .filter(([,v])=>typeof v==='string').map(([k,v])=>[k,campusPattern(v)]));

function campusIntent(rules){
  const cues=campusRules.quantities.map(([subject,proof,label])=>[
    '^(?=.*(?:'+campusRules.count+'))(?=.*(?:'+subject+'))',proof,label
  ]);
  const modifiers=rules.modifiers.map(([trigger,proof])=>[
    trigger,campusPattern(trigger).test('多少') ? [proof,...cues.map(([,p])=>p)].join('|') : proof
  ]);
  return {...rules,modifiers,cues:[...cues,...rules.cues,...campusRules.extraCues]};
}

// An operator inside a literal is searchable text. Do not split an English
// word (e.g. orchestra) or the Chinese adverb 或许.
function alternativesFor(q){
  const parts=[];
  let start=0;
  for(const token of q.matchAll(new RegExp(campusRules.operator,'gi'))){
    if(!token[1])continue;
    const part=q.slice(start,token.index).trim();
    if(part)parts.push(part);
    start=token.index+token[0].length;
  }
  if(!parts.length||!q.slice(start).trim())return [q];
  return [...new Set([...parts,q.slice(start).trim()])];
}

// Each alternative has its own global term statistics, intent and evidence.
// Divide by its winning score so the first page represents every alternative.
// An article matched twice keeps one complete, internally consistent excerpt.
function unionMatches(q,branches){
  const ordered=new Map();
  const distinct=key=>[...new Set(branches.flatMap(b=>b.parsed[key]))];
  const own=distinct('own'),added=distinct('added').filter(t=>!own.includes(t));
  const parsed={alternatives:branches.map(b=>b.query),own,added,terms:[...own,...added],
    recency:branches.some(b=>b.parsed.recency),research_overview:branches.some(b=>b.parsed.research_overview)};
  for(const branch of branches){
    const best=branch.results[0]?.score||1;
    for(const row of branch.results){
      const score=Math.round(1e6*row.score/best)/1e6;
      const previous=ordered.get(row.article_id);
      if(previous&&previous.score>=score)continue;
      const item={...row,score,matched_query:branch.query};
      if(branch.parsed.phrase)item.matched_phrase=branch.parsed.phrase;
      ordered.set(row.article_id,item);
    }
  }
  const results=[...ordered.values()].sort((a,b)=>b.score-a.score||a.rank-b.rank);
  results.forEach((r,i)=>{r.rank=i+1;});
  const {method,granularity,title_weight,corpus_version,cutoff}=branches[0];
  const status=!results.length?'empty':results.some(r=>r.best)?'ok':'no_reliable_evidence';
  const found={query:q,parsed,method,granularity,title_weight,corpus_version,cutoff,status,results};
  if(results[0]?.evidence_notice)copyCaution(found,results[0]);
  return found;
}

function copyCaution(target,source){
  for(const key of ['evidence_notice','evidence_reason','evidence_message']){
    if(source[key])target[key]=source[key];
  }
}
function campusQuery(q){
  q=q.normalize('NFKC').replace(/\s+/g,' ').trim();
  const summer=/暑期学校|暑校|暑假学校|夏季学校|\bsummer school\b/i.test(q);
  const audience=/\bhow many\b|多少|几人|人数/i.test(q);
  return q
    .replace(/留学生/g,'国际学生').replace(/外籍教师|外教/g,'国际教师')
    .replace(/入学典礼|开学典礼/g,summer?'开幕':'开学典礼').replace(/夏季学校/g,'暑期学校')
    .replace(/什么时候|哪一天|几月几[日号]/g,'哪天')
    // Keep the existing question cues without using fillers as search terms.
    .replace(/收看/g,'观看')
    .replace(/(多少人|几人|几位)(?:在线|在网上|在网上直播平台)?看/g,'$1观看')
    .replace(/\b(?:watch(?:ed|ing)?|view(?:ed|ing))\b/gi,word=>audience?'观看':word)
    .replace(/\bhow many\b/gi,'多少').replace(/\bwhen\b/gi,'何时')
    .replace(/\bwhere(?= did .{1,80} stay\b)/gi,'酒店')
    .replace(/\bwhere\b/gi,'哪里')
    .replace(/\b(women|men)['’]s doubles\b/gi,(_,team)=>/^w/i.test(team)?'女双':'男双')
    .replace(/([a-z0-9])['’]s\b/gi,'$1').replace(/\bchoir\b/gi,'choir 合唱团');
}

// "Second" alone can mean a prize or a different event. Keep the ordinal
// next to the event name in both the query and its supporting text.
function eventEdition(q){
  const words=campusRules.ordinals;
  const event=/文化节|\bcultur(?:e|al) festival\b/i.test(q)?'cultur(?:e|al) festival':
    /暑期学校|暑校|暑假学校|\bsummer school\b/i.test(q)?'summer school':null;
  if(!event)return null;
  const zh=q.match(/第\s*([一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九]|\d{1,3})\s*届/);
  const en=q.match(new RegExp('\\b(?:(\\d{1,3})(?:st|nd|rd|th)|('+words.join('|')+'))(?= (?:international |global )?'+event+'\\b)','i'));
  if(!zh&&!en)return null;
  const token=zh?.[1]??en?.[1];
  function parseOrdinal(value){
    if(!value)return words.indexOf(en[2].toLowerCase())+1;
    if(/^\d+$/.test(value))return Number(value);
    const digit=s=>'零一二三四五六七八九'.indexOf(s);
    if(!value.includes('十'))return digit(value);
    const [tens,units]=value.split('十');
    return (tens?digit(tens):1)*10+(units?digit(units):0);
  }
  const n=parseOrdinal(token);
  const ordinal=n+'(?:st|nd|rd|th)'+(words[n-1]?'|'+words[n-1]:'');
  const proof=new RegExp('\\b(?:'+ordinal+') (?:year, [\\w ]{0,24})?(?:international |global )?'+event+'\\b','i');
  return [null,proof,(zh||en)[0]];
}

// Return a source-aligned sentence. Never splice a number from one sentence
// onto an actor from another, or treat a year as the number of participants.
function sourceQuotes(article,spans){
  const pool=[];
  for(const p of article.passages){
    const chars=Array.from(p.text);
    for(const [start,end] of spans[p.passage_id]){
      pool.push({passage_id:p.passage_id,start,end,text:chars.slice(start,end).join('')});
    }
  }
  return pool;
}

function useQuote(row,quote,article){
  if(!quote)return;
  row.excerpt=quote;
  row.best=quote.passage_id;
  if(!row.evidence.includes(row.best)){
    row.evidence=article.passages.map(p=>p.passage_id).filter(id=>id===row.best||row.evidence.includes(id));
  }
}

function scopeOf(q){
  if(!campusFlags.count.test(q)||/几个校区|多少个?校区|几个国家|多少个?国家|\b(?:countries|campuses)\b/i.test(q))return null;
  const event=campusEvents.find(([condition])=>condition.test(q))?.[1];
  if(!event)return null;
  const combined=/师生|老师和学生|教师和学生|\b(?:teachers?|faculty) and students?\b/i.test(q);
  const role=combined?null:campusRoles.find(r=>r.trigger.test(q));
  const onsite=campusFlags.person.test(q),online=campusFlags.remote.test(q);
  const mode=onsite===online?null:onsite?'onsite':'online';
  if(!role&&!mode)return null;
  return {event,role,mode};
}

function attendanceQuantity(text,{role,mode}){
  if(campusFlags.institution.test(text)||!campusFlags.attendance.test(text))return false;
  const unit=role?.unit||/\b\d[\d,]* (?:people|participants?|attendees?|students?|freshmen|guests?)\b/i;
  const numbers=[...text.matchAll(/\b\d[\d,]*\b/g)];
  for(const hit of text.matchAll(new RegExp(unit.source,'ig'))){
    const end=hit.index+hit[0].length;
    if(/^(?:19|20)\d\d /.test(hit[0])&&/\b(?:opening|ceremony|class|cohort)\b/i.test(text.slice(end,end+24)))continue;
    if(campusFlags.joint.test(text.slice(end)))continue;
    if(!mode)return hit[0];
    // A second count can describe another channel in the same sentence.
    const next=numbers.find(n=>n.index>=end);
    const tail=text.slice(end,next?.index).split(/[,;]|\band\b(?=\s+\d)/i)[0];
    const before=text.slice(0,hit.index).split(/[,;]|\band\b/i).at(-1);
    const clause=before+' '+tail;
    const here=campusFlags.person.test(clause),remote=campusFlags.remote.test(clause);
    if(here!==remote&&here===(mode==='onsite'))return hit[0];
  }
  return false;
}

function noteMissing(row,reason,label=''){
  row.evidence_notice=['views_not_people','people_not_views'].includes(reason)?reason:'missing_action';
  row.evidence_reason=reason;
  row.evidence_message=campusRules.notices[reason].replace('{role}',label);
}

function checkCount(row,query,normalized,intent,article,spans){
  const excerpt=row.excerpt?.text||'';
  if(intent==='直播观看量'){
    const plays=campusFlags.audiencePlays.test(query);
    const people=campusFlags.audiencePeople.test(query);
    const views=campusFlags.view.test(excerpt),viewers=campusFlags.viewer.test(excerpt);
    if(views&&!viewers&&(people||(!plays&&/\bhow many\b/i.test(query))))noteMissing(row,'views_not_people');
    else if(viewers&&!views&&plays&&!people)noteMissing(row,'people_not_views');
    else if(!viewers&&!views)row.evidence_notice='missing_action';
    else{
      const subject=normalized.replace(/新生开学典礼|\bfreshm[ae]n opening ceremony\b/gi,'');
      const role=campusRoles.find(r=>r.trigger.test(subject));
      if(role&&!role.unit.test(excerpt))noteMissing(row,'subgroup',role.label);
    }
    return false;
  }
  const scope=scopeOf(normalized);
  if(!scope)return false;
  const {event,role,mode}=scope;
  const pool=sourceQuotes(article,spans);
  // Only move beyond the lexical matches when the title identifies the event.
  const related=pool.filter(s=>event.test(article.title)||event.test(s.text)||row.evidence.includes(s.passage_id));
  const valid=related.find(s=>attendanceQuantity(s.text,scope));
  if(valid){
    useQuote(row,valid,article);
    return true;
  }
  const institutional=role?.id==='international_students'&&pool.some(s=>
    campusFlags.institution.test(s.text)&&role.unit.test(s.text));
  const reason=institutional?'event_subgroup':mode||'subgroup';
  noteMissing(row,reason,role?.label);
  const relevant=related.filter(s=>!campusFlags.institution.test(s.text));
  // Keep a useful event reference, without foregrounding unrelated totals.
  const context=relevant.find(s=>event.test(s.text)&&!/\d[\d,]* (?:students?|teachers?|guests?|freshmen |undergraduate|participants?)\b/i.test(s.text))
    ||relevant.find(s=>event.test(s.text))||relevant[0];
  useQuote(row,context,article);
  return false;
}

export function createFusionSearch(corpus,buildIndex){
  const {index}=corpus;
  const articles=new Map(corpus.articles.map(a=>[a.article_id,a]));
  const intent=campusIntent(index.intent);
  const search=buildIndex({...corpus,index:{...index,expand:{...index.expand,...campusRules.campusTerms},intent}});
  const texts=new Map(corpus.articles.map(a=>[a.article_id,[a.publication_date,a.title,...a.passages.map(p=>p.text)].join('\n')]));
  return ({q='',...options})=>{
    const start=performance.now();
    const branches=alternativesFor(q).map(term=>runBranch(term,options));
    const found=branches.length===1?branches[0]:unionMatches(q,branches);
    found.query=q;
    found.latency_ms=Math.round((performance.now()-start)*100)/100;
    return found;
  };

  function runBranch(q,options){
    if(/^(?:"[^"]*"|“[^”]*”)$/s.test(q.trim()))return search({q,...options});
    const normalized=campusQuery(q);
    const found=search({...options,q:normalized});
    found.query=q;
    const required=campusPhrases.filter(([trigger])=>trigger.test(normalized));
    if(required.length)restrictResults(found,required,normalized);
    for(const row of found.results){
      const supported=checkCount(row,q.normalize('NFKC'),normalized,found.intent,articles.get(row.article_id),index.spans);
      if(row===found.results[0]){
        if(supported&&found.evidence_notice==='missing_action')delete found.evidence_notice;
        if(row.evidence_notice)copyCaution(found,row);
        else if(found.evidence_notice)copyCaution(row,found);
      }
    }
    return found;
  }
  function restrictResults(found,required,normalized){
    const edition=eventEdition(normalized);
    if(edition)required.push(edition);
    const years=normalized.match(/\b(?:19|20)\d\d\b/g);
    if(years?.length===1)required.push([null,new RegExp('\\b'+years[0]+'\\b'),years[0]+'（发布日期或原文）']);
    found.parsed.required=required.map(([, ,label])=>label);
    // Filter after ranking so global BM25/TF-IDF statistics and cutoff stay
    // the same. Keep the original passage IDs, hits and code-point offsets.
    found.results=found.results.filter(row=>required.every(([,proof])=>proof.test(texts.get(row.article_id))));
    found.results.forEach((row,i)=>{row.rank=i+1;});
    if(!found.results.length){
      found.status='empty';
      delete found.evidence_notice;
    }
    else if(!found.results.some(r=>r.best))found.status='no_reliable_evidence';
    else if(found.intent&&!found.evidence_notice){
      // The only action evidence may have belonged to a discarded article.
      const cue=intent.cues.find(([, ,name])=>name===found.intent);
      const proof=new RegExp(cue[1],'i');
      if(!found.results.some(r=>proof.test(r.excerpt?.text||'')))found.evidence_notice='missing_action';
    }
  }
}
