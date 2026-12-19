import { useCallback, useEffect, useRef, useState } from 'react';
import { validateFeed, validateStatus } from '../shared/feed.mjs';
import type { Feed, Status } from './App';

const POLL = 5 * 60000;
class FeedUnavailable extends Error {
  constructor(public retryAt = 0) { super('Feed unavailable'); }
}
function retryTime(value: string | null) {
  if (!value) return 0;
  const time = /^\d+$/.test(value) ? Date.now() + Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}
export function useFeed() {
  const [snapshot, setSnapshot] = useState<{feed: Feed | null; status: Status | null}>({feed:null,status:null});
  const [error,setError] = useState(false), [loading,setLoading] = useState(true);
  const checkRef = useRef<(manual?: boolean) => Promise<void>>(async()=>{});
  const refresh = useCallback(()=>{void checkRef.current(true);},[]);
  useEffect(()=>{
    let alive=true, revision='', lastCheck=-Infinity, nextPoll=0, blockedUntil=0, failures=0;
    let active: Promise<void> | null=null, controller: AbortController | null=null;
    const check = (manual=false): Promise<void> => {
      if (active) return active;
      if (Date.now()<blockedUntil) return Promise.resolve();
      lastCheck=Date.now();
      controller=new AbortController(); const signal=controller.signal;
      const timeout=setTimeout(()=>controller?.abort(),15000);
      if(manual||!revision)setLoading(true);
      const get=async(path:string)=>{
        const response=await fetch(path,{cache:'no-store',signal});
        if(!response.ok)throw new FeedUnavailable(retryTime(response.headers.get('Retry-After')));
        return response.json();
      };
      active=(async()=>{
        try{
          // A fixed URL permits the server's shared 60-second revision cache.
          const ref=await get('/data/revision');
          if(typeof ref?.object?.sha!=='string'||!/^[a-f0-9]{40}$/.test(ref.object.sha))throw new FeedUnavailable();
          if(ref.object.sha!==revision){
            const sha=ref.object.sha,stamp=Date.now();
            const [feed,status]=await Promise.all([get(`/data/${sha}/jobs.json?t=${stamp}`).then(validateFeed),get(`/data/${sha}/status.json?t=${stamp}`).then(validateStatus)]);
            if(alive){setSnapshot({feed:feed as Feed,status:status as Status});revision=sha;}
          }
          if(alive){failures=0;blockedUntil=0;setError(false);nextPoll=Date.now()+POLL;}
        }catch(cause){
          if(alive){failures++;blockedUntil=Math.max(cause instanceof FeedUnavailable?cause.retryAt:0,Date.now()+Math.min(30*60000,POLL*2**Math.min(failures-1,3)));nextPoll=blockedUntil;setError(true);}
        }finally{clearTimeout(timeout);if(alive)setLoading(false);active=null;}
      })();
      return active;
    };
    checkRef.current=check;
    void check();
    const timer=setInterval(()=>{if(document.visibilityState==='visible'&&Date.now()>=nextPoll)void check();},60000);
    const focus=()=>{if(document.visibilityState==='visible'&&Date.now()-lastCheck>=60000)void check();};
    window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
    return()=>{alive=false;clearInterval(timer);controller?.abort();window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);checkRef.current=async()=>{};};
  },[]);
  return {...snapshot,error,loading,refresh};
}
