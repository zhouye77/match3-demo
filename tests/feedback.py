"""Record actual touchscreen WebKit frames and sample on-screen effect geometry."""
import argparse
import base64
import json
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--url', required=True)
parser.add_argument('--baseline', action='store_true')
parser.add_argument('--chromium-path')
parser.add_argument('--output', type=Path, default=Path('captures/feedback'))
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)

probe = """
window.look = { samples: [], events: [] };
let action = 0;
document.addEventListener('click', e => {
 if(e.target.closest('.tile')){action++;look.events.push(performance.now());}
},true);
function sample(t) {
 const boxes = {};
 for(const [name,selector] of Object.entries({flight:'.flying',trail:'.survey-route',stamp:'.archive-stamp',ink:'.dock-mark',spark:'.spark',callout:'#callout:not(:empty)'})){
  const e=document.querySelector(selector);
  if(!e)continue;
  const r=e.getBoundingClientRect(),s=getComputedStyle(e);
  if(r.width>1&&r.height>1&&r.right>0&&r.bottom>0&&r.x<innerWidth&&r.y<innerHeight&&s.visibility!=='hidden'&&+s.opacity>.14)
   boxes[name]=[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)];
 }
 if(action)look.samples.push({t,action,boxes});
 requestAnimationFrame(sample);
}
requestAnimationFrame(sample);
"""

def strip(video, tag, times, width):
    frames=[]
    for n,secs in enumerate(times):
        dest=args.output/(tag+'-'+str(n)+'.jpg')
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-ss',str(max(0,secs)),
                        '-i',str(video),'-frames:v','1','-vf','scale='+str(width)+':-1',str(dest)],check=True)
        frames.append(Image.open(dest).convert('RGB'))
    canvas=Image.new('RGB',(width*len(frames),frames[0].height+25),'#10292c')
    draw=ImageDraw.Draw(canvas)
    for i,img in enumerate(frames):
        canvas.paste(img,(i*width,0))
        draw.text((i*width+8,img.height+5),f'{times[i]:.2f} s',fill='#f4ddb7')
    out=args.output/(tag+'.jpg');canvas.save(out,quality=78,optimize=True)
    encoded=base64.b64encode(out.read_bytes()).decode()
    for i in range(0,len(encoded),6000):
        print('TIDE_CAPTURE '+tag+' '+encoded[i:i+6000],flush=True)

def longest(samples,name,action):
    values=[s for s in samples if s['action']==action and name in s['boxes']]
    return round(values[-1]['t']-values[0]['t']) if len(values)>1 else 0

with sync_playwright() as pw:
    browser=(pw.chromium.launch(executable_path=args.chromium_path) if args.chromium_path else pw.webkit.launch())
    dims=[(390,844),(320,568)] if not args.baseline else [(390,844)]
    for w,h in dims:
        for mode in ['no-preference','reduce']:
            tag=f'{w}-'+('normal' if mode=='no-preference' else 'reduced')
            ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=True,is_mobile=True,
                reduced_motion=mode,record_video_dir=str(args.output),record_video_size={'width':w,'height':h})
            p=ctx.new_page()
            response=p.goto(args.url,wait_until='networkidle')
            print('ENTRY',args.url,response.status,response.headers.get('cache-control'),flush=True)
            p.locator('#launch').tap()
            p.locator('#callout:empty').wait_for(state='attached')
            p.evaluate(probe)
            # Choose three initially exposed specimens of a single kind by real touch.
            ids=p.locator('.tile:enabled').evaluate_all("""els=>{
              const kinds={};for(const e of els)(kinds[e.dataset.kind]??=[]).push(e.dataset.id);
              return Object.values(kinds).find(ids=>ids.length>=3).slice(0,3);
            }""")
            video=p.video
            # Calibrate the video clock from the first observable game click later
            # using the recorded board-to-tray pixel transition, independent of wall clocks.
            for i,card in enumerate(ids):
                p.locator('.tile[data-id="'+card+'"]').tap()
                p.locator('.play[aria-busy=false]').wait_for(state='attached')
                p.wait_for_timeout(350 if i<2 else 1350)
            assert p.locator('#count').inner_text()=='3 / 30'
            result=p.evaluate('look')
            print('GEOMETRY',tag,json.dumps({name:[longest(result['samples'],name,i) for i in (1,2,3)] for name in ['flight','trail','stamp','ink','spark','callout']}),flush=True)
            tray=p.locator('#tray').bounding_box()
            if not args.baseline:
                for i in (1,2,3):
                    if mode=='no-preference':
                        assert longest(result['samples'],'flight',i)>=290, (tag,'flight',i)
                        samples=[s['boxes']['flight'] for s in result['samples'] if s['action']==i and 'flight' in s['boxes']]
                        assert max(v[1] for v in samples)-min(v[1] for v in samples)>65
                    else:
                        assert longest(result['samples'],'ink',i)>=230, (tag,'ink',i)
                assert longest(result['samples'],'stamp',3)>=850, (tag,'stamp')
                stamps=[s['boxes']['stamp'] for s in result['samples'] if 'stamp' in s['boxes']]
                assert all(-1<=x and -1<=y and x+ww<=w+1 and y+hh<=h+1 and ww>125 and hh>40 for x,y,ww,hh in stamps)
            ctx.close()
            out=args.output/(tag+'.webm')
            video.save_as(str(out))
            orig=Path(video.path())
            if orig!=out:orig.unlink(missing_ok=True)
            # Locate actual motion onset from the decoded video: the first illuminated
            # tray tile provides a visual anchor in both the original and new build.
            import numpy as np
            raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(out),'-vf','fps=20,scale=160:-2','-f','rawvideo','-pix_fmt','rgb24','-'])
            sh=2*round(h*160/w/2)
            arr=np.frombuffer(raw,dtype=np.uint8).reshape((-1,sh,160,3))
            x=round((tray['x']+tray['width']/14)*160/w);y=round((tray['y']+tray['height']/2)*sh/h)
            marks=arr[:,y-3:y+4,x-3:x+4,:].mean(axis=(1,2,3))>115
            start=len(marks)-1
            while start>0 and not marks[start]:start-=1
            while start>0 and marks[start-1]:start-=1
            # Use the first sustained slot occupancy after loading the game.
            for j in range(4,len(marks)-10):
                if not any(marks[j-4:j]) and all(marks[j:j+9]):
                    start=j;break
            landing=start/20
            delta=(result['events'][2]-result['events'][0])/1000
            first=landing-(.44 if not args.baseline and mode=='no-preference' else .12 if mode=='no-preference' else 0)
            third=first+delta
            last=len(arr)/20-.12
            times=[first+.14,first+.30,third+.22,third+(.74 if not args.baseline else .35),third+1.03]
            times=[max(0,min(last,t)) for t in times]
            strip(out,tag,times,195)
            print('FILM',tag,round(landing,2),len(arr)/20,flush=True)
    browser.close()

