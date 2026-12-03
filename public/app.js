const $ = id => document.getElementById(id);
const messagesEl = $("messages"), welcome = $("welcome"), promptEl = $("prompt");
let history = [];
function addMessage(role, content, isError=false) {
  welcome.classList.add("hidden");
  const row = document.createElement("div");
  row.className = `message ${role}${isError ? " error" : ""}`;
  const avatar = document.createElement("div"); avatar.className = "avatar"; avatar.textContent = role === "user" ? "Y" : "R";
  const bubble = document.createElement("div"); bubble.className = "bubble"; bubble.textContent = content;
  row.append(avatar, bubble); messagesEl.append(row); messagesEl.scrollIntoView({block:"end",behavior:"smooth"});
  return bubble;
}
async function sendMessage(text) {
  text = (text || "").trim(); if (!text) return;
  addMessage("user", text); history.push({role:"user",content:text});
  promptEl.value = ""; promptEl.style.height = "auto"; $("sendBtn").disabled = true;
  const loading = addMessage("assistant", "Thinking…");
  try {
    const r = await fetch("/api/chat", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:history})});
    const data = await r.json();
    if (!r.ok) throw new Error(data.error || "Request failed");
    loading.textContent = data.reply; history.push({role:"assistant",content:data.reply});
  } catch(e) { loading.textContent = e.message; loading.parentElement.classList.add("error"); }
  finally { $("sendBtn").disabled = false; promptEl.focus(); }
}
$("sendBtn").addEventListener("click",()=>sendMessage(promptEl.value));
promptEl.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage(promptEl.value)}});
promptEl.addEventListener("input",()=>{promptEl.style.height="auto";promptEl.style.height=Math.min(promptEl.scrollHeight,160)+"px"});
document.querySelectorAll(".suggestion").forEach(b=>b.addEventListener("click",()=>sendMessage(b.dataset.prompt)));
function resetChat(){history=[];messagesEl.innerHTML="";welcome.classList.remove("hidden");}
$("newChat").onclick=$("clearChat").onclick=resetChat;
$("openSidebar").onclick=()=>$("sidebar").classList.add("open");
$("closeSidebar").onclick=()=>$("sidebar").classList.remove("open");
function showView(view){
  $("chatView").classList.toggle("hidden",view!=="chat");
  $("imageView").classList.toggle("hidden",view!=="image");
  $("codeView").classList.toggle("hidden",view!=="code");
  $("composerWrap").classList.toggle("hidden",view!=="chat");
  document.querySelectorAll(".side-item").forEach(b=>b.classList.toggle("active",b.dataset.view===view));
  $("sidebar").classList.remove("open");
}
document.querySelectorAll(".side-item").forEach(b=>b.onclick=()=>showView(b.dataset.view));
$("generateImage").onclick=async()=>{
  const prompt=$("imagePrompt").value.trim();if(!prompt)return;
  const out=$("imageResult");out.textContent="Generating…";$("generateImage").disabled=true;
  try{const r=await fetch("/api/image",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prompt})});const d=await r.json();if(!r.ok)throw Error(d.error||"Failed");if(d.imageUrl){out.innerHTML="";const img=document.createElement("img");img.src=d.imageUrl;img.alt="Generated image";out.append(img)}else if(d.imageBase64){out.innerHTML="";const img=document.createElement("img");img.src="data:image/png;base64,"+d.imageBase64;out.append(img)}else out.textContent="Provider returned no image URL.";
  }catch(e){out.textContent=e.message}finally{$("generateImage").disabled=false}
};
document.querySelectorAll("[data-code]").forEach(b=>b.onclick=()=>{$("codePrompt").value=`Please help me with ${b.dataset.code}: `;$("codePrompt").focus()});
$("askCode").onclick=()=>{const t=$("codePrompt").value.trim();if(t){showView("chat");sendMessage("Act as my coding assistant. "+t)}};
$("voiceBtn").onclick=()=>{
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){addMessage("assistant","Voice input is not supported in this browser. Try Chrome or use your device keyboard microphone.");return}
  const rec=new SR();rec.lang=navigator.language||"hi-IN";rec.onresult=e=>{promptEl.value=e.results[0][0].transcript;promptEl.focus()};rec.onerror=()=>addMessage("assistant","I couldn't hear that. Please try again.");rec.start();
};
fetch("/api/health").then(r=>r.json()).then(d=>{$("serverStatus").textContent=d.configured?"Server online":"Server online · AI setup needed"}).catch(()=>$("serverStatus").textContent="Server connection unavailable");
if("serviceWorker" in navigator) window.addEventListener("load",()=>navigator.serviceWorker.register("/sw.js").catch(()=>{}));

