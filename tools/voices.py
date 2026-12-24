#!/usr/bin/env python3
"""Makes what the two stands say: sounds/*.mp3 (played by `say` in js/sfx.js).

Needs ffmpeg and `pip install kokoro-onnx soundfile scipy`. The voice model is Kokoro-82M (Apache 2.0), downloaded on
the first run (325 MB) into the folder given as the first argument. Then run tools/stamp.py. The game doesn't need any of this.
"""
import os, pathlib, subprocess, sys, urllib.request
import numpy as np, soundfile as sf
from scipy.signal import resample_poly, fftconvolve, butter, sosfilt
from kokoro_onnx import Kokoro
out=pathlib.Path(__file__).resolve().parent.parent/'sounds'
os.chdir(sys.argv[1])
URL='https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/'
names=['bm_george','am_onyx','bm_lewis','am_puck','am_fenrir']
for f in ['onnx/model.onnx']+[f'voices/{n}.bin' for n in names]:
    if not os.path.exists(os.path.basename(f)): urllib.request.urlretrieve(URL+f,os.path.basename(f))
np.savez('voices.npz',**{n:np.fromfile(n+'.bin',dtype=np.float32).reshape(-1,1,256) for n in names})
k=Kokoro('model.onnx','voices.npz'); V={n:k.get_voice_style(n) for n in names}; SR=24000; rng=np.random.default_rng(12)
deep=.6*V['bm_george']+.4*V['am_onyx']; jolly=.65*V['am_puck']+.35*V['am_fenrir']
L={'toll':{'summon1':"The hour has come.",'summon2':"I am the last bell.",'rush1':"Tick! Tock! Tick! Tock!",'rush2':"Your seconds are numbered!",'wind':"The clock strikes twelve!",'stop':"Midnight!",'go':"Let the hours run.",'kill1':"Your time is up.",'kill2':"Rest, until morning.",'broken':"No! Not yet!"},
'jest':{'summon1':"Shall we play?",'summon2':"Step right up!",'rush1':"Hit me! Hit me! Hit me again!",'rush2':"I am all in!",'heart':"Thank you, sweetheart!",'pickup':"Fifty-two pickup!",'four':"Four of a kind! You lose!",'kill1':"The house always wins!",'kill2':"Better luck next time!"}}
def trim(x):
    e=np.flatnonzero(np.abs(x)>.02*np.abs(x).max()); return x[max(0,e[0]-480):e[-1]+1500]
def pitch(x,semi): # like a tape: deeper is also bigger
    r=2**(semi/12); return resample_poly(x,1000,int(round(1000*r)))
def lay(*xs):
    n=max(map(len,xs)); return sum(np.pad(x,(0,n-len(x))) for x in xs)
def room(x,sec,wet,lo):
    n=int(sec*SR); h=rng.standard_normal(n)*np.exp(-6.9*np.arange(n)/n); h=sosfilt(butter(2,lo,fs=SR,output='sos'),h); h/=np.sqrt((h**2).sum()); return lay(x,wet*fftconvolve(x,h))
def band(x,f,t): return sosfilt(butter(2,f,t,fs=SR,output='sos'),x)
def at(x,s): return np.concatenate([np.zeros(int(s*SR)),x])
def bell(f,sec):
    t=np.arange(int(sec*SR))/SR; return sum(a*np.sin(2*np.pi*f*m*t)*np.exp(-t*(2+m)) for m,a in ((1,1),(2,.6),(2.76,.45),(5.4,.2)))
out.mkdir(exist_ok=True)
for who,lines in L.items():
    for n,text in lines.items():
        slow={'wind':1.0,'rush1':1.2,'rush2':1.15,'broken':1.1}.get(n,.95) if who=='toll' else {'rush1':1.12}.get(n,1.05)
        x,_=k.create(text,voice=deep if who=='toll' else jolly,speed=slow*(1.1 if who=='toll' else .76),lang='en-gb' if who=='toll' else 'en-us')
        x=trim(np.asarray(x,dtype=float)); x/=np.abs(x).max()
        if who=='toll':
            y=pitch(x,-3.2); low=band(pitch(x,-3.35),500,'low'); y=lay(np.tanh(1.8*y)/1.0,.45*at(low,.018),.22*at(y,.045)); y=lay(room(y,.9,.3,3500),.09*bell(98,1.0)[:len(y)])
        else:
            y=pitch(x,2.2); y=lay(np.tanh(1.5*y),.3*at(pitch(x,2.55),.014)); y=room(y,.35,.18,5500)
        y=band(y,85 if who=='toll' else 140,'high'); y=trim(y); f=int(.12*SR); y[-f:]*=np.linspace(1,0,f); rms=np.sqrt(np.mean(y**2)); y=np.tanh(y*.2/rms*1.0); y*=.92/np.abs(y).max()
        sf.write('t.wav',y,SR); subprocess.run(['ffmpeg','-y','-loglevel','error','-i','t.wav','-ac','1','-b:a','56k','-map_metadata','-1',str(out/f'{who}_{n}.mp3')],check=True)
        print(who,n,round(len(y)/SR,2))
