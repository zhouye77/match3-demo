"""Record actual touchscreen WebKit frames and sample on-screen effect geometry."""
import argparse
import base64
import io
import json

import numpy as np
import subprocess
from pathlib import Path
import os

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
            before=p.screenshot(path=str(args.output/(tag+'-before.png')))
            board_bottom=p.locator('.tile').evaluate_all('(els)=>Math.max(...els.map(e=>e.getBoundingClientRect().bottom))')
            p.evaluate(probe)
            # Choose three initially exposed specimens of a single kind by real touch.
            ids=p.locator('.tile:enabled').evaluate_all("""els=>{
              const kinds={};for(const e of els)(kinds[e.dataset.kind]??=[]).push(e.dataset.id);
              return Object.values(kinds).find(ids=>ids.length>=3).slice(0,3);
            }""")
            video=p.video
            # Calibrate the video clock from the first observable game click later
            # using the recorded board-to-tray pixel transition, independent of wall clocks.
            static_marks=[]
            for i,card in enumerate(ids):
                p.locator('.tile[data-id="'+card+'"]').tap()
                p.locator('.play[aria-busy=false]').wait_for(state='attached')
                if mode=='reduce' and not args.baseline:
                    mark=p.locator('.dock-mark').last.bounding_box()
                    static_marks.append((p.screenshot(),[mark[k] for k in ('x','y','width','height')]))
                if i==2 and not args.baseline:
                    impression=p.screenshot(path=str(args.output/(tag+'-seal.png')))
                p.wait_for_timeout(350 if i<2 else 1680)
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
            raw=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(out),'-vf','fps=20,scale=160:-2','-f','rawvideo','-pix_fmt','rgb24','-'])
            sh=2*round(h*160/w/2)
            arr=np.frombuffer(raw,dtype=np.uint8).reshape((-1,sh,160,3))
            def reference(data):
                return np.asarray(Image.open(io.BytesIO(data)).convert('RGB').resize((160,sh),Image.Resampling.BILINEAR)).astype('int16')
            original=reference(before)
            pixels=arr.astype('int16')
            error=np.abs(pixels-original).mean(axis=(1,2,3))
            close=np.flatnonzero(error < min(23, error.min()+2.2))
            assert len(close), (tag,'missing original board video frame',float(error.min()))
            ready_frame=int(close[0])
            if args.baseline:
                times=[(ready_frame+int((len(arr)-ready_frame-2)*f))/20 for f in (.18,.33,.57,.72,.87)]
            else:
                # Find the actual seal pixels in the encoded video. Geometry alone
                # would also pass for a correctly positioned but occluded overlay.
                x,y,sw,hh=stamps[len(stamps)//2]
                def seal_crop(frame):
                    return frame[...,round((y+9)*sh/h):round((y+hh-9)*sh/h),
                                 round((x+7)*160/w):round((x+sw-7)*160/w),:]
                target=seal_crop(reference(impression))
                diff=np.abs(seal_crop(pixels)-target).mean(axis=(1,2,3))
                contrast=np.abs(seal_crop(original)-target).mean()
                stamp_frames=np.flatnonzero((diff<max(8,contrast*.45)) & (np.arange(len(arr))>ready_frame))
                assert contrast>14 and len(stamp_frames)>=12,(tag,'visible seal frames',contrast,len(stamp_frames))
                # Between the board and tray the page is stationary. The pale
                # moving card occupies many changed pixels here, while the thin
                # printed route on its own cannot fill a card-sized patch.
                lo=round((board_bottom+1)*sh/h);hi=round((tray['y']-5)*sh/h)
                band=pixels[:,lo:hi,:,:]
                mask=(np.abs(band-original[lo:hi,:,:]).mean(axis=3)>38) & (band[:,:,:,0]>150) & (band[:,:,:,1]>137)
                scores=mask.sum(axis=(1,2))
                candidates=np.flatnonzero((scores>70) & (np.arange(len(arr))>=ready_frame) & (np.arange(len(arr))<stamp_frames[0]))
                groups=[g for g in np.split(candidates,np.flatnonzero(np.diff(candidates)>3)+1) if len(g)>0]
                if mode=='no-preference':
                    assert len(groups)>=3,(tag,'separate filmed flights',[(int(g[0]),len(g)) for g in groups])
                    first,second,third=groups[:3]
                    selected=[first[0],second[np.argmax(scores[second])],third[np.argmax(scores[third])],stamp_frames[1],stamp_frames[len(stamp_frames)//2]]
                else:
                    # For reduced motion use the visible static tray marks. Select
                    # from the actual video by matching each independently captured
                    # destination label, so mouth-of-tray highlights are included.
                    selected=[]
                    for n,(pic,bounds) in enumerate(static_marks):
                        x,y,sw,hh=bounds
                        x0=max(0,round(x*160/w));x1=min(160,round((x+sw)*160/w))
                        y0=max(0,round((y-19)*sh/h));y1=max(1,round((y+2)*sh/h))
                        ref=reference(pic)[y0:y1,x0:x1]
                        dif=np.abs(pixels[:,y0:y1,x0:x1]-ref).mean(axis=(1,2,3))
                        strength=np.abs(original[y0:y1,x0:x1]-ref).mean()
                        matches=np.flatnonzero((dif<max(8,strength*.5)) & (np.arange(len(arr))>=ready_frame))
                        assert strength>12 and len(matches)>=4,(tag,'destination print',n,strength,len(matches))
                        selected.append(matches[len(matches)//2])
                    selected += [stamp_frames[1],stamp_frames[len(stamp_frames)//2]]
                print('PAINTED',tag,'seal_frames_at_20fps',len(stamp_frames),'flight_groups',[(int(g[0]),len(g)) for g in groups],flush=True)
                times=sorted(i/20 for i in selected)
            strip(out,tag,times,195)
            if tag=='390-normal' and not args.baseline and os.getenv('TIDE_EXPORT_LIVE_CLIP')=='1':
                # Trim only the pre-game load and idle tail. Frame timing and all
                # three real touch interactions are preserved in the H.264 clip.
                start=max(0,times[0]-.72)
                clip=args.output/'live-touch.mp4'
                subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-ss',str(start),
                    '-i',str(out),'-t',str(times[-1]-start+.78),'-an','-c:v','libx264',
                    '-pix_fmt','yuv420p','-preset','slow','-crf','25','-movflags','+faststart',str(clip)],check=True)
                data=base64.b64encode(clip.read_bytes()).decode()
                for i in range(0,len(data),6000):print('TIDE_CLIP '+data[i:i+6000],flush=True)

            print('FILM',tag,'seconds',len(arr)/20,flush=True)
    browser.close()

