"""Optional offline axe scan of the portable site. Supply the local path to axe.min.js.
Only rule names, counts and selectors are recorded. Gradient contrast needs human review.
"""
from render import sync_playwright, prep, root, finish
from pathlib import Path
import json, sys
if len(sys.argv)!=2:raise SystemExit("usage: python qa/access.py /path/to/axe-core/axe.min.js")
source=Path(sys.argv[1]).read_text()
probe="""async()=>{
 const scan=await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations','incomplete']});
 const pack=r=>[r.id,r.nodes.length,r.nodes[0]?.target,r.nodes[0]?.failureSummary?.slice(0,280)];
 return {version:axe.version,passes:scan.passes.length,violations:scan.violations.map(pack),manual:scan.incomplete.map(r=>[r.id,r.nodes.length])};
}"""
def run(browser,w,h):
 p=prep(browser,w,h,reduce=True);results={};errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 for route in ['home','results','read','saved','pair','verify','audit','rank','room','atlas']:
  p.goto('https://offline.test/#'+route)
  p.wait_for_selector('body[data-view='+route+']')
  if route=='home':p.add_script_tag(content=source)
  finish(p)
  def collect(key):
   data=p.evaluate(probe)
   results[key]=data
   if data['violations']:print(w,key,data['violations'],flush=True)
  collect(route)
  if route=='home':
   first=p.locator('.why').first
   first.click();collect('method-dialog');p.keyboard.press('Escape')
  if route=='atlas':
   p.locator('.node').first.click();collect('star-cards')
  if route=='read':p.locator('.ribbon-tab').click()
  if route=='audit':p.locator('[data-action=inspect]').click();collect('checked')
  if route=='verify':
   p.locator('[data-action=source-choice]').click()
   p.locator('#source-filter').fill('Bari');collect('choose-source')
   p.locator('dialog [data-action=close]').click()
 p.close()
 assert not errors,errors
 return results
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-dev-shm-usage','--no-sandbox'])
 report={f'{w}x{h}':run(b,w,h) for w,h in [(1440,900),(390,844)]}
 b.close()
 (root/'qa/access.json').write_text(json.dumps(report,indent=1,ensure_ascii=False))
 print('Cases',sum(len(scenes) for scenes in report.values()),'Issues',sum(len(case['violations']) for scenes in report.values() for case in scenes.values()))
