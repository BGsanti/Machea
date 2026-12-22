/* Animaciones al bajar: aparecer por secciones, íconos que saltan, íconos flotantes con paralaje y barra de progreso */
(function(){
  try{
    if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    if(!('IntersectionObserver' in window))return;
    var root=document.documentElement;
    var bar=document.createElement('div');bar.className='v2-prog';bar.setAttribute('aria-hidden','true');document.body.appendChild(bar);
    var groups=[
      ['.sec-cabeza',''],['.eyebrow',''],
      ['.probar-copy','rv-l'],['.live-card','rv-r'],
      ['.cta-in',''],
      ['.ad-antes','rv-l'],['.ad-con','rv-r'],['.ad-nota',''],
      ['.ap-grid>.ap-card',''],['.reglas-tit',''],['.reglas li',''],
      ['.fn-grid>.fn',''],
      ['.ly2-mock','rv-l'],['.ly2-copy','rv-r'],['.ly2-checks li',''],['.ly2-dato',''],
      ['.pil2','rv-z'],['.planes>.plan',''],['.planes-notas li',''],
      ['.crm2-card','rv-z'],['.crm2-nota',''],
      ['.brand-copy','rv-l'],['.form-card','rv-r'],
      ['.faq-lado','rv-l'],['.faq>.qa',''],
      ['.final-in>*',''],
      ['.ay-escena',''],['.ay-nota','']
    ];
    var items=[];
    groups.forEach(function(g){
      var els=document.querySelectorAll('main>section:not(.hero) '+g[0]);
      var last=null,n=0;
      els.forEach(function(el){
        if(el.closest('.hero,#faq,#ficha,#cierre'))return;
        var par=el.parentElement;
        if(par!==last){last=par;n=0}
        el.classList.add('rv');if(g[1])el.classList.add(g[1]);
        el.style.setProperty('--d',Math.min(n*90,450)+'ms');n++;
        items.push(el);
      });
    });
    root.classList.add('js-rv');
    var io=new IntersectionObserver(function(es){
      es.forEach(function(e){
        if(!e.isIntersecting)return;
        var el=e.target;io.unobserve(el);
        el.classList.add('rv-in');
        setTimeout(function(){el.classList.remove('rv','rv-in','rv-l','rv-r','rv-z');el.style.removeProperty('--d')},2200);
      });
    },{threshold:.12,rootMargin:'0px 0px -6% 0px'});
    items.forEach(function(el){io.observe(el)});
    /* paralaje de los íconos flotantes + barra de progreso */
    var decos=[].slice.call(document.querySelectorAll('.deco')),tick=false;var lastHs='';
    function upd(){
      tick=false;
      var h=window.innerHeight,d=document.documentElement;
      var max=d.scrollHeight-h;
      bar.style.setProperty('--p',max>0?Math.min(1,Math.max(0,(window.scrollY||d.scrollTop)/max)):0);
      var hs=Math.min(1,Math.max(0,(window.scrollY||d.scrollTop)/(h*.7))).toFixed(3);if(hs!==lastHs){lastHs=hs;root.style.setProperty('--hs',hs)}
      decos.forEach(function(el){
        var r=el.parentElement.getBoundingClientRect();
        if(r.bottom<-200||r.top>h+200)return;
        el.style.setProperty('--py',Math.round(r.top+r.height/2-h/2));
      });
    }
    function req(){if(!tick){tick=true;requestAnimationFrame(upd)}}
    addEventListener('scroll',req,{passive:true});addEventListener('resize',req);upd();
  }catch(e){}
})();
