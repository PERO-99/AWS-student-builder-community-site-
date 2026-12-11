/* ===================== NETWORK PARTICLE AMBIENT BACKGROUND (every page) ===================== */
(function(){
  const canvas = document.getElementById('aurora');
  if(!canvas) return;
  const ctx = canvas.getContext('2d');
  const CYAN = '77,181,255';
  const COUNT = Math.min(55, Math.floor(window.innerWidth / 22));
  let W, H, pts;
  function resize(){ W = canvas.width = window.innerWidth; H = canvas.height = window.innerHeight; }
  function makePoint(){
    return { x: Math.random()*W, y: Math.random()*H, vx: (Math.random()-0.5)*0.45, vy: (Math.random()-0.5)*0.45, r: Math.random()*1.5+0.5 };
  }
  function init(){ resize(); pts = Array.from({length: COUNT}, makePoint); }
  function draw(){
    ctx.clearRect(0, 0, W, H);
    pts.forEach(p => {
      p.x += p.vx; p.y += p.vy;
      if(p.x < 0 || p.x > W) p.vx *= -1;
      if(p.y < 0 || p.y > H) p.vy *= -1;
    });
    for(let i = 0; i < pts.length; i++){
      for(let j = i+1; j < pts.length; j++){
        const dist = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        const MAX = 140;
        if(dist < MAX){
          ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y); ctx.lineTo(pts[j].x, pts[j].y);
          ctx.strokeStyle = `rgba(${CYAN},${(1 - dist/MAX) * 0.6})`; ctx.lineWidth = 1.2; ctx.stroke();
        }
      }
    }
    pts.forEach(p => {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI*2);
      ctx.fillStyle = `rgba(${CYAN},0.9)`; ctx.fill();
    });
    requestAnimationFrame(draw);
  }
  window.addEventListener('resize', () => { resize(); pts = Array.from({length: COUNT}, makePoint); });
  init(); draw();
})();

/* ===================== NAV SCROLL + MOBILE MENU ===================== */
(function () {
  const header = document.getElementById('siteHeader');
  if (header) {
    window.addEventListener('scroll', () => {
      header.classList.toggle('scrolled', window.scrollY > 24);
    });
  }
  window.toggleMobile = function () {
    const b = document.getElementById('burger');
    const m = document.getElementById('mobileMenu');
    if (b) b.classList.toggle('open');
    if (m) m.classList.toggle('open');
  };
})();

/* ===================== SHARE BUTTON ===================== */
document.querySelectorAll('[data-share]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const shareData = {
      title: 'Rungta University Event Hub',
      text: 'Campus events, hackathons, workshops, and quests at Rungta University, Bhilai.',
      url: window.location.href
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(shareData.url);
        const original = btn.innerHTML;
        btn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#38BDF8" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>';
        setTimeout(() => { btn.innerHTML = original; }, 1600);
      }
    } catch (err) { /* ignore cancelled share */ }
  });
});

/* ===================== ORG TEAM (about page) ===================== */
(function () {
  const grid = document.getElementById('teamGrid');
  if (!grid) return;
  const team = [
    { name: 'Student Convener', role: 'Campus Event Cell', org: 'Overall Coordination', i: 'SC' },
    { name: 'Technical Lead', role: 'Workshops & Hackathons', org: 'Curriculum & Judging', i: 'TL' },
    { name: 'Design & Media Lead', role: 'Communications', org: 'Editorial & Coverage', i: 'DM' },
    { name: 'Operations Lead', role: 'Venue & Check-In', org: 'Logistics & Support', i: 'OL' }
  ];
  team.forEach(s => {
    const card = document.createElement('div');
    card.className = 'team-card glass glass-tight';
    card.innerHTML = `
      <div class="avatar" style="background:#1e293b;color:#38bdf8;border:1px solid rgba(56,189,248,0.35);">${s.i}</div>
      <h4>${s.name}</h4>
      <div class="role">${s.role}</div>
      <div class="org">${s.org}</div>
    `;
    grid.appendChild(card);
  });
})();

/* ===================== FAQ ACCORDION (venue page) ===================== */
(function () {
  const faqList = document.getElementById('faqList');
  if (!faqList) return;
  const faqs = [
    { q: 'Who can participate in campus events?', a: 'Rungta University students across all departments are welcome. Inter-college events such as CodeSprint and Community Day are also open to invited external students.' },
    { q: 'Are registrations free?', a: 'Yes. All listed campus workshops, technical summits, and club events are free to register unless explicitly marked otherwise on the event card.' },
    { q: 'What should I bring on event day?', a: 'Carry your college ID card, your Registration ID from the confirmation email, and a laptop for coding labs, hackathons, or build quests.' },
    { q: 'How are certificates issued?', a: 'Attendees who check in at the venue desk using their Registration ID receive digital participation certificates after the event.' },
    { q: 'Can I switch tracks after registering?', a: 'Yes. Track selections help organizers allocate lab seats, and minor changes can be accommodated at check-in.' }
  ];
  faqs.forEach(f => {
    const item = document.createElement('div');
    item.className = 'faq-item';
    item.innerHTML = `<button class="faq-q" aria-expanded="false"><span>${f.q}</span><span class="plus"></span></button><div class="faq-a"><p>${f.a}</p></div>`;
    faqList.appendChild(item);
    const btn = item.querySelector('.faq-q');
    const ans = item.querySelector('.faq-a');
    btn.addEventListener('click', () => {
      const isOpen = item.classList.contains('open');
      document.querySelectorAll('.faq-item').forEach(other => {
        other.classList.remove('open');
        other.querySelector('.faq-a').style.maxHeight = null;
        other.querySelector('.faq-q').setAttribute('aria-expanded', 'false');
      });
      if (!isOpen) {
        item.classList.add('open');
        ans.style.maxHeight = ans.scrollHeight + 'px';
        btn.setAttribute('aria-expanded', 'true');
      }
    });
  });
})();
