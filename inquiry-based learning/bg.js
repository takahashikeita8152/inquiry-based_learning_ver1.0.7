/* 背景画像を、時間をおいて切り替えます。切り替え中もそのほかのときも、ずっとゆっくり拡大・左右にゆれ続けます。
   使う画像は picture フォルダの下の名前から、実際にあるものだけを順番に使います。
   画像が1枚もなければ何もしません(元の背景のままです)。
   枚数・名前・切り替えの間隔は、下の BG_FILES / INTERVAL を書き換えてください。 */
(function(){
  var DIR="picture/",INTERVAL=25000,FADE=3000;
  var BG_FILES=["background.png"];
  for(var i=1;i<=10;i++)BG_FILES.push("background"+i+".png");
  var host=document.querySelector(".bg");   // home / ユーザー情報 / ミッション の背景の層
  if(!host)return;

  var css=document.createElement("style");
  css.textContent=
    ".bgx{position:absolute;inset:0;overflow:hidden;pointer-events:none}"+
    ".bgx i{position:absolute;inset:0;background-position:center;background-size:cover;background-repeat:no-repeat;opacity:0;"+
      "transition:opacity "+FADE+"ms ease-in-out;will-change:transform,opacity;transform:scale(1.08)}"+
    ".bgx i.on{opacity:1}"+
    ".bgx i.mv{animation:bgmove 28s ease-in-out infinite alternate}"+
    "@keyframes bgmove{from{transform:translate3d(var(--dx),calc(var(--dx)*-.4),0) scale(1.08)}to{transform:translate3d(calc(var(--dx)*-1),calc(var(--dx)*.4),0) scale(1.17)}}"+
    "@media (prefers-reduced-motion:reduce){.bgx i.mv{animation:none}}";
  document.head.appendChild(css);

  var wrap=document.createElement("div");wrap.className="bgx";wrap.setAttribute("aria-hidden","true");
  var A=document.createElement("i"),B=document.createElement("i");wrap.append(A,B);
  host.insertBefore(wrap,host.firstChild);

  // 実際にある画像だけを集める
  var ok=[],left=BG_FILES.length;
  BG_FILES.forEach(function(f,idx){
    var im=new Image();
    im.onload=function(){ok[idx]=f;done()};
    im.onerror=function(){done()};
    im.src=DIR+f;
  });
  function done(){if(--left===0)start(ok.filter(Boolean))}

  function start(list){
    if(!list.length){wrap.remove();return}
    var n=0,cur=A,nxt=B,dir=1;
    function show(el,file){
      el.style.backgroundImage='url("'+DIR+file+'")';
      el.style.setProperty("--dx",(dir*3.2)+"%");   // 左右のゆれの大きさ(画面の3.2%。上下はその4割)
      dir=-dir;
      el.classList.remove("mv");void el.offsetWidth;el.classList.add("mv","on");
    }
    show(cur,list[0]);
    if(list.length<2)return;
    setInterval(function(){
      n=(n+1)%list.length;
      show(nxt,list[n]);
      cur.classList.remove("on");
      var t=cur;cur=nxt;nxt=t;
    },INTERVAL);
  }
})();
