"""Touch-driven regression and live Pages smoke checks for Tide Archive."""
import argparse
import json
import statistics
from pathlib import Path
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--url", default="http://127.0.0.1:3177/")
parser.add_argument("--browser", choices=["chromium", "webkit"], default="chromium")
parser.add_argument("--chromium-path")
parser.add_argument("--smoke", action="store_true")
parser.add_argument("--artifacts", type=Path)
args = parser.parse_args()
if args.artifacts:
    args.artifacts.mkdir(exist_ok=True, parents=True)
errors = []
audio_probe = """
window.probe = { notes:0, loops:0, stops:0 };
for (const [C, name, key] of [[OscillatorNode,'start','notes'],[AudioBufferSourceNode,'start','loops'],[AudioBufferSourceNode,'stop','stops']]) {
  const orig=C.prototype[name]; C.prototype[name]=function(...params){window.probe[key]++;return orig.apply(this,params);};
}
"""

def capture(p, name):
    if args.artifacts:
        p.screenshot(path=str(args.artifacts / (name + ".png")))

def saved(p):
    return p.evaluate("JSON.parse(localStorage.getItem('tide-archive-v1'))")

def ready(p):
    p.locator('.play[aria-busy="false"]').wait_for(state="attached")

def tap_id(p, card):
    p.locator(f'button[data-id="{card}"]').tap()
    ready(p)

def outcome_path(p, index, win):
    return p.evaluate("""async ([level,win])=>{
      const eng=await import(new URL('engine.mjs',document.baseURI));const {tiles,solution}=eng.blueprint(level);
      if(win)return solution;
      let seed=369;
      for(let n=0;n<400;n++){
        const s=eng.newGame(level),path=[];
        while(s.status==='playing'){
          const open=tiles.filter(t=>eng.available(s,t));
          const prefer=open.filter(t=>s.tray.filter(id=>s.kinds[id]===s.kinds[t.id]).length<2);
          const pool=prefer.length?prefer:open;
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          const id=pool[Math.floor(seed/4294967296*pool.length)].id;
          path.push(id);eng.pick(s,tiles,id);
        }
        if(s.status==='lost')return path;
      }
      throw Error('missing loss fixture');
    }""", [index,win])

def viewport_check(p):
    assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    for name in ['.water','#tray','#tools']:
        r=p.locator(name).bounding_box()
        assert r and r['y']>=0 and r['y']+r['height']<=p.viewport_size['height']+1,(name,r)

with sync_playwright() as pw:
    options = {"executable_path":args.chromium_path} if args.chromium_path else {}
    browser=getattr(pw,args.browser).launch(**options)
    def page(width=390,height=844,reduce=False):
        p=browser.new_page(viewport={"width":width,"height":height},has_touch=True,
                           is_mobile=True,device_scale_factor=1,
                           reduced_motion='reduce' if reduce else 'no-preference')
        p.on("pageerror",lambda e:errors.append(str(e)))
        p.on("response",lambda r:errors.append(f"{r.status} {r.url}") if r.status>=400 else None)
        p.add_init_script(audio_probe)
        p.goto(args.url,wait_until="networkidle")
        assert p.title()=="潮汐标本局 · Tide Archive"
        return p

    p=page()
    capture(p,"cover")
    p.locator("#launch").tap()
    viewport_check(p)
    ids=outcome_path(p,0,True)
    p.locator("#callout:empty").wait_for(state="attached")
    capture(p,"shoal")
    p.evaluate("""window.intervals=[];let last;function tick(t){if(last)intervals.push(t-last);last=t;
      window.frameToken=requestAnimationFrame(tick);}window.frameToken=requestAnimationFrame(tick)""")
    for card in ids[:8]:
        tap_id(p,card)
    intervals=p.evaluate("cancelAnimationFrame(frameToken);intervals")
    print("Frame intervals (ms)",json.dumps({"samples":len(intervals),"median":round(statistics.median(intervals),2),
          "p95":round(sorted(intervals)[int(.95*(len(intervals)-1))],2)}),flush=True)
    mark=saved(p)["run"]
    assert mark["turn"]==8 and mark["matched"]>=3
    p.reload();p.locator("#launch").tap()
    assert saved(p)["run"]==mark
    p.locator("#pause").tap()
    p.get_by_role("button",name="声音与设置",exact=True).last.tap()
    music=p.get_by_role("switch",name="背景音乐");fx=p.get_by_role("switch",name="采集音效")
    p.wait_for_function("probe.loops>0")
    music.tap();assert saved(p)["music"] is False
    fx.tap();notes=p.evaluate("probe.notes")
    music.tap();p.wait_for_function("probe.loops>1 && probe.stops>0")
    assert p.evaluate("probe.notes")==notes
    fx.tap();assert p.evaluate("probe.notes")>notes
    p.get_by_role("button",name="完成",exact=True).tap()
    p.get_by_role("button",name="继续采集").tap()
    # Repeated pointer inputs during flight must not collect a second card.
    old=saved(p)["run"]["turn"]
    target=p.locator(".tile:enabled").first.bounding_box()
    for _ in range(3):p.touchscreen.tap(target['x']+target['width']/2,target['y']+target['height']/2)
    ready(p);assert saved(p)["run"]["turn"]==old+1
    p.locator('[data-tool="undo"]').tap();ready(p)
    assert saved(p)["run"]["zones"]==mark["zones"]
    if not saved(p)["run"]["tray"]:tap_id(p,p.locator(".tile:enabled").first.get_attribute("data-id"))
    p.locator('[data-tool="move"]').tap();ready(p)
    parked=saved(p)["run"]["reserve"];assert parked
    p.locator('[data-tool="shuffle"]').tap();ready(p)
    assert saved(p)["run"]["reserve"]==parked
    tap_id(p,parked[0]);assert parked[0] not in saved(p)["run"]["reserve"]
    p.close()

    # Two deliberate taps on different exposed specimens survive the first flight.
    p=page()
    p.locator('#launch').tap()
    # Simulate a Web Animations failure for the card. The frame-based fallback
    # still accepts a deliberate second tap while the first is travelling.
    p.evaluate("""() => {
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(...params) {
        if(this.classList.contains('flying'))throw Error('test interrupted animation setup');
        return animate.apply(this,params);
      };
    }""")
    exposed=p.locator('.tile:enabled').all()
    first=exposed[0].bounding_box()
    last=exposed[-1].bounding_box()
    for box in (first,last):
        p.touchscreen.tap(box['x']+box['width']/2,box['y']+box['height']/2)
    p.wait_for_function("JSON.parse(localStorage.getItem('tide-archive-v1')).run.turn===2")
    ready(p)
    assert len(saved(p)['run']['tray'])==2
    p.close()
    if args.smoke:
        p=page(reduce=True);p.locator("#launch").tap()
        for card in outcome_path(p,0,True):tap_id(p,card)
        assert p.locator("#dialog-title").inner_text()=="标本已归档"
        capture(p,"live-clear");p.close()
    else:
        for win in [True,False]:
            for index in range(3):
                p=page(reduce=True);p.locator(f'.chapter[data-level="{index}"]').tap()
                path=outcome_path(p,index,win)
                for card in path:tap_id(p,card)
                assert p.locator("#dialog-title").inner_text()==("标本已归档" if win else "收纳匣已满")
                assert (index in saved(p)["completed"])==win
                print("Browser route",index+1,"win" if win else "loss",len(path),flush=True)
                if index==2:capture(p,"won" if win else "lost")
                p.close()
        for width,height in [(320,568),(375,667),(430,932),(1280,840)]:
            p=page(width,height)
            if width==1280:capture(p,"desktop")
            p.locator('.chapter[data-level="2"]').tap()
            viewport_check(p)
            if width<500:
                p.set_viewport_size({"width":width,"height":height-65});viewport_check(p)
                # Emulate explicit nonzero CSS safe-area values in addition to viewport resizes.
                css=p.locator('link[rel=stylesheet][href^="style.css"]').evaluate("(el)=>fetch(el.href).then(r=>r.text())")
                for edge,inset in [("top",30),("bottom",22),("left",6),("right",6)]:
                    css=css.replace("env(safe-area-inset-"+edge+")",str(inset)+"px")
                p.add_style_tag(content=css);viewport_check(p)
            tap_id(p,p.locator(".tile:enabled").first.get_attribute("data-id"))
            capture(p,"deep-"+str(width))
            p.close()
    browser.close()
assert not errors,errors
print("PASSED",args.browser,args.url,flush=True)

