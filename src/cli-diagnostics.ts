import { createHash } from "node:crypto";
import { createAgent } from "./agent";
import { AgentError, type AgentClient } from "./client";
import type { AgentEvent, RuntimeContext } from "./types";

export class DiagnosticCommandError extends Error {
  constructor(readonly code:string,message:string,readonly exitCode=2){super(message);}
}
type Context={getClient:()=>Promise<AgentClient>;sleep?:(ms:number)=>Promise<void>};
export type DiagnosticResult={handled:boolean;data?:unknown;human?:string;exitCode?:number};
const flags=new Set(["--json","--yes","--live","--include-output"]);
function parse(args:string[],allowed:string[]){
 const positionals:string[]=[];const values:Record<string,string|boolean>={};
 for(let i=0;i<args.length;i++){
  const item=args[i]!;
  if(!item.startsWith("--")){positionals.push(item);continue;}
  if(!allowed.includes(item)||item in values)throw new DiagnosticCommandError("invalid_option","Unexpected or repeated option. Use the command schema for accepted flags.");
  if(flags.has(item)){values[item]=true;continue;}
  const value=args[++i];if(!value||value.startsWith("--"))throw new DiagnosticCommandError("option_value_required",`${item} requires a value`);
  values[item]=value;
 }
 return {positionals,values};
}
async function verifiedContext(client:AgentClient){
 try{return await client.context.get();}catch(error){
  if(error instanceof AgentError&&error.status===404)throw new DiagnosticCommandError("server_feature_unavailable","This server does not expose CLI setup context. Upgrade the runtime or contact support@codespring.app.",5);
  throw error;
 }
}
function agentLink(context:RuntimeContext,id:string){
 if(!context.dashboardUrl)return null;
 try{const url=new URL(context.dashboardUrl);if(!["https:","http:"].includes(url.protocol))return null;url.pathname="/agents/"+encodeURIComponent(id);url.search="";url.hash="";return url.toString();}catch{return null;}
}
export async function runDiagnosticCommand(args:string[],context:Context):Promise<DiagnosticResult>{
 const [group,action,...rest]=args;
 if(group==="context"){
  const parsed=parse(args.slice(1),["--json"]);if(parsed.positionals.length)throw new DiagnosticCommandError("invalid_arguments","Use context [--json]");
  const result=await verifiedContext(await context.getClient());return {handled:true,data:result,human:`Workspace: ${result.workspaceName}\nEnvironment: ${result.environmentName}\nAuthentication verified.\n`};
 }
 if(group==="explain"&&action==="agent"){
  const p=parse(rest,["--json"]);if(p.positionals.length!==1)throw new DiagnosticCommandError("agent_id_required","Use explain agent ID [--json]");
  const client=await context.getClient();const scope=await verifiedContext(client);const id=p.positionals[0]!;const agent=await client.agents.get(id);
  const model=await client.modelProfiles.get(agent.modelProfileId);
  const data={context:scope,agentId:agent.agentId,displayName:agent.displayName,status:agent.status,
   draft:{modelProfileId:agent.modelProfileId,toolIds:agent.toolIds,skillIds:agent.skillIds,knowledgeBaseIds:agent.knowledgeBaseIds??[],hasUnpublishedChanges:agent.hasUnpublishedChanges},
   published:agent.currentRevision?{revisionId:agent.currentRevision.revisionId,modelProfileId:agent.currentRevision.modelProfileId,modelProfileRevisionId:agent.currentRevision.modelProfileRevisionId,tools:agent.currentRevision.tools,skills:agent.currentRevision.skills,knowledgeBases:agent.currentRevision.knowledgeBases??[]}:null,
   draftModel:{profileId:model.profileId,status:model.status,currentRevisionId:model.currentRevisionId,providerModel:model.currentRevision?.providerModel??null},
   dashboardUrl:agentLink(scope,id),notes:["Knowledge attached to an agent is shared with its users. Private per-user memory needs a separate application integration.","Publishing makes a version available. Existing sessions and application destinations may still use an older version."]};
  return {handled:true,data,human:JSON.stringify(data,null,2)+"\n"};
 }
 if(group==="doctor"&&args.includes("--live")){
  const p=parse(args.slice(1),["--json","--live","--agent"]);if(p.positionals.length)throw new DiagnosticCommandError("invalid_arguments","Use doctor --live [--agent ID] [--json]");
  const client=await context.getClient();const scope=await verifiedContext(client);const checks:Array<{name:string;ok:boolean;detail:string}>=[];
  checks.push({name:"authentication",ok:true,detail:`${scope.workspaceName} / ${scope.environmentName}`});
  if(typeof p.values['--agent']==='string'){
   const agent=await client.agents.get(p.values['--agent']);checks.push({name:"agent",ok:agent.status==='active',detail:agent.status});
   checks.push({name:"published",ok:!!agent.currentRevision,detail:agent.currentRevisionId??"Publish a version before testing"});
   const modelId=agent.currentRevision?.modelProfileId??agent.modelProfileId;
   const model=await client.modelProfiles.get(modelId);checks.push({name:"model",ok:model.status==='active',detail:model.status});
   let revision=model.currentRevision;
   const pinned=agent.currentRevision?.modelProfileRevisionId;
   if(pinned&&revision?.revisionId!==pinned){
    let cursor:string|undefined;let found=false;
    for(let n=0;n<20;n++){
     const page=await client.modelProfiles.revisions(modelId,{limit:100,...(cursor?{cursor}:{})});const match=page.items.find(r=>r.revisionId===pinned);
     if(match){revision=match;found=true;break;}if(!page.cursor)break;cursor=page.cursor;
    }
    if(!found)revision=null;
   }
   if(revision){const validation=await client.providerModels.validate(revision.providerConnectionId,revision.providerModel);checks.push({name:"provider_model",ok:validation.allowed&&validation.listed&&validation.compatibility==='supported',detail:validation.compatibility==='supported'?`${validation.modelId}: listed=${validation.listed}, allowed=${validation.allowed}`:"Model compatibility is not verified"});}
   else checks.push({name:"model_revision",ok:false,detail:"Published model revision could not be resolved"});
  }
  const ok=checks.every(c=>c.ok);const data={context:scope,checks,ok,inferenceTested:false,scope:"Authentication and model metadata only. Run test agent for a real turn; tool endpoints and knowledge permissions are not tested here."};
  return {handled:true,data,human:JSON.stringify(data,null,2)+"\n",exitCode:ok?0:5};
 }
 if(group!=="test"||action!=="agent")return {handled:false};
 const p=parse(rest,["--json","--yes","--message","--expect","--timeout","--include-output"]);
 const revision=p.positionals[0]??"";const split=revision.lastIndexOf('@');
 if(p.positionals.length!==1||split<1||!revision.slice(split+1))throw new DiagnosticCommandError("agent_revision_required","Use test agent ID@REVISION --message TEXT --yes");
 if(!p.values['--yes'])throw new DiagnosticCommandError("confirmation_required","Pass --yes to run a real turn. Model charges and configured tool effects can apply. Use a dedicated test agent.");
 const message=p.values['--message'];if(typeof message!=="string"||!message.trim()||message.length>32000)throw new DiagnosticCommandError("message_required","Provide --message with 1 to 32000 characters");
 const timeout=Number(p.values['--timeout']??60);if(!Number.isInteger(timeout)||timeout<1||timeout>300)throw new DiagnosticCommandError("invalid_timeout","--timeout must be an integer from 1 to 300 seconds");
 const client=await context.getClient();const scope=await verifiedContext(client);
 const controller=new AbortController();const started=Date.now();const timer=setTimeout(()=>controller.abort(),timeout*1000);
 let session:ReturnType<AgentClient['sessions']['get']>|undefined;let turnId:string|undefined;let cursor=0;const events:AgentEvent[]=[];
 const receipt=()=>({agentRevisionId:revision,context:{tenantId:scope.tenantId,environmentId:scope.environmentId},sessionId:session?.id??null,turnId:turnId??null,elapsedMs:Date.now()-started,dashboardUrl:agentLink(scope,revision.slice(0,split))});
 try{
  session=await client.sessions.create(createAgent({id:revision.slice(0,split),revision:revision.slice(split+1)}),{signal:controller.signal});
  const accepted=await session.submit(message,{idempotencyKey:crypto.randomUUID(),signal:controller.signal});turnId=accepted.turnId;
  for(let pageCount=0;pageCount<1000;pageCount++){
   const page=await session.events(cursor,100,{signal:controller.signal});
   for(const e of page.events){if(e.id>cursor){cursor=e.id;if(e.turnId===turnId)events.push(e);}}
   const terminal=events.find(e=>['turn.completed','turn.failed','turn.cancelled'].includes(e.type));
   if(terminal){
    const output=events.filter(e=>e.type==='message.completed').map(e=>{const d=e.data as {content?:unknown};return typeof d.content==='string'?d.content:'';}).join('\n');
    const expected=p.values['--expect'];const expectationMatched=typeof expected==='string'?output===expected:null;
    const stamp=(type:string)=>{const value=events.find(e=>e.type===type)?.createdAt;return value?Date.parse(value):null;};const queued=stamp('turn.queued'),running=stamp('turn.started'),ended=Date.parse(terminal.createdAt);
    const duration=(a:number|null,b:number|null)=>a!==null&&b!==null&&Number.isFinite(a)&&Number.isFinite(b)&&b>=a?b-a:null;
    const outcome=terminal.type.slice(5);const failure=terminal.data as {code?:unknown};
    const data={...receipt(),outcome,expectationMatched,waitingToStartMs:duration(queued,running),executionMs:duration(running,ended),outputCharacters:output.length,outputSha256:createHash('sha256').update(output).digest('hex'),...(p.values['--include-output']?{output}:{}),...(typeof failure.code==='string'?{failureCode:failure.code}:{})};
    return {handled:true,data,human:JSON.stringify(data,null,2)+'\n',exitCode:outcome==='completed'&&expectationMatched!==false?0:5};
   }
   if(controller.signal.aborted)throw new Error('Test deadline reached');
   if(page.events.length<100)await (context.sleep??(ms=>new Promise(r=>setTimeout(r,ms))))(Math.min(500,Math.max(1,timeout*1000-(Date.now()-started))));
  }
  throw new Error('Test event limit exceeded');
 }catch(error){
  let cancellationRequested=false;
  if(session&&turnId){try{await session.cancel(turnId,{signal:AbortSignal.timeout(5000)});cancellationRequested=true;}catch{/* Return identifiers so an operator can inspect/cancel explicitly. */}}
  if(controller.signal.aborted||session){const data={...receipt(),outcome:controller.signal.aborted?'timed_out':'verification_failed',cancellationRequested,errorCode:error instanceof AgentError?error.code:'test_incomplete',nextAction:'Inspect this session and turn before retrying. Cancellation does not undo tool effects.'};return {handled:true,data,human:JSON.stringify(data,null,2)+'\n',exitCode:5};}
  throw error;
 }finally{clearTimeout(timer);}
}
