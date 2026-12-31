"""Draws the small pictures of the rock, ice, loom and circuit themes from those of the blood one.

    uv run --with pillow python tools/theme-pictures.py
"""
import pathlib
from PIL import Image

T={'rock':dict(scheme='dark',ground='#0d0a07',panel='#17120c',line='#3b3024',dim='#aea08c',faint='#94866f',soft='#cfc2ad',ink='#fff6e6',red='#d9902f',hot='#f2b04e',text='#ece2d0',off='#6f6350',rule='#4f4232',tint='#d9902f1f',str='#b9c48c',on='#1a1108',lit='#1a1108',box='#d3b586',grp='#e0b878'),
 'ice':dict(scheme='dark',ground='#060b12',panel='#0c1520',line='#22364a',dim='#93a9bd',faint='#7f96ab',soft='#bcd0e0',ink='#ffffff',red='#4fb3e8',hot='#8bd6ff',text='#dfeaf3',off='#5b6f82',rule='#33495e',tint='#4fb3e81f',str='#e8d9a0',on='#06202f',lit='#06202f',box='#bfe6f4',grp='#a5dbef'),
 'circuit':dict(scheme='dark',ground='#06110c',panel='#0b1a13',line='#1f3d2e',dim='#93b3a2',faint='#7d9c8b',soft='#bdd6c8',ink='#f4fff8',red='#35c47e',hot='#6fe3a6',text='#dff0e6',off='#557566',rule='#2c4f3d',tint='#35c47e1f',str='#e8c670',on='#eef7f1',lit='#1d1402',box='#1d2722',grp='#8fd9b2'),
 'loom':dict(scheme='light',ground='#f3ecdc',panel='#eae1cd',line='#c9bda2',dim='#5b5343',faint='#6a614f',soft='#3d372b',ink='#15120b',red='#2b3a8c',hot='#2b3a8c',text='#1f1b13',off='#a3977e',rule='#b8ab8e',tint='#2b3a8c14',str='#a03c0c',on='#fbf6ea',lit='#2a0d00',box='#2f3d88',grp='#26327a')}
# pictures: reds follow the lit wire or accent, greys follow the ground
h=lambda c:tuple(int(c[i:i+2],16) for i in(1,3,5))
lum=lambda p:(p[0]*.3+p[1]*.59+p[2]*.11)/255
def ramp(cs,t):
    t=max(0,min(1,t))*(len(cs)-1); i=min(int(t),len(cs)-2); f=t-i; return tuple(round(a+(b-a)*f) for a,b in zip(cs[i],cs[i+1]))
R={'circuit':'#0a2417 #14492f #1f7a50 #35c47e #8df0bd #f4fff8','rock':'#241403 #5e370a #a5661a #dc9632 #f8c868 #fff3cf','ice':'#0a2a40 #1c6088 #3d9cc8 #7dd0ee #c4eefb #ffffff','loom':'#141a45 #1c2660 #26327a #2b3a8c #5868b6 #aab4e0'}
RED=[(10,10,10),(52,4,14),(122,10,28),(220,31,58),(255,104,122),(246,238,226)]
def where(p):
    best=(1e9,0)
    for i in range(5):
        for k in range(9):
            f=k/8; c=[a+(b-a)*f for a,b in zip(RED[i],RED[i+1])]; d=sum((a-b)**2 for a,b in zip(c,p)); best=min(best,(d,(i+f)/5))
    return best[1]
import functools; where=functools.lru_cache(None)(where)
for t,v in T.items():
    d=pathlib.Path('themes')/t; d.mkdir(parents=True,exist_ok=True); cs=[h(c) for c in R[t].split()]; light=v['scheme']=='light'
    for name in('dither','blood','tube','tube-full','switch','knob','icons','mini'):
        if name=='logo' and t=='ice': continue  # tools/ice.py draws it
        src=f'{name}-light.png' if light and pathlib.Path(f'{name}-light.png').exists() else f'{name}.png'
        if name=='logo': src='logo.png' if t=='ice' else 'logo-light.png'
        im=Image.open(src).convert('RGBA'); px=im.load()
        g=h(v['ground']); ink=h(v['ink'])
        if name=='logo' and t!='ice':
            # Only the paper around and inside the letters goes, and never a highlight.
            seen=set(); todo=[(x,y) for x in range(im.width) for y in (0,im.height-1)]
            paper=px[0,0]; near=lambda p: p[3]==0 or sum(abs(a-b) for a,b in zip(p[:3],paper[:3]))<40
            while todo:
                q=todo.pop()
                if q in seen or not(0<=q[0]<im.width and 0<=q[1]<im.height) or not near(px[q]): continue
                seen.add(q); todo+=[(q[0]+1,q[1]),(q[0]-1,q[1]),(q[0],q[1]+1),(q[0],q[1]-1)]
            for q in seen: px[q]=(0,0,0,0)
        for y in range(im.height):
            for x in range(im.width):
                r,gg,b,a=px[x,y]
                if not a: continue
                if name=='logo' or r-max(gg,b)>36:
                    if name=='logo' and t=='ice' and r+gg+b<48: px[x,y]=(0,0,0,0) ; continue
                    w=where((r,gg,b))
                    if name=='logo' and t=='rock': # beds of rock run through the letters
                        import math
                        yy=y+5*math.sin(x/70)+3*math.sin(x/23); w=max(.05,min(.95,min(w,.8)*.72+(.34 if int(yy/9)%3==0 else .14 if int(yy/9)%3==1 else 0)))
                    if name=='logo' and t=='loom': w=max(0,min(.86,min(w,.75)*.8+(.2 if (x+abs(y%16-8))//3%2 else 0)))
                    px[x,y]=(*ramp(cs,w),a)
                else:
                    l=lum((r,gg,b)); l=1-l if light else l
                    px[x,y]=(*tuple(round(p+(q-p)*l) for p,q in zip(g,ink)),a)
        im.save(d/f'{name}.png')
