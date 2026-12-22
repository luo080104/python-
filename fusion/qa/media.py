"""Produce the three original screen recordings, animated previews, and check their decodability.
Requires Chromium, Python Playwright, Pillow and FFmpeg. Run after tools/build.py.
"""
from pathlib import Path
import sys, json, subprocess, hashlib
from PIL import Image
base=Path(__file__).resolve().parents[1]
folder=base/'release'
def run(*cmd):
 print('Running',cmd[0],cmd[1] if len(cmd)>1 else '',flush=True)
 subprocess.run(cmd,cwd=base,check=True)
def render():
 for script in ('spotlight','showcase','cinema'):
  run(sys.executable,'qa/'+script+'.py','--sample')
  run(sys.executable,'qa/'+script+'.py')
def previews():
 for name,source,fps,width,q,cut in [
  ('Details','Details',18,896,81,[]),
  ('Motion','Motion',15,880,79,[]),
  ('GZIC','Fusion',16,900,81,['-ss','20.95','-t','5.9'])]:
  run('ffmpeg','-nostdin','-v','error','-y',*cut,'-i',str(folder/f'SCUT-{source}.mp4'),'-vf',
   f'fps={fps},scale={width}:-2:flags=lanczos','-c:v','libwebp_anim','-q:v',str(q),'-loop','0','-an',str(folder/f'SCUT-{name}.webp'))
def verify():
 result={}
 for name,w,h,frames in [('Fusion',1920,1080,810),('Details',1120,500,147),('Motion',1600,900,600)]:
  path=folder/f'SCUT-{name}.mp4'
  meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-select_streams','v:0','-show_entries','stream=width,height,nb_frames,codec_name,pix_fmt,avg_frame_rate,duration','-of','json',str(path)]))['streams'][0]
  assert (meta['width'],meta['height'],int(meta['nb_frames']))==(w,h,frames),meta
  assert meta['avg_frame_rate']=='30/1' and meta['codec_name']=='h264' and meta['pix_fmt']=='yuv420p'
  run('ffmpeg','-nostdin','-v','error','-xerror','-i',str(path),'-f','null','-')
  result[path.name]=meta
 for name in ['Details','Motion','GZIC']:
  path=folder/f'SCUT-{name}.webp'
  with Image.open(path) as frame:
   assert frame.is_animated and frame.n_frames>=60 and frame.info['loop']==0
   times=0
   for i in range(frame.n_frames):
    frame.seek(i);frame.load()
    times+=frame.info['duration']
   result[path.name]=dict(duration_ms=times,width=frame.width,height=frame.height,frames=frame.n_frames)
 for name in ['Home','GZIC']:
  path=folder/f'SCUT-{name}.jpg'
  with Image.open(path) as frame:
   frame.verify()
   assert frame.size==(1920,1080)
   result[path.name]=dict(size=frame.size)
 for name,meta in result.items():
  meta['sha256']=hashlib.sha256((folder/name).read_bytes()).hexdigest()
 result['source_sha256']=hashlib.sha256((folder/'SCUT-Insight-Fusion.html').read_bytes()).hexdigest()
 print(json.dumps(result,indent=1),flush=True)
 (base/'qa/media.json').write_text(json.dumps(result,indent=1))
if __name__=='__main__':
 if '--check' not in sys.argv:
  if '--previews-only' not in sys.argv:render()
  previews()
 verify()
