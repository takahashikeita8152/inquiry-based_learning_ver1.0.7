/* ランキング・お知らせ用: Firebase(Firestore)との同期。home.html / ranking.html / mail.html が読み込みます。
   ・1日の切り替わりは「午後9時」です(日付を3時間ずらして数えています: SHIFT)。
   ・コインの増減は各クイズページが localStorage の coin_log_v1 に日付ごとに記録します。
   ・その記録(直近70日)をそのまま Firestore の players コレクションに送り、日間・週間・月間の合計は
     ランキング側で計算します。 */
(function(){
  var CFG={
    apiKey:"AIzaSyBYKjGXBXDDLPyn4NQFWsVxsILWpwNaEdw",
    authDomain:"quiz-ranking-c7ad2.firebaseapp.com",
    projectId:"quiz-ranking-c7ad2",
    storageBucket:"quiz-ranking-c7ad2.firebasestorage.app",
    messagingSenderId:"707691236123",
    appId:"1:707691236123:web:629f20f5fe1f4bc952e1be"
  };
  var COL="players",SHIFT=3*3600*1000,MAIL_KEY="mail_v1",WD=["日","月","火","水","木","金","土"];
  function gnow(){return new Date(Date.now()+SHIFT)}
  function p2(n){return String(n).padStart(2,"0")}
  function ymd(d){return d.getFullYear()+"-"+p2(d.getMonth()+1)+"-"+p2(d.getDate())}
  function parse(k){return new Date(k+"T00:00:00")}
  function weekKey(d){var m=new Date(d.getFullYear(),d.getMonth(),d.getDate());m.setDate(m.getDate()-((m.getDay()+6)%7));return ymd(m)}
  function monthKey(d){return ymd(d).slice(0,7)}
  function rd(k,f){try{var v=JSON.parse(localStorage.getItem(k));return v==null?f:v}catch(e){return f}}
  function pid(){
    var id=null;
    try{id=localStorage.getItem("player_id_v1");
      if(!id){id="p"+Date.now().toString(36)+Math.random().toString(36).slice(2,10);localStorage.setItem("player_id_v1",id)}
    }catch(e){}
    return id||"p_temp";
  }
  function name(){try{return(localStorage.getItem("username_v1")||"").trim().slice(0,20)||"ゲスト"}catch(e){return"ゲスト"}}
  // ランキングに送るアイコン: 設定した画像(usericon_v1)から、160px・20000文字以内になるように作る
  function iconP(){
    return new Promise(function(res){
      var u="",c="";
      try{u=localStorage.getItem("usericon_v1")||"";c=localStorage.getItem("usericon_s_v2")||""}catch(e){}
      if(!u)return res("");
      if(c)return res(c);
      var im=new Image();
      im.onerror=function(){res("")};
      im.onload=function(){
        try{
          var cv=document.createElement("canvas");cv.width=cv.height=160;
          var x=cv.getContext("2d"),m=Math.min(im.width,im.height);
          x.fillStyle="#fff";x.fillRect(0,0,160,160);
          x.drawImage(im,(im.width-m)/2,(im.height-m)/2,m,m,0,0,160,160);
          var q=.9,d=cv.toDataURL("image/jpeg",q);
          while(d.length>19000&&q>.4){q-=.08;d=cv.toDataURL("image/jpeg",q)}
          if(d.length>19500)d="";
          try{localStorage.setItem("usericon_s_v2",d)}catch(e){}
          res(d);
        }catch(e){res("")}
      };
      im.src=u;
    });
  }
  function myLog(){return rd("coin_log_v1",{})}

  // type: "d"=日間 "w"=週間(月〜日) "m"=月間。ref は gnow() 基準の日付
  function inPeriod(type,k,ref){
    if(type==="d")return k===ymd(ref);
    if(type==="w")return weekKey(parse(k))===weekKey(ref);
    return k.slice(0,7)===monthKey(ref);
  }
  function sumLog(log,type,ref){
    var s=0,n=0;
    Object.keys(log||{}).forEach(function(k){if(inPeriod(type,k,ref)){s+=+log[k]||0;n++}});
    return{sum:s,n:n};
  }
  // 実際の時刻での期間の始まりと終わり(どれも午後9時)
  function bounds(type,ref){
    var y=ref.getFullYear(),m=ref.getMonth(),d=ref.getDate(),s,e;
    if(type==="d"){s=new Date(y,m,d-1,21,0);e=new Date(y,m,d,21,0)}
    else if(type==="w"){var w=parse(weekKey(ref));s=new Date(w.getFullYear(),w.getMonth(),w.getDate()-1,21,0);e=new Date(w.getFullYear(),w.getMonth(),w.getDate()+6,21,0)}
    else{s=new Date(y,m,0,21,0);e=new Date(y,m+1,0,21,0)}
    return{start:s,end:e};
  }
  function fmtT(d){return(d.getMonth()+1)+"/"+d.getDate()+"("+WD[d.getDay()]+") "+d.getHours()+":"+p2(d.getMinutes())}
  // 1人分のその期間の合計(記録が無ければ null)
  function valueOf(r,type,ref){
    if(r.log&&typeof r.log==="object"){var x=sumLog(r.log,type,ref);return x.n>0?x.sum:null}
    if(type==="w"&&r.weekKey===weekKey(ref))return+r.weekCoins||0;   // 古い形式のデータ
    if(type==="m"&&r.monthKey===monthKey(ref))return+r.monthCoins||0;
    return null;
  }
  function sums(){
    var g=gnow(),L=myLog();
    return{weekKey:weekKey(g),monthKey:monthKey(g),weekCoins:sumLog(L,"w",g).sum,monthCoins:sumLog(L,"m",g).sum};
  }

  var db=null;
  function init(){
    if(db)return db;
    if(typeof firebase==="undefined")throw new Error("Firebase を読み込めませんでした(ネットにつながっているか確認してください)");
    if(!firebase.apps.length)firebase.initializeApp(CFG);
    db=firebase.firestore();return db;
  }
  function sync(){return iconP().then(syncWith)}
  function syncWith(ic){
    var s=sums(),ref=init().collection(COL).doc(pid()),L=myLog();
    var ks=Object.keys(L).sort().slice(-70),log={};ks.forEach(function(k){log[k]=L[k]});
    var full={name:name(),weekKey:s.weekKey,weekCoins:s.weekCoins,monthKey:s.monthKey,monthCoins:s.monthCoins,updated:Date.now(),icon:ic,log:log};
    var noLog=JSON.parse(JSON.stringify(full));delete noLog.log;
    var base=JSON.parse(JSON.stringify(noLog));delete base.icon;
    // Firestore のルールが新しい項目をまだ許していないときは、項目を減らして送り直す
    return ref.set(full).catch(function(e){
      if(!(e&&e.code==="permission-denied"))throw e;
      return ref.set(noLog).catch(function(e2){
        if(!(e2&&e2.code==="permission-denied"))throw e2;
        return ref.set(base);
      });
    }).then(function(){return s});
  }
  function fetchAll(){
    return init().collection(COL).limit(1000).get().then(function(q){
      var a=[];q.forEach(function(d){var x=d.data();x.id=d.id;a.push(x)});return a;
    });
  }

  /* ---- お知らせ(メッセージ) ---- */
  function mailList(){var a=rd(MAIL_KEY,[]);return Array.isArray(a)?a:[]}
  function mailSave(a){try{localStorage.setItem(MAIL_KEY,JSON.stringify(a.slice(0,100)))}catch(e){}}
  function mailAdd(m){
    var a=mailList();
    if(a.some(function(x){return x.id===m.id}))return false;
    a.unshift({id:m.id,title:m.title,body:m.body,time:m.time||Date.now(),read:false});
    a.sort(function(x,y){return y.time-x.time});
    mailSave(a);return true;
  }
  function mailUnread(){return mailList().filter(function(x){return!x.read}).length}
  function mailSeed(){
    mailAdd({id:"welcome_v1",time:1,
      title:"【公式】ランキングへようこそ",
      body:"日間・週間・月間のコインランキングが始まりました。\n日間・週間・月間のランキングで1位になると、このお知らせに報告が届きます。\n\n1日の切り替わりは毎日 午後9時 です。週間は日曜日の午後9時、月間は月末の午後9時が締め切りです。"});
  }
  var TN={d:"日間",w:"週間",m:"月間"};
  // 終わった期間で自分が1位だったら、お知らせを届ける
  function collectAwards(){
    return fetchAll().then(function(rows){
      var g=gnow(),me=pid(),c=[],i;
      rows=rows.filter(function(r){return r.id!==me});rows.push({id:me,log:myLog()});
      for(i=1;i<=7;i++)c.push(["d",new Date(g.getFullYear(),g.getMonth(),g.getDate()-i)]);
      for(i=1;i<=4;i++)c.push(["w",new Date(g.getFullYear(),g.getMonth(),g.getDate()-7*i)]);
      for(i=1;i<=2;i++)c.push(["m",new Date(g.getFullYear(),g.getMonth()-i,15)]);
      c.forEach(function(x){
        var type=x[0],ref=x[1],vals=[];
        rows.forEach(function(r){var v=valueOf(r,type,ref);if(v!==null)vals.push({id:r.id,v:v})});
        if(!vals.length)return;
        var max=Math.max.apply(null,vals.map(function(o){return o.v}));
        if(max<=0)return;
        var mine=vals.filter(function(o){return o.id===me})[0];
        if(!mine||mine.v!==max)return;
        var tie=vals.filter(function(o){return o.v===max}).length>1,b=bounds(type,ref);
        var key=type==="d"?ymd(ref):type==="w"?weekKey(ref):monthKey(ref);
        mailAdd({id:"award_"+type+"_"+key,time:Date.now(),
          title:"【"+TN[type]+"ランキング】"+(tie?"同率":"")+"1位になりました!",
          body:TN[type]+"ランキングで"+(tie?"同率":"")+"1位になりました。おめでとうございます!\n\n期間:"+fmtT(b.start)+" 〜 "+fmtT(b.end)+"\n獲得コイン:"+max+"\n参加:"+vals.length+"人"});
      });
      return mailUnread();
    });
  }
  window.FB={sync:sync,fetchAll:fetchAll,sums:sums,pid:pid,name:name,gnow:gnow,ymd:ymd,weekKey:weekKey,monthKey:monthKey,
    valueOf:valueOf,bounds:bounds,fmtT:fmtT,collectAwards:collectAwards,
    mailList:mailList,mailSave:mailSave,mailUnread:mailUnread,mailSeed:mailSeed};
})();
