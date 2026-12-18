// Public employer accounts supplied in jobfinder-sites.md. No credentials.
export const BOARDS = [
  {source:'workday',id:'lseg',cluster:'wd3',site:'Careers',label:'LSEG',enabled:false,api:'https://lseg.wd3.myworkdayjobs.com/wday/cxs/lseg/Careers',publicBase:'https://lseg.wd3.myworkdayjobs.com/Careers',browseUrl:'https://lseg.wd3.myworkdayjobs.com/Careers?locationCountry=db69e062446c11de98360015c5e6daf6',facet:'locationCountry',facetId:'db69e062446c11de98360015c5e6daf6'},
  {source:'workday',id:'sysco',cluster:'wd5',site:'syscocareers',label:'Sysco LABS',enabled:true,api:'https://wd5.myworkdaysite.com/wday/cxs/sysco/syscocareers',publicBase:'https://wd5.myworkdaysite.com/recruiting/sysco/syscocareers',facet:'locations',facetId:'b014cc62fe6601b8d666502cd5287f36'},
  {source:'greenhouse',id:'infuse',label:'INFUSE'},
  ...[['freebalance.com','FreeBalance'],['rws','RWS TrainAI'],['weloglobal','Welo Global'],['dijital-team-pty-ltd','Dijital Team']].map(([id,label])=>({source:'lever',id,label})),
  ...[['Q4US','Q4'],['IFS1','IFS'],['Navitas','Navitas'],['BoschGroup','Bosch']].map(([id,label])=>({source:'smartrecruiters',id,label})),
];
export const boardFor = (source,id) => BOARDS.find(board=>board.source===source&&board.id===id);

// Historical link identities only; never scheduled or permitted for HTTP access.
export const LEGACY_WORKDAY_BOARDS = [['jll','wd1','jllcareers'],['pwc','wd3','Global_Experienced_Careers'],['unilever','wd3','Unilever_Experienced_Professionals']].map(([id,cluster,site])=>({source:'workday',id,cluster,site,publicBase:`https://${id}.${cluster}.myworkdayjobs.com/${site}`}));
