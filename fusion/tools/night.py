"""Procedural night sky for the news constellation, with a luminous dust band."""
from pathlib import Path
from PIL import Image,ImageDraw
import numpy as np
import math
rng=np.random.default_rng(1317)
w,h=1990,1036
def field(f):
 n=rng.normal(size=(int(h/f)+1,int(w/f)+1)).astype('float32')
 return np.asarray(Image.fromarray(n).resize((w,h),Image.Resampling.BICUBIC))
y,x=np.mgrid[-.5:.5:h*1j,-.5:.5:w*1j].astype('float32')
fx=field(160)*.4+field(70)*.2
cloud=sum(field(f)*s for f,s in [(172,.65),(86,.46),(42,.31),(19,.19),(9,.13),(4,.1),(2,.05)])
fd=y-.52*x-.05*np.cos(x*10)-fx*.09
body=np.exp(-((fd-.05)/.19)**2)
thin=np.exp(-((fd-.03)/.098)**2)*(.6+.22*cloud)
intensity=.3+body*(.5+cloud*.3)+thin+.06*field(32)
intensity=np.maximum(.1,intensity)*(.9-.56*np.hypot(x,y))
col=np.clip(np.array([4,17,25])+intensity[:,:,None]*np.array([9,32,36])+np.maximum(0,cloud-1)[:,:,None]*np.array([6,4,2]),0,255)
for i in range(9400):
 a=rng.random()
 cy=int(rng.random()*h);cx=int(rng.random()*w)
 if rng.random()>.29+.6*body[cy,cx]:continue
 lum=rng.uniform(.14,.54) if a<.9 else rng.uniform(.5,.97)
 tone=[(192,214,239),(253,230,187),(168,224,222),(233,238,245)][rng.integers(0,4)]
 size=(.5+1.03*rng.random()) if a<.95 else rng.uniform(1.45,2.7)
 extent=int(size*7)
 yr=slice(max(0,cy-extent),min(h,cy+extent+1));xr=slice(max(0,cx-extent),min(w,cx+extent+1))
 u,v=np.mgrid[yr,xr];u=u-cy;v=v-cx;rr=u*u+v*v
 b=np.exp(-rr/(size*size*.58))+.052*np.exp(-rr/(size*size*9.3))
 if size>2.3:b+=.11*np.exp(-np.abs(u*v)-rr/62)
 col[yr,xr]+=np.array(tone)*b[:,:,None]*lum
p=Image.fromarray(col.clip(0,255).astype('uint8'))
p.save('src/art/night.webp',quality=92,method=5)
