import {test,expect} from 'bun:test';
import {createClient} from '../src/client';
test('management preserves explicit operation IDs and encodes scoped resource paths',async()=>{
 const calls:Array<{url:string;body:any}>=[];
 const client=createClient({endpoint:'https://runtime.test',apiKey:'test-key',fetch:async(input,init)=>{calls.push({url:String(input),body:init?.body?JSON.parse(String(init.body)):null});return Response.json({});}});
 const operationId='00000000-0000-4000-8000-000000000001';
 await client.agents.publish('a/b',{operationId});await client.agents.publish('a/b',{operationId});
 expect(calls[0]?.body).toEqual({operationId});expect(calls[1]?.body).toEqual(calls[0]?.body);expect(calls[0]?.url).toContain('/agents/a%2Fb/publish');
 await client.skills.setStatus('s','disabled',{operationId});await client.tools.setStatus('t','disabled',{operationId});
 await client.modelProfiles.create({operationId,profileId:'m',displayName:'Model'});
 await client.modelProfiles.setStatus('m','disabled',{operationId});
 await client.knowledge.create({operationId,knowledgeBaseId:'k',displayName:'Shared',provider:{kind:'files'}});
 await client.knowledge.addSource('k',{operationId,displayName:'Doc',content:'Synthetic'});
 await client.knowledge.updateSource('k','s',{operationId,displayName:'Doc',content:'Changed',expectedRevisionId:'previous'});
 await client.knowledge.removeSource('k','s',{operationId});await client.knowledge.setStatus('k','disabled',{operationId});
 for(const call of calls)expect(call.body.operationId).toBe(operationId);
 expect(calls[8]?.body.expectedRevisionId).toBe('previous');
 await client.knowledge.getSource('k','a/b',{revisionId:'rev?1'});expect(calls.at(-1)?.url).toContain('/sources/a%2Fb?revisionId=rev%3F1');
});
