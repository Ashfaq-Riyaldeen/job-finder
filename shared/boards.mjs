// Public employer accounts supplied in jobfinder-sites.md. No credentials.
export const BOARDS = [
  ...[['lseg','wd3','Careers','LSEG'],['sysco','wd5','syscocareers','Sysco LABS'],['jll','wd1','jllcareers','JLL'],['pwc','wd3','Global_Experienced_Careers','PwC'],['unilever','wd3','Unilever_Experienced_Professionals','Unilever']].map(([id,cluster,site,label])=>({source:'workday',id,cluster,site,label})),
  {source:'greenhouse',id:'infuse',label:'INFUSE'},
  ...[['freebalance.com','FreeBalance'],['rws','RWS TrainAI'],['weloglobal','Welo Global'],['dijital-team-pty-ltd','Dijital Team']].map(([id,label])=>({source:'lever',id,label})),
  ...[['Q4US','Q4'],['IFS1','IFS'],['Navitas','Navitas'],['BoschGroup','Bosch']].map(([id,label])=>({source:'smartrecruiters',id,label})),
];
export const boardFor = (source,id) => BOARDS.find(board=>board.source===source&&board.id===id);
