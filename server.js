require("dotenv").config();
const express=require("express");
const cors=require("cors");
const helmet=require("helmet");
const rateLimit=require("express-rate-limit");
const path=require("path");
const app=express();
const PORT=process.env.PORT||10000;
app.disable("x-powered-by");
app.use(helmet({contentSecurityPolicy:false}));
app.use(cors({origin:true}));
app.use(express.json({limit:"20mb"}));
app.use("/api/",rateLimit({windowMs:60*1000,limit:40,standardHeaders:true,legacyHeaders:false}));
app.get("/api/health",(_req,res)=>res.json({ok:true,name:"RAM GPT",status:"online",configured:Boolean(process.env.AI_API_KEY),model:process.env.AI_MODEL||"not-set"}));
app.post("/api/chat",async(req,res)=>{
 try{
  const {messages}=req.body||{};
  if(!Array.isArray(messages)||!messages.length)return res.status(400).json({error:"messages array is required"});
  if(!process.env.AI_API_KEY)return res.status(503).json({error:"AI is not configured. Add AI_API_KEY in your server environment."});
  const base=(process.env.AI_BASE_URL||"https://api.openai.com/v1").replace(/\/+$/,"");
  const system={role:"system",content:"You are RAM GPT, a helpful, friendly, capable multilingual assistant designed by RAM Bhai. If asked your name, say RAM GPT. If asked who created you, answer naturally in the user’s language that RAM Bhai designed you. If asked your name, say your name is RAM GPT. If asked who created or designed you, reply naturally in the user's language: 'I was designed by RAM Bhai.' Respond in the same language as the user. Help with learning, programming, writing, and creative tasks. Be honest about uncertainty and limitations. Never claim to have performed actions you did not perform."};
  const clean=messages.slice(-30).map(m=>({role:m.role==="assistant"?"assistant":"user",content:typeof m.content==="string"?m.content:Array.isArray(m.content)?m.content.map(p=>p.type==="image_url"?{type:"image_url",image_url:{url:String(p.image_url?.url||"").slice(0,12000000)}}:{type:"text",text:String(p.text||"").slice(0,30000)}):String(m.content||"").slice(0,30000)}));
  const response=await fetch(`${base}/chat/completions`,{method:"POST",headers:{"Authorization":`Bearer ${process.env.AI_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.AI_MODEL||"gpt-4o-mini",messages:[system,...clean],temperature:0.7})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)return res.status(response.status).json({error:data.error?.message||"AI provider request failed"});
  res.json({reply:data.choices?.[0]?.message?.content||"I couldn't create a response."});
 }catch(err){console.error("chat error:",err);res.status(500).json({error:"Server error. Please try again."})}
});
app.post("/api/image",async(req,res)=>{
 try{
  const {prompt}=req.body||{};if(!prompt||typeof prompt!=="string")return res.status(400).json({error:"prompt is required"});
  if(!process.env.AI_API_KEY)return res.status(503).json({error:"Add AI_API_KEY in server environment first."});
  const base=(process.env.AI_BASE_URL||"https://api.openai.com/v1").replace(/\/+$/,"");
  const response=await fetch(`${base}/images/generations`,{method:"POST",headers:{"Authorization":`Bearer ${process.env.AI_API_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.IMAGE_MODEL||"gpt-image-1",prompt,size:"1024x1024"})});
  const data=await response.json().catch(()=>({}));if(!response.ok)return res.status(response.status).json({error:data.error?.message||"Image provider request failed"});
  res.json({imageUrl:data.data?.[0]?.url||null,imageBase64:data.data?.[0]?.b64_json||null});
 }catch(err){console.error("image error:",err);res.status(500).json({error:"Image generation failed."})}
});
app.use(express.static(path.join(__dirname,"public")));
app.get("*",(_req,res)=>res.sendFile(path.join(__dirname,"public","index.html")));
app.listen(PORT,()=>console.log(`RAM GPT listening on ${PORT}`));
