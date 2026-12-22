(function(){
  var html=document.documentElement;
  var burger=document.querySelector('.burger');
  if(burger){
    burger.addEventListener('click',function(){
      var open=html.classList.toggle('menu-open');
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  document.querySelectorAll('.menu a').forEach(function(a){
    a.addEventListener('click',function(){ html.classList.remove('menu-open'); });
  });
})();
