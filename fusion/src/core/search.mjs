// In-browser counterpart of retrieval.py. Python supplies the frozen sentence
// offsets and expansion dictionary. No rankings or example answers are stored.
const unique = xs => [...new Set(xs)];
const round = x => Math.round(x*1e6)/1e6;
const norm = text => text.toLowerCase().replace(/[₀-₉]/g,c=>c.charCodeAt(0)-8320).replace(/\s+/g,' ');
function frequencies(words) {
  const tf = new Map();
  for(const w of words) tf.set(w,(tf.get(w)||0)+1);
  return tf;
}
function channel(items,field,tokenize) {
  const docs = new Map(), vocab=[];
  let total=0;
  for(const item of items) {
    const text=norm(item[field]), words=tokenize(text), tf=frequencies(words);
    total+=words.length;
    docs.set(item,{tf,length:words.length,text});
    vocab.push(...tf.keys());
  }
  const df=frequencies(vocab), n=items.length, avg=total/n;
  const idf=w=>1+Math.log((1+n)/(1+df.get(w)));
  const vector=tf=>{
    const v=new Map();
    for(const [w,f] of tf) if(df.has(w)) v.set(w,f*idf(w));
    const length=Math.hypot(...v.values());
    for(const [w,value] of v) v.set(w,value/length);
    return v;
  };
  for(const doc of docs.values()) doc.v=vector(doc.tf);
  return ({terms,own,phrase},method)=>{
    const q=vector(frequencies(tokenize(terms.join(' '))));
    return item=>{
      const {tf,v,text,length}=docs.get(item);
      const hit=terms.filter(w=>tf.has(w));
      let score=0;
      if(method==='tfidf'){
        for(const [w,f] of q) score+=f*(v.get(w)||0);
      }else{
        for(const w of hit){
          const f=tf.get(w), d=df.get(w);
          score+=Math.log(1+(n-d+.5)/(d+.5))*f*2.2/(f+1.2*(.25+.75*length/avg));
        }
      }
      if(phrase) score=Math.max(score,1e-9);
      else if(own.length>1 && text.includes(own.slice(0,3).join(' '))) score*=1.15;
      return {score,hit};
    };
  };
}
function phrasePattern(phrase) {
  if(!phrase) return null;
  const literal=phrase.replace(/[.*+?^$()|[\]\\]/g,'\\$&').replaceAll(' ','\\s+');
  const word='[\\p{L}\\p{N}_]';
  return new RegExp((/^[\p{L}\p{N}]/u.test(phrase)?'(?<!'+word+')':'')+literal+
    (/[\p{L}\p{N}]$/u.test(phrase)?'(?!'+word+')':''),'iu');
}
function missingDetail(q,context){
  if(/\b(?:fees?|tuition|ticket price|admission price)\b|学费|票价|报名费/i.test(q) &&
     !/\b(?:fees?|tuition|fare|waived?|free of charge|yuan|dollars?|RMB|CNY|USD)\b|[$¥£€]/i.test(context)) return true;
  const name=q.match(/\b([A-Z][a-zA-Z-]+) (?:Prize|Medal|Cup|Scholarship|Fellowship)\b/)?.[1];
  return name && !/^(the|which|what|this|that)$/i.test(name) && !new RegExp('\\b'+name+'\\b','i').test(context);
}
function selectSentence(q,terms,tokenize) {
  const quantity=/\bhow (?:many|much)|\b(?:percentage|maximum|minimum)\b|多少|百分之/i.test(q);
  const dated=/\bwhen\b|\bwhat date\b|何时|哪天/i.test(q);
  const title=/\b(?:title|titled|entitled)\b|题名|标题/i.test(q);
  const object=q.match(/^\s*(?:which|what)\s+([^?!.,;]{1,96}?)\s+(?:did|do|does|has|have|had|can|will|would)\b/i)?.[1]||'';
  const focus=tokenize(object.split(/\b(?:in|from|of|for|on|with)\b/i)[0]);
  const head=unique(focus),pairs=focus.slice(1).map((w,i)=>focus[i]+' '+w);
  function better(a,b) {
    for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return a[i]>b[i];
    return false;
  }
  return (sentences,preferred)=>{
    let best=null,key=null;
    for(const {quote,words} of sentences){
      const {text,passage_id}=quote;
      const hits=terms.filter(t=>words.includes(t));
      if(!hits.length) continue;
      const form=Number(quantity&&/\d/.test(text))+Number(dated&&/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\.?\s+\d|\b(?:19|20)\d\d\b/i.test(text));
      const named=title&&/\b(?:title|titled|entitled)\b\s*[“"‘']/i.test(text);
      let overlap=hits.length,bonus=0;
      if(head.length>=2){
        overlap-=Number(hits.includes('s'));
        const count=head.filter(w=>hits.includes(w)).length;
        const adjacent=words.some((w,i)=>i>0&&pairs.includes(words[i-1]+' '+w));
        bonus=count+3*Number(adjacent)+2*Number(count===head.length);
      }
      const candidate=[named,overlap+2*form+bonus,overlap,passage_id===preferred];
      if(!key||better(candidate,key)){key=candidate;best=quote;}
    }
    return best;
  };
}
// Regexes come from the locally bundled Python configuration, never the query.
function queryIntent(q,rules){
  if(!rules)return null;
  const matches=([pattern])=>new RegExp(pattern,'i').test(q);
  const cue=rules.cues.find(matches);
  if(!cue)return null;
  const active=rows=>rows.filter(matches).map(([,expr])=>new RegExp(expr,'i'));
  const exclude=cue[3]&&new RegExp(cue[3],'i');
  const action=new RegExp(cue[1],'i'),subjects=active(rules.subjects),modifiers=active(rules.modifiers);
  return {name:cue[2],pick(title,pool,byId,terms){
    let best=null,top=-1;
    for(const {quote,words} of pool){
      if(quote.text.trim().split(/\s+/).length<14&&!/[.!?]/.test(quote.text))continue;
      if(!action.test(quote.text)||exclude?.test(quote.text)||!modifiers.every(m=>m.test(quote.text)))continue;
      if(!subjects.every(m=>m.test(title)||m.test(byId.get(quote.passage_id))))continue;
      const overlap=terms.filter(t=>words.includes(t)).length;
      if(!overlap)continue;
      const bonus=rules=>rules.filter(m=>m.test(quote.text)).length;
      const key=bonus(subjects)*(terms.length+1)+overlap;
      if(key>top){top=key;best=quote;}
    }
    return best;
  }};
}

export function indexCorpus({articles,index,corpus_version}){
  const stop=new Set(index.stop);
  const tokenize=s=>(norm(s).match(/[a-z0-9]+/g)||[]).filter(w=>!stop.has(w))
    .map(w=>w.length>3&&w.endsWith('s')&&!w.endsWith('ss')?w.slice(0,-1):w);
  function parse(q){
    const quoted=q.trim().match(/^(?:"(.*)"|“(.*)”)$/s);
    if(quoted){
      const phrase=(quoted[1]??quoted[2]).trim().replace(/\s+/g,' '),own=unique(tokenize(phrase));
      return {terms:own,own,added:[],phrase,recency:false,research_overview:false};
    }
    const bare=q.replace(/\b(latest|recent|recently|newest|new)\b|最近|最新|近期/gi,' ');
    const recency=bare!==q, own=unique(tokenize(bare));
    const research_overview=recency && (own.length?own.includes('research')&&own.every(t=>index.research.includes(t)):
      /^(?:华工|华南理工大学)?(?:有哪些|的)?(?:科研|研究)(?:成果|进展|发现)?(?:有哪些|有什么)?[？?]?$/.test(bare.trim()));
    const expansion=research_overview?'research paper study findings published developed breakthrough':
      Object.entries(index.expand).filter(([key])=>bare.toLowerCase().includes(key)).flatMap(([,words])=>words).join(' ');
    const added=unique(tokenize(expansion)).filter(t=>!own.includes(t));
    return {terms:[...own,...added],own,added,recency,research_overview};
  }
  const passages=articles.flatMap(a=>a.passages),byId=new Map(),sentences=new Map();
  for(const p of passages){
    const chars=Array.from(p.text),passage_id=p.passage_id;
    byId.set(passage_id,p.text);
    sentences.set(p,index.spans[passage_id].map(([start,end])=>{
      const text=chars.slice(start,end).join('');
      return {quote:{passage_id,start,end,text},words:tokenize(text)};
    }));
  }
  const titles=channel(articles,'title',tokenize),bodies=channel(passages,'text',tokenize);
  const dates=articles.map(a=>a.publication_date).sort(),cutoff=dates.at(-1);
  return ({q='',topic,month,method='bm25',title_weight=.3})=>{
    const start=performance.now(),parsed=parse(q),pattern=phrasePattern(parsed.phrase);
    const w=Math.max(0,Math.min(1,title_weight));
    const base={query:q,parsed,corpus_version,cutoff,method,granularity:'passage+title',title_weight:w};
    const finish=(status,results=[])=>({...base,status,results,latency_ms:Math.round((performance.now()-start)*100)/100});
    if(!pattern&&!parsed.terms.length) return finish('blank');
    const rankTitle=titles(parsed,method),rankBody=bodies(parsed,method),rows=[];
    const intent=pattern?null:queryIntent(q,index.intent);
    if(intent)base.intent=intent.name;
    const preferred=new Set();
    const select=selectSentence(q,parsed.terms,tokenize);
    for(const a of articles){
      const {article_id,publication_date:date}=a;
      if((topic&&a.topic!==topic)||(month&&!date.startsWith(month))) continue;
      const title=pattern&&!pattern.test(a.title)?{score:0,hit:[]}:rankTitle(a);
      const hit=[...title.hit],evidence=[],pool=[];
      let best=null,body=0,excerpt=null;
      for(const p of a.passages){
        const spans=sentences.get(p);
        const exact=pattern&&spans.find(s=>pattern.test(s.quote.text));
        if(pattern&&!exact) continue;
        const r=rankBody(p);
        if(!r.score) continue;
        if(r.score>body){body=r.score;best=p.passage_id;excerpt=exact?.quote;}
        hit.push(...r.hit);
        evidence.push(p.passage_id);
        pool.push(...spans);
      }
      if(!body&&!title.score) continue;
      const specific=intent?.pick(a.title+' '+(a.passages[0]?.text||'').slice(0,480),pool,byId,parsed.terms);
      if(specific)preferred.add(article_id);
      excerpt=excerpt||specific||select(pool,best);
      rows.push({date,article_id,title_score:title.score,body_score:body,hit:unique(hit).sort(),
        best:excerpt?.passage_id||best,excerpt,evidence});
    }
    if(!rows.length) return finish('empty');
    const maxT=Math.max(...rows.map(r=>r.title_score))||1,maxB=Math.max(...rows.map(r=>r.body_score))||1;
    for(const r of rows){
      const title=r.title_score/maxT,body=r.body_score/maxB;
      r.title_score=round(title);r.body_score=round(body);
      let score=(1-w)*body+w*title;
      if(parsed.research_overview){
        const days=(Date.parse(cutoff)-Date.parse(r.date))/86400000;
        const research=articles.find(a=>a.article_id===r.article_id).topic==='科研进展';
        score=.25*score+.35*Number(index.outcomes.includes(r.article_id))+.3*2**(-days/45)+.1*Number(research);
      }else if(parsed.recency) score=.8*score+.2*(dates.lastIndexOf(r.date)+1)/dates.length;
      if(intent)score=.56*score+(preferred.has(r.article_id) ? .44 : 0);
      r.score=round(score);
    }
    rows.sort((a,b)=>b.score-a.score||b.date.localeCompare(a.date)||a.article_id.localeCompare(b.article_id));
    rows.forEach((r,i)=>{r.rank=i+1;delete r.date;});
    if(!pattern&&!parsed.terms.some(t=>/[a-z]/i.test(t))) base.evidence_notice='numbers_only';
    else if(intent&&!preferred.size) base.evidence_notice='missing_action';
    else {
      const context=rows.slice(0,4).map(r=>byId.get(r.best)).join(' ');
      if(intent?.name==='获奖数量' && rows.length && /今年|this year/i.test(q) && cutoff &&
          !(articles.find(a=>a.article_id===rows[0].article_id).title+' '+(byId.get(rows[0].best)||'')).includes(cutoff.slice(0,4)))
        base.evidence_notice='missing_year';
      else if(!pattern&&index.intent?.day_query&&new RegExp(index.intent.day_query,'i').test(q)
          && !new RegExp(index.intent.day_proof,'i').test(context))base.evidence_notice='missing_day';
      else if(missingDetail(q,context))base.evidence_notice='missing_detail';
    }
    return finish(rows.some(r=>r.best)?'ok':'no_reliable_evidence',rows);
  };
}
