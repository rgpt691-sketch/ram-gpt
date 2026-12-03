const $ = id => document.getElementById(id);
const messagesEl=$("messages"), welcome=$("welcome"), promptEl=$("prompt");
let history=[], attachments=[], currentChatId=null, sessionTimer=null;
const HISTORY_KEY="ramgpt_history_v1", SESSION_KEY="ramgpt_session_v1", FIVE_MIN=5*60*1000;
function safeParse(v,fallback){try{return JSON.parse(v)||fallback}catch{return fallback}}
function saveSession(){localStorage.setItem(SESSION_KEY,JSON.stringify({history,updated:Date.now(),chatId:currentChatId}));}
function saveHistory(){
  if(!history.length)return;
  const all=safeParse(localStorage.getItem(HISTORY_KEY),[]);
  const id=currentChatId||("chat-"+Date.now());
  currentChatId=id;
  const title=(history.find(x=>x.role==="user")?.content||"New chat").slice(0,48);
  const item={id,title,updated:Date.now(),messages:history};
  const idx=all.findIndex(x=>x.id===id); if(idx>=0)all[idx]=item;else all.unshift(item);
  localStorage.setItem(HISTORY_KEY,JSON.stringify(all.slice(0,50)));renderHistory();
}
function renderHistory(){
 const list=$("historyList"); if(!list)return; list.innerHTML="";
 safeParse(localStorage.getItem(HISTORY_KEY),[]).forEach(item=>{
  const b=document.createElement("button");b.className="history-item";b.textContent=item.title||"Chat";
  b.onclick=()=>loadChat(item.id);list.append(b);
 });
}
function renderMessages(){
 messagesEl.innerHTML="";
 history.forEach(m=>addMessage(m.role,m.content,false,false));
 welcome.classList.toggle("hidden",history.length>0);
}
function addMessage(role,content,isError=false,withSpeech=true){
 welcome.classList.add("hidden");
 const row=document.createElement("div");row.className=`message ${role}${isError?" error":""}`;
 const avatar=document.createElement("div");avatar.className="avatar";avatar.textContent=role==="user"?"Y":"R";
 const wrap=document.createElement("div");wrap.className="message-wrap";
 const bubble=document.createElement("div");bubble.className="bubble";bubble.textContent=content;wrap.append(bubble);
 if(role==="assistant"&&withSpeech){
  const speak=document.createElement("button");speak.className="speak-btn";speak.textContent="🔊 Listen";
  speak.onclick=()=>speakText(content);wrap.append(speak);
 }
 row.append(avatar,wrap);messagesEl.append(row);messagesEl.scrollIntoView({block:"end",behavior:"smooth"});return bubble;
}
function speakText(text){
 if(!("speechSynthesis" in window)){addMessage("assistant","Speech playback is not supported on this browser.");return}
 speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang=navigator.language||"en-US";speechSynthesis.speak(u);
}
function resetSessionIfExpired(){
 const saved=safeParse(localStorage.getItem(SESSION_KEY),null);
 if(saved&&Date.now()-saved.updated<=FIVE_MIN){history=saved.history||[];currentChatId=saved.chatId||null;renderMessages();}
 else if(saved&&saved.history?.length){history=saved.history;currentChatId=saved.chatId;saveHistory();history=[];currentChatId=null;localStorage.removeItem(SESSION_KEY);}
}
function touchSession(){saveSession();clearTimeout(sessionTimer);sessionTimer=setTimeout(()=>{if(history.length){saveHistory();history=[];currentChatId=null;localStorage.removeItem(SESSION_KEY);messagesEl.innerHTML="";welcome.classList.remove("hidden");}},FIVE_MIN);}
function loadChat(id){
 const item=safeParse(localStorage.getItem(HISTORY_KEY),[]).find(x=>x.id===id);if(!item)return;
 history=item.messages||[];currentChatId=item.id;renderMessages();touchSession();$("sidebar").classList.remove("open");
}
async function readAttachments(){
 const out=[];
 for(const file of attachments){
  if(file.type.startsWith("image/")){
   const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file)});
   out.push({type:"image",name:file.name,data});
  }else if(file.type.startsWith("text/")||/\.(txt|md|csv|json)$/i.test(file.name)){
   const text=await file.text();out.push({type:"text",name:file.name,text:text.slice(0,30000)});
  }else out.push({type:"file",name:file.name,mime:file.type||"application/octet-stream"});
 }
 return out;
}
async function sendMessage(text){
 text=(text||"").trim();if(!text&&!attachments.length)return;
 const files=await readAttachments();
 const contentParts=[];
 if(text)contentParts.push({type:"text",text});
 files.forEach(f=>{if(f.type==="image")contentParts.push({type:"image_url",image_url:{url:f.data}});else if(f.type==="text")contentParts.push({type:"text",text:`[Attached file: ${f.name}]\n${f.text}`});else contentParts.push({type:"text",text:`[Attached file: ${f.name} (${f.mime}). This file type is attached in the interface but is not readable by this model endpoint.]`})});
 const userContent=contentParts.length===1&&contentParts[0].type==="text"?contentParts[0].text:contentParts;
 addMessage("user",text||"Sent attachment(s)");history.push({role:"user",content:userContent});promptEl.value="";promptEl.style.height="auto";attachments=[];renderAttachmentTray();$("sendBtn").disabled=true;
 const loading=addMessage("assistant","Thinking…",false,false);
 try{
  const r=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:history})});
  const data=await r.json();if(!r.ok)throw Error(data.error||"Request failed");
  loading.textContent=data.reply;history.push({role:"assistant",content:data.reply});
  const listen=document.createElement("button");listen.className="speak-btn";listen.textContent="🔊 Listen";listen.onclick=()=>speakText(data.reply);loading.parentElement.append(listen);
  touchSession();saveHistory();
 }catch(e){loading.textContent=e.message;loading.parentElement.parentElement.classList.add("error");}
 finally{$("sendBtn").disabled=false;promptEl.focus();touchSession();}
}
$("sendBtn").onclick=()=>sendMessage(promptEl.value);
promptEl.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage(promptEl.value)}});
promptEl.addEventListener("input",()=>{promptEl.style.height="auto";promptEl.style.height=Math.min(promptEl.scrollHeight,150)+"px";touchSession()});
document.querySelectorAll(".suggestion").forEach(b=>b.onclick=()=>sendMessage(b.dataset.prompt));
function resetChat(){if(history.length)saveHistory();history=[];currentChatId=null;messagesEl.innerHTML="";welcome.classList.remove("hidden");localStorage.removeItem(SESSION_KEY);touchSession();}
$("newChat").onclick=resetChat;
$("clearChat").onclick=resetChat;
$("openSidebar").onclick=()=>$("sidebar").classList.add("open");
$("closeSidebar").onclick=()=>$("sidebar").classList.remove("open");
function showView(view){["chat","image","code"].forEach(v=>$(v+"View").classList.toggle("hidden",v!==view));$("composerWrap").classList.toggle("hidden",view!=="chat");document.querySelectorAll(".side-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view));$("sidebar").classList.remove("open")}
document.querySelectorAll(".side-item").forEach(b=>b.onclick=()=>showView(b.dataset.view));
$("attachBtn").onclick=()=>$("fileInput").click();
$("fileInput").onchange=e=>{attachments.push(...Array.from(e.target.files||[]));renderAttachmentTray();e.target.value=""};
function renderAttachmentTray(){const tray=$("attachmentTray");tray.innerHTML="";attachments.forEach((f,i)=>{const chip=document.createElement("span");chip.className="attachment-chip";chip.textContent=f.name;const x=document.createElement("button");x.textContent="×";x.onclick=()=>{attachments.splice(i,1);renderAttachmentTray()};chip.append(x);tray.append(chip)})}
$("voiceBtn").onclick=()=>{
 const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!SR){addMessage("assistant","Voice input is not supported in this browser. Try Chrome or your keyboard microphone.");return}
 const rec=new SR();rec.lang=navigator.language||"en-US";rec.interimResults=false;rec.onresult=e=>{promptEl.value=e.results[0][0].transcript;promptEl.focus()};rec.onerror=()=>addMessage("assistant","I couldn't hear that. Please try again.");rec.start();
};
$("openAssistant").onclick=()=>toggleAssistant(true);$("hideAssistant").onclick=$("collapseAssistant").onclick=()=>toggleAssistant(false);$("scrim").onclick=()=>{$("sidebar").classList.remove("open");toggleAssistant(false)};
function toggleAssistant(open){$("assistantPanel").classList.toggle("open",open);$("assistantPanel").setAttribute("aria-hidden",String(!open));$("scrim").classList.toggle("show",open&&innerWidth<=850)}
$("generateImage").onclick=async()=>{const p=$("imagePrompt").value.trim();if(!p)return;const out=$("imageResult");out.textContent="Generating…";$("generateImage").disabled=true;try{const r=await fetch("/api/image",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt:p})});const d=await r.json();if(!r.ok)throw Error(d.error||"Image generation failed");out.innerHTML="";if(d.imageUrl||d.imageBase64){const img=document.createElement("img");img.src=d.imageUrl||"data:image/png;base64,"+d.imageBase64;img.alt="Generated image";out.append(img)}else out.textContent="Provider returned no image URL."}catch(e){out.textContent=e.message}finally{$("generateImage").disabled=false}};
document.querySelectorAll("[data-code]").forEach(b=>b.onclick=()=>{$("codePrompt").value=`Please help me with ${b.dataset.code}: `;$("codePrompt").focus()});
$("askCode").onclick=()=>{const t=$("codePrompt").value.trim();if(t){showView("chat");sendMessage("Act as my coding assistant. "+t)}};
fetch("/api/health").then(r=>r.json()).then(d=>{$("serverStatus").textContent=d.configured?"Server online":"Server online · AI setup needed"}).catch(()=>$("serverStatus").textContent="Server connection unavailable");
resetSessionIfExpired();renderHistory();
document.addEventListener("visibilitychange",()=>{if(document.hidden){saveSession();}else{resetSessionIfExpired();touchSession()}});
window.addEventListener("pagehide",()=>{if(history.length){saveHistory();saveSession()}});
