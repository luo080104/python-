function header(){
 const last=indexBox($('.navigation'));
 const focus={results:'home',read:'room',pair:'room',audit:'verify'}[state.view]||state.view;
 const n=savedNotes().length;
 $('.mast').innerHTML=`<button data-action="go" data-page="home" class="brand" aria-label="SCUT Insight，回到首页">${logo}<span>SCUT <em>Insight</em></span></button>
 <nav class="navigation" aria-label="主要功能">${pointerIndex}${navItems.map(([id,label])=>commandPage(id,label,'nav-tab',focus===id?'aria-current="page"':'')).join('')}</nav>
 <div class="head-right">
 ${commandPage('saved',ico('bookmark',17)+'<span>收藏</span>'+`<b class="badge" ${n?'':'hidden'}>${n}</b>`,'shelf-link',`aria-label="我的收藏，${n} 条" ${focus==='saved'?'aria-current="page"':''}`)}
 <i class="split"></i>
 ${clickVal('tour',ico('play',13)+'<span>演示</span>','try-tour','aria-label="播放融合版演示"')}
 ${clickVal('menu',ico('menu',21),'menu-open','aria-label="打开功能菜单" aria-haspopup="dialog"')}
 </div>`;
 placeIndex($('.navigation'),last);
}
function footer(){
 $('.footer').innerHTML=`<span class="source-line">华南理工大学英文新闻 <i></i> 收录至 ${latest}</span><div>${clickVal('about','关于馆藏','plain')}${clickVal('motion',reduced()?'已减少动效':'减少动效','plain',`aria-pressed="${reduced()}"`)}</div>`;
}
function showModal(title,content,name=''){
 modal.className=name;
 modal.innerHTML=`<div class="dialog-head"><h2 id="modal-name">${title}</h2>${clickVal('close',ico('close',20),'icon-btn','aria-label="关闭"')}</div>${content}`;
 if(!modal.open)modal.showModal();
 enterSheet();
}
function menu(){
 showModal('SCUT Insight',`<div class="menu-links">${navItems.map(([v,t],i)=>commandPage(v,ico(['search','book','compass','chart','scan'][i],20)+t,state.view===v?'selected':'')).join('')}${commandPage('saved',ico('bookmark',20)+'我的收藏')}${commandPage('audit',ico('check',20)+'馆藏检查')}</div>
 <div class="menu-utility">${clickVal('about','关于馆藏','plain')}${clickVal('motion',reduced()?'已减少动效':'减少动效','plain')}</div>`,'menu');
}
function about(){
 showModal('关于馆藏',`<div class="about"><h3>华南理工大学英文新闻</h3>
 <p>这份独立界面使用 2.6.4 的公开快照。共 ${articles.size} 篇报道、${parts.size} 个段落，发布日期从 ${niceDate(dates[0])} 到 ${latest}。栏目页 11 至 14 未收齐，不能代表官网全部新闻。</p>
 <p>中英文检索在本机完成，按词频与逆文档频率匹配标题和正文。部分中文主题通过词表扩展成英文检索词。单独查“国际校区”或“GZIC”会匹配英文全称 Guangzhou International Campus。中文短标题仅供浏览，引用以报道原文为准。</p>
 <p>原文核对使用保存的网页片段。收藏只保存在当前浏览器中，可以导出后在其他设备恢复。内置演示不会写入收藏。</p>
 <p>界面建筑取自<a class="plain" href="https://www2.scut.edu.cn/gzic/30322/list.htm" target="_blank" rel="noopener noreferrer">广州国际校区校园风光</a>，按《公共实验楼》《潋滟湖光》《长桥卧波》等视角绘制，日出为艺术演绎。</p>
 <p class="about-hash">语料摘要 <code>${corpus.corpus_sha256}</code></p>
 ${commandPage('audit','检查这份馆藏','primary')}</div>`);
}
function pressCap(label){
 return `<button type="submit" class="primary plunger"><span class="push-face"><i></i><b>${label}</b></span></button>`;
}
function searchField(value='',compact=false){
 return `<form role="search" id="query-form" class="search-field ${compact?'mini':''}">
 <label>${ico('search',21)}<input name="q" type="search" aria-label="输入中文或英文检索词" maxlength="140" value="${esc(value)}" placeholder="${sample}" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false"></label>
 ${pressCap('检索')}</form>`;
}
function suggestions(){
 return `<div class="try"><span>试试</span>${examples.map(x=>clickVal('example',x,'example',`data-q="${x}"`)).join('')}</div>`;
}
function methodSwitch(){
 return `<div class="methods" role="group" aria-label="排序算法">${['bm25','tfidf'].map((k,i)=>clickVal('method','<i></i>'+(i?'TF-IDF':'BM25'),'method',`data-method="${k}" aria-pressed="${k===state.method}"`)).join('')}</div>`;
}
function smallHeading(title,extra=''){
 return `<div class="section-head"><h2>${title}</h2><i></i>${extra}</div>`;
}
function entrance(view,title,caption,art,kind){
 return `<button class="access ${kind}" data-page="${view}" data-action="go">
 <span class="gateway-pic">${art}</span><span class="gate-label"><strong>${title}</strong><span>${caption}</span></span>
 </button>`;
}
function portal(){
 const illustration=`<span class="facade"><span class="ridge"></span><span class="academy"></span>${gatewayPanes()}</span>`;
 return `<section class="stacks">
 ${smallHeading('探索馆藏',`<span class="cutoff">收录至 <time>${latest}</time></span>`)}
 <div class="entrances">
 ${entrance('room','书院阅览室','按月份翻阅报道',illustration,'library-tile')}
 ${entrance('atlas','按主题找','点亮主题，发现关联报道',orrery(),'atlas-tile')}
 ${entrance('verify','原文核对','对照网页与英文原段',proofLens(),'proof-tile')}
 </div></section>`;
}
function pickStories(){
 return `<section class="picked">${smallHeading('精选报道',commandPage('room',ico('book',16)+'全部报道','plain'))}
 <div class="featured">${chosenThemes.map((id,j)=>{
 const a=byId(id);
 return articleButton(id,`<i class="medal m${j}" aria-hidden="true"></i><span>${dateline(a)}<strong>${choiceTitles[id]}</strong></span>`,'story');
 }).join('')}</div></section>`;
}
function home(){
 return `<div class="wrap home">
 <section class="machine bronze">
 ${screws()}
 <div class="heading">
 <div class="eyebrow"><span class="pilot"></span>华南理工大学 <i></i> 英文新闻</div>
 <h1><span>新闻检索台</span><i class="seal">华工</i></h1>
 <p>用中文或英文提问，找到报道里的英文原句。</p></div>
 <div class="ask">${searchField(state.queryDraft)}${suggestions()}</div>
 <div class="engine-tools"><span>检索方式</span>${methodSwitch()}${clickVal('why',ico('info',17),'why','aria-label="两种检索方式有什么区别" title="了解检索方式"')}</div>
 <div class="gauge">${instrument()}<span class="dial-legend">${articles.size} 篇报道 <i></i> ${parts.size} 个段落</span></div>
 <canvas class="tidelines" aria-hidden="true"></canvas>
 </section>${portal()}${pickStories()}</div>`;
}
function why(){
 showModal('两种检索方式',`<div class="about"><h3>BM25</h3><p>关注关键词是否出现在文中，也考虑篇幅长短。同一个词反复出现，带来的加分会逐渐减少。</p><h3>TF-IDF</h3><p>把查询和新闻表示成带权重的词向量，再计算它们的相似度。报道中常出现、在整个新闻库里又较少见的词更受重视。</p>
 <p>两者都检索标题和正文。点“比较排名”可以改变标题的权重，观察同一篇报道的位置。</p>
 ${commandPage('rank','比较排名','primary')}</div>`);
}

