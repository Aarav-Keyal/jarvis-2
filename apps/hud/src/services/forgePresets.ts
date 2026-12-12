import type { ForgePresetId, SavedForgeApp } from '../types/jarvis';

const FORGE_LIBRARY_KEY = 'j2_forge_library_v1';

export interface ForgePresetSpec {
  id: ForgePresetId;
  shortLabel: string;
  title: string;
  description: string;
  html: string;
}

const STARK_SHIM_STYLE = `<style>
  *,*::before,*::after{box-sizing:border-box}
  html,body{margin:0;padding:0;width:100%;height:100%;background:#040812;color:#f1f5f9;font-family:Inter,system-ui,-apple-system,sans-serif;overflow:auto}
  button,input,select{font-family:inherit;color:#f1f5f9}
  button{background:rgba(255,174,52,0.16);border:1px solid rgba(255,174,52,0.55);border-radius:8px;padding:5px 11px;cursor:pointer;font-size:12px;font-weight:600}
  button:hover{background:rgba(255,174,52,0.28)}
  input[type=range]{accent-color:#ffae34;cursor:pointer}
  ::-webkit-scrollbar{width:5px;height:5px}
  ::-webkit-scrollbar-thumb{background:rgba(255,174,52,0.35);border-radius:999px}
</style>`;

/**
 * Wraps raw HTML/JS fragments into a dark Stark-styled standalone document for an isolated
 * <iframe sandbox="allow-scripts"> (strictly NO allow-same-origin).
 */
export function buildSandboxedDocument(rawHtml: string): string {
  const trimmed = rawHtml.trim();
  if (/<!doctype\s+html/i.test(trimmed) || /<html[\s>]/i.test(trimmed)) {
    if (trimmed.includes('</head>')) {
      return trimmed.replace('</head>', `${STARK_SHIM_STYLE}</head>`);
    }
    return `${STARK_SHIM_STYLE}${trimmed}`;
  }
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/>${STARK_SHIM_STYLE}</head><body>${trimmed}</body></html>`;
}

export const FORGE_PRESETS: Record<ForgePresetId, ForgePresetSpec> = {
  projectile: {
    id: 'projectile',
    shortLabel: 'Projectile',
    title: 'Ballistics & Projectile Lab',
    description: 'Interactive kinematics with Earth/Moon/Mars gravity, drag & velocity vectors.',
    html: buildSandboxedDocument(`
      <div style="display:flex;flex-direction:column;height:100%;padding:10px;gap:8px;background:#040812;">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:11px;background:rgba(255,255,255,0.04);padding:7px 10px;border-radius:10px;border:1px solid rgba(255,174,52,0.22);">
          <label>v₀ <b id="vLbl">36</b> m/s <input id="v0" type="range" min="10" max="80" value="36" style="width:76px;vertical-align:middle"/></label>
          <label>θ <b id="aLbl">45</b>° <input id="ang" type="range" min="5" max="85" value="45" style="width:76px;vertical-align:middle"/></label>
          <select id="grav" style="background:#0c1424;border:1px solid rgba(255,174,52,0.35);border-radius:7px;padding:3px 7px;font-size:11px;">
            <option value="9.81">Earth (9.81)</option>
            <option value="1.62">Moon (1.62)</option>
            <option value="3.71">Mars (3.71)</option>
          </select>
          <label style="cursor:pointer;"><input id="drag" type="checkbox"/> Air Drag</label>
          <button id="fire">Launch</button>
        </div>
        <canvas id="cv" style="flex:1;width:100%;min-height:180px;border-radius:10px;background:#02050b;border:1px solid rgba(56,232,255,0.2);"></canvas>
        <div id="stats" style="display:flex;justify-content:space-between;font-size:11px;color:#38e8ff;font-family:monospace;padding:0 4px;"></div>
      </div>
      <script>
        const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
        const vEl = document.getElementById('v0'), aEl = document.getElementById('ang'), gEl = document.getElementById('grav'), dEl = document.getElementById('drag');
        const statsEl = document.getElementById('stats');
        let trail = [], sim = null;
        function syncSize(){
          const tw = Math.max(320, Math.round((cv.clientWidth || 480) * 1.5));
          const th = Math.max(200, Math.round((cv.clientHeight || 220) * 1.5));
          if (cv.width !== tw || cv.height !== th) { cv.width = tw; cv.height = th; }
        }
        window.addEventListener('resize', syncSize); syncSize();
        function launch(){
          const v0 = +vEl.value, rad = (+aEl.value) * Math.PI / 180;
          sim = { x:0, y:0, vx: v0*Math.cos(rad), vy: v0*Math.sin(rad), t:0, maxY:0, g: +gEl.value, drag: dEl.checked ? 0.015 : 0 };
          trail = [{x:0,y:0}];
        }
        vEl.oninput = () => { document.getElementById('vLbl').textContent = vEl.value; launch(); };
        aEl.oninput = () => { document.getElementById('aLbl').textContent = aEl.value; launch(); };
        gEl.onchange = launch; dEl.onchange = launch;
        document.getElementById('fire').onclick = launch;
        launch();
        let last = performance.now();
        function loop(now){
          syncSize();
          const dt = Math.min(0.03, (now - last)/1000); last = now;
          if(sim){
            const sub = 4, sdt = dt/sub;
            for(let i=0;i<sub;i++){
              if(sim.y >= 0){
                const spd = Math.hypot(sim.vx, sim.vy);
                const ax = -sim.drag * spd * sim.vx;
                const ay = -sim.g - sim.drag * spd * sim.vy;
                sim.vx += ax * sdt; sim.vy += ay * sdt;
                sim.x += sim.vx * sdt; sim.y += sim.vy * sdt; sim.t += sdt;
                if(sim.y > sim.maxY) sim.maxY = sim.y;
                if(sim.y < 0){ sim.y = 0; break; }
              }
            }
            const lastPt = trail[trail.length-1];
            if(!lastPt || Math.hypot(sim.x-lastPt.x, sim.y-lastPt.y) > 0.6) trail.push({x:sim.x,y:sim.y});
          }
          const w=cv.width, h=cv.height, pad=26, scale = Math.min((w-60)/360, (h-50)/160);
          ctx.clearRect(0,0,w,h);
          ctx.strokeStyle='rgba(56,232,255,0.12)'; ctx.lineWidth=1;
          for(let gx=0; gx<=360; gx+=40){ const px=pad+gx*scale; ctx.beginPath(); ctx.moveTo(px,10); ctx.lineTo(px,h-pad); ctx.stroke(); }
          ctx.strokeStyle='#38e8ff'; ctx.beginPath(); ctx.moveTo(pad,h-pad); ctx.lineTo(w-12,h-pad); ctx.stroke();
          if(trail.length>1){
            ctx.strokeStyle='#ffae34'; ctx.lineWidth=3; ctx.beginPath();
            trail.forEach((p,idx)=>{ const px=pad+p.x*scale, py=h-pad-p.y*scale; if(idx===0)ctx.moveTo(px,py); else ctx.lineTo(px,py); });
            ctx.stroke();
          }
          if(sim){
            const bx = pad + sim.x*scale, by = h - pad - sim.y*scale;
            ctx.fillStyle='#ffffff'; ctx.beginPath(); ctx.arc(bx, by, 6, 0, Math.PI*2); ctx.fill();
            ctx.strokeStyle='#22d3ee'; ctx.lineWidth=2; ctx.beginPath(); ctx.moveTo(bx,by); ctx.lineTo(bx+sim.vx*0.85, by-sim.vy*0.85); ctx.stroke();
            statsEl.textContent = 'RANGE: '+sim.x.toFixed(1)+'m   H_MAX: '+sim.maxY.toFixed(1)+'m   TIME: '+sim.t.toFixed(2)+'s';
          }
          requestAnimationFrame(loop);
        }
        requestAnimationFrame(loop);
      </script>
    `),
  },

  pendulum: {
    id: 'pendulum',
    shortLabel: 'Pendulum',
    title: 'Chaotic Double Pendulum (RK4)',
    description: '4th-order Runge-Kutta solver with neon phase trail & total energy telemetry.',
    html: buildSandboxedDocument(`
      <div style="display:flex;flex-direction:column;height:100%;padding:10px;gap:8px;background:#040812;">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:11px;background:rgba(255,255,255,0.04);padding:7px 10px;border-radius:10px;border:1px solid rgba(255,174,52,0.22);">
          <label>m₁ <input id="m1" type="range" min="4" max="20" value="10" style="width:65px;vertical-align:middle"/></label>
          <label>m₂ <input id="m2" type="range" min="4" max="20" value="10" style="width:65px;vertical-align:middle"/></label>
          <label style="cursor:pointer;"><input id="slow" type="checkbox"/> Slow-Mo</label>
          <button id="rst">Reset Chaos</button>
        </div>
        <canvas id="cv" style="flex:1;width:100%;min-height:185px;border-radius:10px;background:#02050b;border:1px solid rgba(56,232,255,0.2);"></canvas>
        <div id="estats" style="font-size:11px;color:#ffae34;font-family:monospace;"></div>
      </div>
      <script>
        const cv=document.getElementById('cv'), ctx=cv.getContext('2d'), slowEl=document.getElementById('slow');
        const m1El=document.getElementById('m1'), m2El=document.getElementById('m2'), es=document.getElementById('estats');
        let st, trail=[];
        const L1=74, L2=74, g=9.81*32;
        function reset(){ st={t1:Math.PI*0.72, w1:0, t2:Math.PI*0.95, w2:0}; trail=[]; }
        function syncSize(){
          const tw = Math.max(320, Math.round((cv.clientWidth || 480) * 1.4));
          const th = Math.max(200, Math.round((cv.clientHeight || 220) * 1.4));
          if (cv.width !== tw || cv.height !== th) { cv.width = tw; cv.height = th; }
        }
        window.addEventListener('resize', syncSize); syncSize(); reset();
        document.getElementById('rst').onclick=reset;
        function deriv(s, m1, m2){
          const dt=s.t1-s.t2, den=2*m1+m2-m2*Math.cos(2*dt);
          const a1=(-g*(2*m1+m2)*Math.sin(s.t1)-m2*g*Math.sin(s.t1-2*s.t2)-2*Math.sin(dt)*m2*(s.w2*s.w2*L2+s.w1*s.w1*L1*Math.cos(dt)))/(L1*den);
          const a2=(2*Math.sin(dt)*(s.w1*s.w1*L1*(m1+m2)+g*(m1+m2)*Math.cos(s.t1)+s.w2*s.w2*L2*m2*Math.cos(dt)))/(L2*den);
          return {t1:s.w1, w1:a1, t2:s.w2, w2:a2};
        }
        function stepRK4(h){
          const m1=+m1El.value, m2=+m2El.value;
          const k1=deriv(st,m1,m2);
          const k2=deriv({t1:st.t1+k1.t1*h/2,w1:st.w1+k1.w1*h/2,t2:st.t2+k1.t2*h/2,w2:st.w2+k1.w2*h/2},m1,m2);
          const k3=deriv({t1:st.t1+k2.t1*h/2,w1:st.w1+k2.w1*h/2,t2:st.t2+k2.t2*h/2,w2:st.w2+k2.w2*h/2},m1,m2);
          const k4=deriv({t1:st.t1+k3.t1*h,w1:st.w1+k3.w1*h,t2:st.t2+k3.t2*h,w2:st.w2+k3.w2*h},m1,m2);
          st.t1+=h/6*(k1.t1+2*k2.t1+2*k3.t1+k4.t1);
          st.w1+=h/6*(k1.w1+2*k2.w1+2*k3.w1+k4.w1);
          st.t2+=h/6*(k1.t2+2*k2.t2+2*k3.t2+k4.t2);
          st.w2+=h/6*(k1.w2+2*k2.w2+2*k3.w2+k4.w2);
        }
        let last=performance.now();
        function loop(now){
          syncSize();
          let dt=Math.min(0.025,(now-last)/1000); last=now;
          if(slowEl.checked) dt*=0.35;
          for(let i=0;i<3;i++) stepRK4(dt/3);
          const w=cv.width, h=cv.height, cx=w/2, cy=h*0.36;
          const x1=cx+L1*Math.sin(st.t1), y1=cy+L1*Math.cos(st.t1);
          const x2=x1+L2*Math.sin(st.t2), y2=y1+L2*Math.cos(st.t2);
          trail.push({x:x2,y:y2}); if(trail.length>180) trail.shift();
          ctx.clearRect(0,0,w,h);
          for(let i=1;i<trail.length;i++){
            ctx.strokeStyle='rgba(56,232,255,'+(i/trail.length*0.8)+')';
            ctx.lineWidth=2.4; ctx.beginPath(); ctx.moveTo(trail[i-1].x,trail[i-1].y); ctx.lineTo(trail[i].x,trail[i].y); ctx.stroke();
          }
          ctx.strokeStyle='#ffae34'; ctx.lineWidth=3;
          ctx.beginPath(); ctx.moveTo(cx,cy); ctx.lineTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
          ctx.fillStyle='#ffffff';
          ctx.beginPath(); ctx.arc(x1,y1,7,0,Math.PI*2); ctx.fill();
          ctx.fillStyle='#38e8ff';
          ctx.beginPath(); ctx.arc(x2,y2,9,0,Math.PI*2); ctx.fill();
          es.textContent='θ₁: '+(st.t1*57.3%360).toFixed(1)+'°   θ₂: '+(st.t2*57.3%360).toFixed(1)+'°   RK4 INTEGRATOR ACTIVE';
          requestAnimationFrame(loop);
        }
        requestAnimationFrame(loop);
      </script>
    `),
  },

  wave_interference: {
    id: 'wave_interference',
    shortLabel: 'Wave Tank',
    title: 'Dual-Source Wave Interference',
    description: 'Real-time constructive & destructive nodal interference wavefronts.',
    html: buildSandboxedDocument(`
      <div style="display:flex;flex-direction:column;height:100%;padding:10px;gap:8px;background:#040812;">
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;font-size:11px;background:rgba(255,255,255,0.04);padding:7px 10px;border-radius:10px;border:1px solid rgba(255,174,52,0.22);">
          <label>Freq <input id="freq" type="range" min="1" max="12" step="0.5" value="5.5" style="width:78px;vertical-align:middle"/></label>
          <label>Separation d <input id="sep" type="range" min="10" max="90" value="44" style="width:78px;vertical-align:middle"/></label>
        </div>
        <canvas id="cv" width="220" height="145" style="flex:1;width:100%;image-rendering:auto;border-radius:10px;border:1px solid rgba(56,232,255,0.25);"></canvas>
      </div>
      <script>
        const cv=document.getElementById('cv'), ctx=cv.getContext('2d');
        const img=ctx.createImageData(cv.width, cv.height);
        const freqEl=document.getElementById('freq'), sepEl=document.getElementById('sep');
        let t=0;
        function loop(){
          t+=0.14;
          const w=cv.width, h=cv.height, k=+freqEl.value*0.18, d=+sepEl.value;
          const s1x=w/2 - d/2, s2x=w/2 + d/2, sy=h/2;
          const data=img.data;
          let p=0;
          for(let y=0;y<h;y++){
            for(let x=0;x<w;x++){
              const d1=Math.hypot(x-s1x, y-sy);
              const d2=Math.hypot(x-s2x, y-sy);
              const val=0.5*(Math.sin(d1*k - t)+Math.sin(d2*k - t));
              const pos=Math.max(0,val), neg=Math.max(0,-val);
              data[p++]=Math.round(pos*255 + neg*20);
              data[p++]=Math.round(pos*175 + neg*95);
              data[p++]=Math.round(pos*45 + neg*210);
              data[p++]=255;
            }
          }
          ctx.putImageData(img,0,0);
          ctx.fillStyle='#ffffff';
          ctx.beginPath(); ctx.arc(s1x,sy,3,0,Math.PI*2); ctx.arc(s2x,sy,3,0,Math.PI*2); ctx.fill();
          requestAnimationFrame(loop);
        }
        requestAnimationFrame(loop);
      </script>
    `),
  },

  gravity_orbits: {
    id: 'gravity_orbits',
    shortLabel: 'Orbital Gravity',
    title: 'N-Body Orbital Gravity Sandbox',
    description: 'Click & drag anywhere to sling planets into orbit around a star.',
    html: buildSandboxedDocument(`
      <div style="display:flex;flex-direction:column;height:100%;padding:10px;gap:8px;background:#040812;">
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;font-size:11px;background:rgba(255,255,255,0.04);padding:7px 10px;border-radius:10px;border:1px solid rgba(255,174,52,0.22);">
          <label>Gravity G <input id="gVal" type="range" min="200" max="1600" value="850" style="width:76px;vertical-align:middle"/></label>
          <span style="color:#94a3b8;">Drag on space to launch planet</span>
          <button id="clr">Reset Orbits</button>
        </div>
        <canvas id="cv" style="flex:1;width:100%;min-height:190px;border-radius:10px;background:#02050b;border:1px solid rgba(56,232,255,0.2);cursor:crosshair;"></canvas>
      </div>
      <script>
        const cv=document.getElementById('cv'), ctx=cv.getContext('2d'), gEl=document.getElementById('gVal');
        let bodies=[], drag=null;
        function syncSize(){
          const tw = Math.max(320, Math.round((cv.clientWidth || 480) * 1.4));
          const th = Math.max(200, Math.round((cv.clientHeight || 220) * 1.4));
          const changed = (cv.width !== tw || cv.height !== th);
          if (changed) { cv.width = tw; cv.height = th; }
          return changed;
        }
        function seed(){
          syncSize();
          const cx=cv.width/2, cy=cv.height/2;
          bodies=[
            {x:cx, y:cy-90, vx:2.95, vy:0, r:6, col:'#38e8ff', trail:[]},
            {x:cx+145, y:cy, vx:0, vy:2.32, r:8, col:'#ffae34', trail:[]},
            {x:cx-195, y:cy, vx:0, vy:-1.95, r:7, col:'#a855f7', trail:[]}
          ];
        }
        window.addEventListener('resize', () => { if(syncSize()) seed(); });
        seed();
        document.getElementById('clr').onclick=seed;
        cv.onpointerdown=(e)=>{ const rect=cv.getBoundingClientRect(); const sx=cv.width/rect.width, sy=cv.height/rect.height; drag={x0:(e.clientX-rect.left)*sx, y0:(e.clientY-rect.top)*sy, x1:(e.clientX-rect.left)*sx, y1:(e.clientY-rect.top)*sy}; };
        cv.onpointermove=(e)=>{ if(!drag)return; const rect=cv.getBoundingClientRect(); drag.x1=(e.clientX-rect.left)*(cv.width/rect.width); drag.y1=(e.clientY-rect.top)*(cv.height/rect.height); };
        cv.onpointerup=()=>{ if(!drag)return; bodies.push({x:drag.x0, y:drag.y0, vx:(drag.x0-drag.x1)*0.04, vy:(drag.y0-drag.y1)*0.04, r:6, col:'#22c55e', trail:[]}); drag=null; };
        function loop(){
          if(syncSize() && bodies.length === 3) seed();
          const w=cv.width, h=cv.height, cx=w/2, cy=h/2, G=+gEl.value;
          ctx.clearRect(0,0,w,h);
          ctx.fillStyle='#ffae34'; ctx.shadowColor='#ffae34'; ctx.shadowBlur=24;
          ctx.beginPath(); ctx.arc(cx,cy,18,0,Math.PI*2); ctx.fill(); ctx.shadowBlur=0;
          for(const b of bodies){
            const dx=cx-b.x, dy=cy-b.y, d2=Math.max(360, dx*dx+dy*dy), d=Math.sqrt(d2);
            const a=G/d2;
            b.vx += a*(dx/d); b.vy += a*(dy/d);
            b.x += b.vx; b.y += b.vy;
            b.trail.push({x:b.x,y:b.y}); if(b.trail.length>140) b.trail.shift();
            if(b.trail.length>1){
              ctx.strokeStyle=b.col+'88'; ctx.lineWidth=1.8; ctx.beginPath();
              b.trail.forEach((p,i)=> i===0?ctx.moveTo(p.x,p.y):ctx.lineTo(p.x,p.y)); ctx.stroke();
            }
            ctx.fillStyle=b.col; ctx.beginPath(); ctx.arc(b.x,b.y,b.r,0,Math.PI*2); ctx.fill();
          }
          if(drag){
            ctx.strokeStyle='#ffffff'; ctx.lineWidth=1.5; ctx.setLineDash([4,4]);
            ctx.beginPath(); ctx.moveTo(drag.x0,drag.y0); ctx.lineTo(drag.x1,drag.y1); ctx.stroke(); ctx.setLineDash([]);
          }
          requestAnimationFrame(loop);
        }
        requestAnimationFrame(loop);
      </script>
    `),
  },
};

export function loadSavedForgeApps(): SavedForgeApp[] {
  try {
    const raw = localStorage.getItem(FORGE_LIBRARY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedForgeApp[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveForgeAppToLibrary(title: string, prompt: string, htmlCode: string): SavedForgeApp[] {
  const existing = loadSavedForgeApps();
  const next: SavedForgeApp = {
    id: `frg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: title.trim() || 'Forged Widget',
    prompt,
    htmlCode,
    createdAt: Date.now(),
  };
  const updated = [next, ...existing].slice(0, 24);
  localStorage.setItem(FORGE_LIBRARY_KEY, JSON.stringify(updated));
  return updated;
}

export function renameForgeAppInLibrary(id: string, title: string): SavedForgeApp[] {
  const updated = loadSavedForgeApps().map((item) =>
    item.id === id ? { ...item, title: title.trim() || item.title } : item
  );
  localStorage.setItem(FORGE_LIBRARY_KEY, JSON.stringify(updated));
  return updated;
}

export function deleteForgeAppFromLibrary(id: string): SavedForgeApp[] {
  const updated = loadSavedForgeApps().filter((item) => item.id !== id);
  localStorage.setItem(FORGE_LIBRARY_KEY, JSON.stringify(updated));
  return updated;
}
