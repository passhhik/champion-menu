// Deploy as a standalone web app owned by the cafe's dedicated mailbox.
// Set MAIL_PROOF_HASH in Script Properties. No staff link or password here.
function fingerprint(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8)
    .map(function(n){return ("0"+(n&255).toString(16)).slice(-2)}).join("");
}

function doPost(event) {
  let id="";
  function reply(reason) {
    return ContentService.createTextOutput(JSON.stringify({id:id,accepted:reason==="accepted",reason:reason}))
      .setMimeType(ContentService.MimeType.JSON);
  }
  const lock=LockService.getScriptLock();
  let locked=false;
  try {
    if(!event.postData||event.postData.length>11000000)return reply("invalid");
    const msg=JSON.parse(event.postData.contents);
    if(!msg||!(/^[a-f0-9-]{36}$/).test(msg.id))return reply("invalid");
    id=msg.id;
    const props=PropertiesService.getScriptProperties();
    if(!/^[a-f0-9]{64}$/.test(msg.proof)||fingerprint(msg.proof)!==props.getProperty("MAIL_PROOF_HASH"))return reply("denied");
    if(Object.keys(msg).some(function(k){return !["id","date","proof","body","pages"].includes(k)})||
      !/^20\d\d-\d\d-\d\d$/.test(msg.date)||typeof msg.body!=="string"||!msg.body.trim()||msg.body.length>1800||
      !Array.isArray(msg.pages)||!msg.pages.length||msg.pages.length>2)return reply("invalid");
    const date=new Date(msg.date+"T00:00:00Z");
    if(!isFinite(date.getTime())||date.toISOString().slice(0,10)!==msg.date)return reply("invalid");
    const months="января февраля марта апреля мая июня июля августа сентября октября ноября декабря".split(" ");
    const when=msg.date.slice(-2)+" "+months[date.getUTCMonth()];
    const files=[],seen=[];
    for(const page of msg.pages){
      if(!page||!["breakfast","lunch"].includes(page.meal)||seen.includes(page.meal)||
        typeof page.data!=="string"||!page.data.startsWith("/9j/"))return reply("invalid");
      seen.push(page.meal);
      const bytes=Utilities.base64Decode(page.data);
      if(bytes.length<1000||(bytes[bytes.length-2]&255)!==255||(bytes[bytes.length-1]&255)!==217)return reply("invalid");
      const name=(page.meal==="breakfast"?"Утреннее":"Обеденное")+" меню на "+when+".jpg";
      files.push(Utilities.newBlob(bytes,"image/jpeg",name));
    }
    const key=fingerprint(msg.date+"|"+msg.body+"|"+msg.pages.map(function(p){return p.meal+fingerprint(p.data)}).sort().join("|"));
    locked=lock.tryLock(4000);
    if(!locked)return reply("limit");
    const now=Date.now();
    const recent=JSON.parse(props.getProperty("PRINT_LOG")||"[]").filter(function(r){return now-r.time<86400000});
    if(recent.some(function(r){return r.id===id||r.key===key&&now-r.time<120000}))return reply("duplicate");
    if(recent.length>=20||MailApp.getRemainingDailyQuota()<1)return reply("limit");
    // Reserve the attempt before sending so a network timeout never causes an automatic retry.
    recent.push({time:now,id:id,key:key});
    props.setProperty("PRINT_LOG",JSON.stringify(recent));
    MailApp.sendEmail({to:"press@fcpsr.ru",name:"Чемпион Кафе",subject:"Меню на "+when,
      body:msg.body,attachments:files});
    return reply("accepted");
  }catch(error){return reply("failed")}
  finally{if(locked)lock.releaseLock()}
}
