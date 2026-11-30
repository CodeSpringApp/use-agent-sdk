import {describe,test,expect} from 'bun:test';
import {runCli} from '../src/cli';
const context={schemaVersion:1,tenantId:'tenant-a',environmentId:'dev',workspaceName:'Test',environmentName:'development',environmentKind:'development',authMethod:'api_key',scopes:['*'],dashboardUrl:'https://agents.codespring.app',management:{version:1,modelProfiles:true,knowledgeFiles:true,providerConnectionsRead:true}};
const event=(id:number,type:string,data:unknown={},turnId='turn-1')=>({schemaVersion:1,id,sessionId:'session-1',turnId,attempt:1,type,createdAt:new Date(1796025600000+id*1000).toISOString(),data});
function setup(handler:(url:string,init:RequestInit)=>Response|Promise<Response>){let output='';const calls:Array<{url:string;init:RequestInit}>=[];return {calls,get output(){return output;},deps:{env:{CODESPRING_AGENTS_API_KEY:'secret-fixture'},stdout:{write(s:string){output+=s;}},stderr:{write(){}},sleep:async()=>{},fetch:(async(input:RequestInfo|URL,init:RequestInit={})=>{calls.push({url:String(input),init});return handler(String(input),init);}) as typeof fetch}};}
const json=(value:unknown,status=200)=>Response.json(value,{status});
describe('CLI bounded verification',()=>{
 test('rejects missing approval and malformed flags before accessing credentials',async()=>{
  const s=setup(()=>{throw Error('must not call');});
  expect(await runCli(['test','agent','a@1','--message','hi','--json'],s.deps)).toBe(2);
  expect(await runCli(['test','agent','a@1','--message','hi','--yes','--timeout','999','--json'],s.deps)).toBe(2);
  expect(await runCli(['test','agent','a@1','--api-key=SENTINEL','--json'],s.deps)).toBe(2);
  expect(s.output).not.toContain('SENTINEL');
  expect(s.calls).toHaveLength(0);
 });
 test('reports only target turn, exact expectation and timing without output content',async()=>{
  const s=setup(url=>url.endsWith('/context')?json(context):url.endsWith('/sessions')?json({sessionId:'session-1',agentRevisionId:'agent@2',createdAt:'2026-11-30T00:00:00Z'}):url.endsWith('/turns')?json({turnId:'turn-1'}):json({events:[event(1,'turn.queued'),event(2,'turn.started'),event(3,'message.completed',{content:'OTHER'},'turn-other'),event(4,'message.completed',{content:'READY'}),event(5,'turn.completed')],cursor:5}));
  expect(await runCli(['test','agent','agent@2','--message','synthetic','--expect','READY','--yes','--json'],s.deps)).toBe(0);
  const data=JSON.parse(s.output).data;expect(data).toMatchObject({outcome:'completed',expectationMatched:true,waitingToStartMs:1000,executionMs:3000,outputCharacters:5});
  expect(data.output).toBeUndefined();expect(s.output).not.toContain('secret-fixture');expect(s.output).not.toContain('OTHER');
 });
 test('returns failure on wrong output and does not mistake acceptance for completion',async()=>{
  const s=setup(url=>url.endsWith('/context')?json(context):url.endsWith('/sessions')?json({sessionId:'session-1'}):url.endsWith('/turns')?json({turnId:'turn-1'}):json({events:[event(1,'turn.queued'),event(2,'message.completed',{content:'WRONG'}),event(3,'turn.completed')]}));
  expect(await runCli(['test','agent','agent@1','--message','synthetic','--expect','READY','--yes','--json'],s.deps)).toBe(5);
  expect(JSON.parse(s.output).data).toMatchObject({expectationMatched:false,waitingToStartMs:null,executionMs:null});
 });
 test('requests cancellation and retains IDs when verification fails after submission',async()=>{
  const s=setup(url=>url.endsWith('/context')?json(context):url.endsWith('/sessions')?json({sessionId:'session-1'}):url.endsWith('/turns')?json({turnId:'turn-1'}):url.endsWith('/cancel')?json({status:'cancelled'}):json({code:'test_stream_failed',message:'private provider text'},503));
  expect(await runCli(['test','agent','agent@1','--message','synthetic','--yes','--json'],s.deps)).toBe(5);
  expect(JSON.parse(s.output).data).toMatchObject({outcome:'verification_failed',sessionId:'session-1',turnId:'turn-1',cancellationRequested:true});
  expect(s.output).not.toContain('private provider text');expect(s.calls.some(c=>c.url.endsWith('/turns/turn-1/cancel'))).toBe(true);
 });
 test('gives explicit upgrade guidance for an older server without management context',async()=>{
  const s=setup(()=>json({code:'not_found',message:'Not found'},404));
  expect(await runCli(['context','--json'],s.deps)).toBe(5);expect(JSON.parse(s.output).error.code).toBe('server_feature_unavailable');
 });
 test('labels draft model metadata separately from a pinned published model',async()=>{
  const s=setup(url=>url.endsWith('/context')?json(context):url.endsWith('/agents/a')?json({agentId:'a',displayName:'A',status:'active',modelProfileId:'draft-model',toolIds:[],skillIds:[],currentRevision:{revisionId:'a@1',modelProfileId:'live-model',modelProfileRevisionId:'pinned-model-revision',tools:[],skills:[]}}):json({profileId:'draft-model',status:'active',currentRevisionId:'draft-revision',currentRevision:{providerModel:'draft-upstream'}}));
  expect(await runCli(['explain','agent','a','--json'],s.deps)).toBe(0);
  const data=JSON.parse(s.output).data;expect(data.draftModel.providerModel).toBe('draft-upstream');expect(data.published.modelProfileId).toBe('live-model');expect(data.model).toBeUndefined();
 });
 test('live doctor verifies credentials without creating a model turn',async()=>{
  const s=setup(url=>{expect(url.endsWith('/context')).toBe(true);return json(context);});
  expect(await runCli(['doctor','--live','--json'],s.deps)).toBe(0);expect(JSON.parse(s.output).data.inferenceTested).toBe(false);expect(s.calls).toHaveLength(1);
 });
});
