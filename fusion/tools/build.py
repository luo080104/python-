"""Build both the portable motion study and the matching self-hosted static folder."""
from pathlib import Path
import sys,re,hashlib,json,base64,shutil,subprocess
root=Path(__file__).resolve().parents[1]
src=root/'src'
site=root/'build/site'
site.mkdir(exist_ok=True,parents=True)
release=root/'release'
release.mkdir(exist_ok=True)
def read(file):return (src/file).read_text(encoding='utf-8')
def js(s):return re.sub(r'</script',lambda m:'<\\/script',s,flags=re.I)
assetpath=(site/'art')
assetpath.mkdir(exist_ok=True)
def dataurl(path):
 typ={'.mp4':'video/mp4','.webp':'image/webp','.woff2':'font/woff2','.jpg':'image/jpeg'}[path.suffix]
 return f'data:{typ};base64,'+base64.b64encode(path.read_bytes()).decode()
c=json.loads(read('news.json'));sources=json.loads(read('source-index.json'))
assert len(c['articles'])==117 and len(sources)==117
assert all(p['passage_id'] in sources[a['article_id']]['markup'] for a in c['articles'] for p in a['passages'])
payload='const corpus='+js(read('news.json').strip())+';\nconst sources='+js(read('source-index.json').strip())+';\n'
styles='\n'.join(path.read_text(encoding='utf-8') for path in sorted((src/'css').glob('*.css')))
content=['core/search.mjs','core/campus-rules.mjs','core/query.mjs','core/integrity.js','core/excerpt.js','core/atlas-motion.js','core/dial-pose.js','artwork.js','model.js','feel.js','page-motion.js','layout.js','search.js','reading.js','notes.js','verify.js','rank.js','stars.js','instrument.js','loupe.js','bank.js','caustics.js','lake.js','shore.js','desk.js','tour.js','main.js']
code='\n\n'.join('// '+p+'\n'+re.sub(r'(?m)^export (function|const) ',r'\1 ',read(p)) for p in content)
code=code.replace("import {campusRules} from './campus-rules.mjs';","")
subprocess.run(['node','--check'],input=code.encode('utf-8'),check=True)
credits=(read('LICENSE.txt')+'\n'+read('FONT-LICENSE.txt')).replace('--','—')
markup=read('template.html').replace('/*@style*/',styles).replace('/*@data*/',payload).replace('/*@script*/',js(code)).replace('@credits',credits)
inline=markup
for f in sorted((src/'art').iterdir()):
 path='art/'+f.name
 if path not in markup:continue
 shutil.copy(f,site/path)
 inline=inline.replace(path,dataurl(f))
assert not re.search(r'url\(art\/',inline)
for f,txt in [(site/'index.html',markup),(release/'SCUT-Insight-Fusion.html',inline)]:
 f.write_bytes(txt.encode('utf-8'));print(f.relative_to(root),round(f.stat().st_size/1e6,2),'MB')
