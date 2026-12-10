import { it, expect } from 'vitest';
import { createItproMcpClient, readRpc, toolData, ITPRO_MCP_URL } from '../collector/itpro-mcp.mjs';

const response = (id, result) => new Response(JSON.stringify({jsonrpc:'2.0',id,result}),{headers:{'content-type':'application/json'}});
function server(format='json') {
  const calls=[];let time=0;
  const client=createItproMcpClient({clock:()=>time,wait:async ms=>{time+=ms;},fetchImpl:async(url,options)=>{
    const request=JSON.parse(options.body);calls.push({url,options,request,time});expect(url).toBe(ITPRO_MCP_URL);expect(options.redirect).toBe('error');
    if(request.method==='initialize'){const r=response(request.id,{protocolVersion:'2025-03-26',capabilities:{tools:{}}});r.headers.set('mcp-session-id','private-session');return r;}
    expect(options.headers['Mcp-Session-Id']).toBe('private-session');
    if(request.method==='notifications/initialized')return new Response(null,{status:202});
    const result={content:[{type:'text',text:JSON.stringify({jobs:[],page:1,has_more:false})}]};
    return format==='json'?response(request.id,result):new Response(`event: message\r\ndata: ${JSON.stringify({jsonrpc:'2.0',id:request.id,result})}\r\n\r\n`,{headers:{'content-type':'text/event-stream'}});
  }});return{client,calls};
}
it.each(['json','sse'])('initializes a read-only MCP client and handles %s tool responses',async format=>{
 const{client,calls}=server(format);expect(await client.callTool('search_jobs',{query:'engineer',page:1,per_page:20})).toEqual({jobs:[],page:1,has_more:false});
 await client.callTool('get_job_details',{job_id:42});expect(calls.map(x=>x.time)).toEqual([0,10000,20000,30000]);
 expect(calls[0].options.headers.Authorization).toBeUndefined();expect(client.stats()).not.toHaveProperty('session');
 await expect(client.callTool('post_job',{})).rejects.toThrow();expect(calls).toHaveLength(4);
 await expect(client.callTool('get_job_details',{job_id:42,token:'not forwarded'})).rejects.toMatchObject({code:'MCP_UNAPPROVED_ARGUMENTS'});expect(calls).toHaveLength(4);
});
it('reads split SSE frames, ignoring server notifications, and cancels after the matching response',async()=>{
 const encoder=new TextEncoder();let cancelled=false;
 const stream=new ReadableStream({start(c){for(const x of ['data: {"jsonrpc":"2.0","method":"notice"}\n\n','data: {"jsonrpc":"2.0","id":7,','"result":{"ok":true}}\n\n'])c.enqueue(encoder.encode(x));},cancel(){cancelled=true;}});
 expect(await readRpc(new Response(stream,{headers:{'content-type':'text/event-stream'}}),7)).toMatchObject({result:{ok:true}});expect(cancelled).toBe(true);
});
it('rejects malformed, oversized and mismatched RPC replies without exposing source bodies',async()=>{
 for(const r of [new Response('private body',{headers:{'content-type':'application/json'}}),response(99,{}),new Response('x'.repeat(2*1024*1024+1),{headers:{'content-type':'application/json'}})])await expect(readRpc(r,1)).rejects.not.toHaveProperty('message','private body');
 expect(()=>toolData({jsonrpc:'2.0',result:{isError:true,content:[{type:'text',text:'private body'}]}})).toThrow('ITPro public interface unavailable');
});
it('retries throttling using Retry-After and keeps protocol errors private',async()=>{
 let time=0,calls=0;const starts=[];
 const client=createItproMcpClient({clock:()=>time,wait:async ms=>{time+=ms;},fetchImpl:async()=>{starts.push(time);calls++;return calls===1?new Response('private body',{status:429,headers:{'retry-after':'20'}}):new Response('private body',{status:403});}});
 await expect(client.callTool('search_jobs',{query:'engineer'})).rejects.toMatchObject({code:'MCP_HTTP',message:'ITPro public interface unavailable'});expect(starts).toEqual([0,20000]);
});
it('does not retry security challenges and enforces the elapsed-time budget',async()=>{
 let time=0,calls=0;const client=createItproMcpClient({clock:()=>time,wait:async()=>{},fetchImpl:async()=>{calls++;return new Response('private challenge',{status:403,headers:{'cf-mitigated':'challenge'}});}});
 await expect(client.callTool('search_jobs',{query:'engineer'})).rejects.toMatchObject({code:'SOURCE_CHALLENGE'});expect(calls).toBe(1);
 time=20*60000;await expect(client.callTool('search_jobs',{query:'engineer'})).rejects.toMatchObject({code:'MCP_BUDGET'});expect(calls).toBe(1);
});
