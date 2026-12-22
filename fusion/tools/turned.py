"""Generate material maps for a lathed brass control. No photography or sprites.
Flat maps carry machining grain; elevations, moving reflections and engraving
are evaluated in the browser. Each map covers one exposed material surface.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

dest=Path(__file__).resolve().parents[1]/'src/art'
rng=np.random.default_rng(702)
def clip(v):return np.clip(v,0,1)
def smooth(v):
    t=clip(v)
    return t*t*(3-2*t)
def bell(a,w):return np.exp(-(a/w)**2)
def rgb(s):return np.array([int(s[k:k+2],16) for k in (0,2,4)],'f')
def vec(v):return v[...,None]
def lookup(x,palette):
    pts,colors=zip(*palette)
    return np.stack([np.interp(x,pts,c).astype('f') for c in zip(*map(rgb,colors))],axis=-1)
def save(name,data,w,quality=94):
    a=Image.fromarray(np.clip(data,0,255).astype('uint8')).resize((w,round(w*data.shape[0]/data.shape[1])),Image.Resampling.LANCZOS)
    a.save(dest/(name+'.webp'),quality=quality,method=6)
alloy=[(-.1,'1b0f08'),(.1,'392112'),(.24,'6b4626'),(.44,'a87237'),(.61,'cd9951'),(.81,'edc184'),(.98,'ffebb3'),(1.21,'fffef0')]
green=[(.0,'030f0c'),(.26,'10231d'),(.50,'1f3932'),(.75,'405e53'),(1.20,'85a18a')]

def surface(name):
    n=1580
    y,x=np.mgrid[-1:1:1j*n,-1:1:1j*n].astype('f')
    r=np.hypot(x,y)
    a=np.arctan2(y,x)
    def noise(s=1):
        v=rng.standard_normal(x.shape,dtype='f')
        return v if s==1 else gaussian_filter(v,s)*(3.54*s)
    # Independent groove widths, random abrasion, no periodic high-frequency moire.
    gro=np.interp(r*1650,np.arange(3000),rng.normal(0,.055,3000)).astype('f')
    groove=gro+.019*np.cos(1458*r)+.011*noise(2)
    scratch=.026*noise()+.008*noise(3)+.0038*noise(13)
    N=np.cos(a+2.36)
    az=a+.027*np.cos(3*a)
    def strip(center,width):
        return bell(2*np.sin(.5*(az-center)),width)
    field=.41+.13*N+.070*np.cos(5*a+.21)+.035*np.cos(10*a-1.3)
    for c,w,k in [(-2.53,.42,.35),(-2.32,.093,.38),(-1.73,.11,-.19),(-1.26,.41,.40),(-.93,.086,.46),(-.55,.24,-.14),(-.23,.08,-.17),(.1,.08,.4),(.36,.32,.13),(.78,.29,.39),(.99,.064,.39),(1.32,.21,-.16),(1.85,.19,.31),(2.12,.09,-.12),(2.49,.12,.21),(2.82,.21,-.19),(2.96,.055,.43)]:
        field+=k*strip(c,w)
    im=np.zeros((*r.shape,3),'f')
    def polish(rad,l,g=1,d=1,palette=alloy):
        mask=r<rad
        im[mask]=lookup((l+groove*g+scratch*d)[mask],palette)
    def enamel(rad,l):
        polish(rad,l,.07,.53,green)
    if name=='collar':
        enamel(1,.09+.08*N)
        polish(.992,.30+field*.72)
        polish(.983,.10+field*.48)
        enamel(.979,.22+N*.18)
        polish(.965,.43+.35*N+field*.81)
        polish(.956,.12+.96*field)
        polish(.932,.37-.28*N+field*.29)
        polish(.923,field*.43-.04)
        enamel(.912,.16-.12*N)
        enamel(.906,.27+.07*N-.058*np.sin(3*a))
        polish(.792,.06+field*.5)
        enamel(.787,.12-.13*N)
        polish(.774,.27+.17*N+.94*field)
        polish(.764,.075+field*.89)
        enamel(.744,.095-.095*N)
        polish(.717,.10+field*.27)
        enamel(.707,.0)
        save(name,im,1032)
    else:
        polish(1,.11+field*.7)
        polish(.994,.36+.34*N+field*.66)
        polish(.981,.08+field*.85)
        polish(.950,.17+.61*field-.16*N)
        enamel(.938,.045-.1*N)
        enamel(.918,.23+.11*N)
        polish(.905,.36+field*.76)
        polish(.897,.15+.53*field-.21*N)
        enamel(.89,.0)
        # Convex face under a soft box and two strip lights.
        interior=.70-.11*y-.056*x+(.05+.85*r)*(.075*np.cos(a*4+.17)+.127*np.cos(2*a+.88)+.046*np.sin(a*7-.84)+.19*strip(-2.1,.20)+.22*strip(-.87,.19)+.095*strip(.84,.16)-.17*strip(.5,.09))
        polish(.882,.33+.39*N+.78*field)
        polish(.871,interior,1.26)
        polish(.798,.18+field*.43)
        polish(.791,.41+.59*field)
        polish(.785,interior+.043,1.15)
        save(name,im,776,93)
def knurl():
    # Weave opposing grooves into pyramidal metal teeth. The four normals
    # are stored at four light angles for the projected cylindrical wall.
    h,w=192,1536
    v,u=np.mgrid[0:h,0:w].astype('f')
    u=(u+.5)/w*32;v=(v+.5)/h*4
    dx=((u+v)%1)*2-1;dy=((u-v)%1)*2-1
    ax=np.abs(dx);ay=np.abs(dy)
    cu=clip(.5+(ax-ay)*8)
    edge=.43+.57*smooth((1-np.maximum(ax,ay))/.21)
    relief=.043*dx+.09*dy+.023*rng.standard_normal(v.shape)
    l=cu*np.where(dx>0,.73,.23)+(1-cu)*np.where(dy>0,.49,1.07)
    save('diamond',lookup(edge*(l+relief),alloy),1000,97)
if __name__=='__main__':
    for s in ['dome','collar']:surface(s)
    knurl()
