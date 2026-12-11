/* ดึงหน้าลงเพื่อรีเฟรช (ใช้ได้ทุกหน้า) — HD Expert
 * ใช้: initPullToRefresh(async () => { ...โหลดข้อมูลใหม่... }, { blocked: () => false })
 */
(function () {
  'use strict';
  const css = `
.ptr{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 10px);z-index:80;display:flex;align-items:center;gap:10px;
  padding:7px 16px 7px 7px;border-radius:999px;background:rgba(255,255,255,.96);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
  box-shadow:0 10px 30px rgba(17,17,17,.16),0 0 0 1px rgba(17,17,17,.04);transform:translate(-50%,-80px);opacity:0;pointer-events:none;
  font:600 13.5px/1 inherit;color:#111;white-space:nowrap;will-change:transform,opacity}
.ptr.back{transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .25s}
.ptr-c{position:relative;width:34px;height:34px;border-radius:50%;background:#111;display:grid;place-items:center;flex:none;transition:transform .2s}
.ptr-c svg.ring{position:absolute;inset:3px;width:28px;height:28px;transform:rotate(-90deg)}
.ptr-c circle{fill:none;stroke-width:3.2;stroke-linecap:round}
.ptr-t{stroke:rgba(255,196,0,.22)}
.ptr-a{stroke:#FFC400;transition:stroke-dashoffset .05s linear}
.ptr-i{width:14px;height:14px;fill:none;stroke:#FFC400;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;transition:transform .2s}
.ptr.ready .ptr-c{transform:scale(1.08)}
.ptr.spin svg.ring{animation:ptrspin .8s linear infinite}
.ptr.spin .ptr-a{stroke-dashoffset:18!important;transition:none}
.ptr.spin .ptr-i{opacity:0}
.ptr.done .ptr-c{background:#FFC400}
.ptr.done svg.ring{opacity:0}
.ptr.done .ptr-i{opacity:1;stroke:#111;transform:none!important}
.ptr.fail .ptr-c{background:#e11d48}
@keyframes ptrspin{to{transform:rotate(270deg)}}
html,body{overscroll-behavior-y:contain}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  window.initPullToRefresh = function (onRefresh, opts) {
    opts = opts || {};
    const TH = 70, MAX = 110, R = 11, C = 2 * Math.PI * R;
    const el = document.createElement('div');
    el.className = 'ptr back';
    el.innerHTML =
      '<div class="ptr-c"><svg class="ring" viewBox="0 0 28 28"><circle class="ptr-t" cx="14" cy="14" r="' + R + '"/><circle class="ptr-a" cx="14" cy="14" r="' + R + '"/></svg>' +
      '<svg class="ptr-i" viewBox="0 0 24 24"><path d="M12 5v14M6 13l6 6 6-6"/></svg></div><span class="ptr-l">ดึงลงเพื่อรีเฟรช</span>';
    document.body.appendChild(el);
    const arc = el.querySelector('.ptr-a'), icon = el.querySelector('.ptr-i'), lab = el.querySelector('.ptr-l');
    const ARROW = '<path d="M12 5v14M6 13l6 6 6-6"/>', CHECK = '<path d="M5 12.5l4.5 4.5L19 7.5"/>';
    arc.style.strokeDasharray = C; arc.style.strokeDashoffset = C;

    let y0 = null, x0 = 0, pull = 0, busy = false, active = false;
    const blocked = t => (opts.blocked && opts.blocked()) ||
      (t && t.closest && t.closest('.modal:not(.hide), .cal:not(.hide), .sugg:not(.hide), textarea, select, [data-noptr]'));
    const atTop = () => (window.scrollY || document.documentElement.scrollTop || 0) <= 0;

    function show(d) {
      pull = d;
      const p = Math.min(1, d / TH);
      el.style.transform = 'translate(-50%,' + (Math.min(d, MAX) - 64) + 'px)';
      el.style.opacity = Math.min(1, d / 28);
      arc.style.strokeDashoffset = C * (1 - p);
      icon.style.transform = 'rotate(' + (d >= TH ? 180 : 0) + 'deg)';
      el.classList.toggle('ready', d >= TH);
      lab.textContent = d >= TH ? 'ปล่อยเพื่อรีเฟรช' : 'ดึงลงเพื่อรีเฟรช';
    }
    function hide() {
      el.classList.add('back');
      el.style.transform = 'translate(-50%,-80px)'; el.style.opacity = 0;
      setTimeout(() => { el.classList.remove('spin', 'done', 'fail', 'ready'); icon.innerHTML = ARROW; }, 350);
    }

    async function run() {
      if (busy) return; busy = true;
      el.classList.add('back', 'spin'); el.classList.remove('ready');
      el.style.transform = 'translate(-50%,0)'; el.style.opacity = 1;
      lab.textContent = 'กำลังอัปเดตข้อมูล...';
      if (navigator.vibrate) try { navigator.vibrate(8); } catch (e) {}
      try {
        await onRefresh();
        el.classList.remove('spin'); el.classList.add('done'); icon.innerHTML = CHECK; lab.textContent = 'อัปเดตล่าสุดแล้ว';
        await new Promise(r => setTimeout(r, 700));
      } catch (e) {
        el.classList.remove('spin'); el.classList.add('fail'); lab.textContent = 'อัปเดตไม่สำเร็จ ลองใหม่';
        await new Promise(r => setTimeout(r, 1200));
      }
      busy = false; hide();
    }

    addEventListener('touchstart', e => {
      if (busy || e.touches.length !== 1 || !atTop() || blocked(e.target)) { y0 = null; return; }
      y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; active = false;
    }, { passive: true });

    addEventListener('touchmove', e => {
      if (y0 == null) return;
      const dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
      if (!active) {
        if (dy > 6 && dy > dx * 1.2 && atTop()) { active = true; el.classList.remove('back'); }
        else if (dy < 0 || dx > 12) { y0 = null; return; }
        else return;
      }
      if (e.cancelable) e.preventDefault();
      // แรงต้านแบบยางยืด
      const d = MAX * (1 - Math.exp(-dy / (MAX * 1.5)));
      show(d);
    }, { passive: false });

    function end() {
      if (!active) { y0 = null; return; }
      active = false; y0 = null;
      if (pull >= TH) run(); else hide();
      pull = 0;
    }
    addEventListener('touchend', end, { passive: true });
    addEventListener('touchcancel', end, { passive: true });

    return { refresh: run };
  };
})();
